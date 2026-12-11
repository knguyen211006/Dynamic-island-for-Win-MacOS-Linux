import http from 'node:http';
import type {
  ActivityPayloadInput,
  AiWebhookPayloadInput,
  BrowserMediaSyncPayload,
} from '../../shared/types';
import type { ActivityQueueService } from './activityQueue';
import type { AiMonitorService } from './aiMonitorService';

const MAX_BODY_BYTES = 32 * 1024;
const MAX_MEDIA_SYNC_BYTES = 512 * 1024;

export class LiveActivityWebhookServer {
  private server: http.Server | null = null;
  private activePort: number;
  private mediaSyncHandler: ((payload: BrowserMediaSyncPayload) => void) | null = null;
  private extensionActivityHandler: (() => void) | null = null;
  private bellToggleHandler: ((enabled: boolean) => Promise<boolean> | boolean) | null = null;
  private getBellEnabled: () => boolean = () => true;

  constructor(
    private readonly queue: ActivityQueueService,
    private readonly aiMonitor?: AiMonitorService,
    private readonly preferredPort = 47821,
  ) {
    this.activePort = preferredPort;
  }

  public onMediaSync(handler: (payload: BrowserMediaSyncPayload) => void): void {
    this.mediaSyncHandler = handler;
  }

  public onExtensionActivity(handler: () => void): void {
    this.extensionActivityHandler = handler;
  }

  public setBellHooks(
    getEnabled: () => boolean,
    onToggle: (enabled: boolean) => Promise<boolean> | boolean,
  ): void {
    this.getBellEnabled = getEnabled;
    this.bellToggleHandler = onToggle;
  }

  public get port(): number {
    return this.activePort;
  }

  public async start(): Promise<number> {
    if (this.server) return this.activePort;

    return new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        void this.handleRequest(req, res);
      });

      server.on('error', () => {
        // Fallback to ephemeral loopback port if preferred port is occupied
        const fallback = http.createServer((req, res) => {
          void this.handleRequest(req, res);
        });
        fallback.listen(0, '127.0.0.1', () => {
          const addr = fallback.address();
          this.activePort = typeof addr === 'object' && addr ? addr.port : this.preferredPort;
          this.server = fallback;
          resolve(this.activePort);
        });
      });

      server.listen(this.preferredPort, '127.0.0.1', () => {
        const addr = server.address();
        this.activePort = typeof addr === 'object' && addr ? addr.port : this.preferredPort;
        this.server = server;
        resolve(this.activePort);
      });
    });
  }

  public async stop(): Promise<void> {
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    srv.closeAllConnections?.();
    await new Promise<void>((resolve) => {
      srv.close(() => resolve());
    });
  }

  private async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');

    if (req.method === 'POST' && url.pathname === '/media-sync') {
      try {
        const body = await this.readJsonBody(req, MAX_MEDIA_SYNC_BYTES);
        if (!body || typeof body.title !== 'string' || typeof body.positionSec !== 'number') {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: 'Invalid media sync payload' }));
          return;
        }
        this.extensionActivityHandler?.();
        this.mediaSyncHandler?.(body as unknown as BrowserMediaSyncPayload);
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true }));
      } catch (err) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : 'Invalid JSON payload',
          }),
        );
      }
      return;
    }

    if (req.method === 'GET' && url.pathname === '/health') {
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, service: 'axiom-island', port: this.activePort }));
      return;
    }

    if (req.method === 'GET' && url.pathname === '/activities') {
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, activities: this.queue.list() }));
      return;
    }

    if (req.method === 'DELETE' && url.pathname.startsWith('/activity/')) {
      const id = decodeURIComponent(url.pathname.slice('/activity/'.length));
      const removed = this.queue.dismiss(id);
      res.statusCode = removed ? 200 : 404;
      res.end(JSON.stringify({ ok: removed }));
      return;
    }

    if (req.method === 'GET' && (url.pathname === '/ai' || url.pathname === '/ai/status')) {
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          ok: true,
          bellEnabled: this.getBellEnabled(),
          ...(this.aiMonitor ? this.aiMonitor.getSnapshot() : { agents: [], alerts: [] }),
        }),
      );
      return;
    }

    if (req.method === 'GET' && url.pathname === '/ai/outbound') {
      const agentId = url.searchParams.get('agentId') || undefined;
      const tabUrl = url.searchParams.get('tabUrl') || undefined;
      this.extensionActivityHandler?.();
      const reply = this.aiMonitor?.claimOutboundWebReply(agentId, tabUrl) ?? null;
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, reply }));
      return;
    }

    if (req.method === 'GET' && url.pathname.startsWith('/ai/decision/')) {
      const alertId = decodeURIComponent(url.pathname.slice('/ai/decision/'.length));
      const result = this.aiMonitor?.getDecision(alertId) ?? { decision: 'pending' };
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, alertId, ...result }));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/ai/ask') {
      try {
        const body = await this.readJsonBody(req);
        if (!this.aiMonitor) {
          res.statusCode = 503;
          res.end(JSON.stringify({ ok: false, error: 'AI Monitor unavailable' }));
          return;
        }
        const timeoutMs =
          typeof body.timeoutMs === 'number' && body.timeoutMs >= 5000 ? body.timeoutMs : 120_000;
        const { agent, alert } = this.aiMonitor.ingestWebhookRequest({
          ...(body as unknown as AiWebhookPayloadInput),
          status: 'waiting',
          actionable: true,
          ttlMs: Math.max(20_000, timeoutMs),
        });
        const decision = await this.aiMonitor.waitForDecision(alert.id, timeoutMs);
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, agent, alertId: alert.id, ...decision }));
      } catch (err) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : 'Invalid JSON payload',
          }),
        );
      }
      return;
    }

    if (req.method === 'DELETE' && url.pathname === '/ai/alert') {
      const dismissed = this.aiMonitor?.dismissActiveAlert() ?? false;
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, dismissed }));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/ai/bell') {
      try {
        const body = await this.readJsonBody(req);
        const nextEnabled =
          typeof body.enabled === 'boolean'
            ? body.enabled
            : typeof body.muted === 'boolean'
              ? !body.muted
              : !this.getBellEnabled();
        const applied = this.bellToggleHandler ? await this.bellToggleHandler(nextEnabled) : nextEnabled;
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, bellEnabled: applied }));
      } catch (err) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : 'Invalid JSON payload',
          }),
        );
      }
      return;
    }

    if (
      req.method === 'POST' &&
      (url.pathname === '/ai' ||
        url.pathname === '/ai/event' ||
        url.pathname === '/ai/notify' ||
        url.pathname === '/ai/request' ||
        url.pathname === '/ai-event')
    ) {
      try {
        const body = await this.readJsonBody(req);
        if (!this.aiMonitor) {
          res.statusCode = 503;
          res.end(JSON.stringify({ ok: false, error: 'AI Monitor unavailable' }));
          return;
        }
        if (body.category === 'web-ai' || body.source === 'browser-extension') {
          this.extensionActivityHandler?.();
        }
        const { agent, alert } = this.aiMonitor.ingestWebhookRequest(
          body as unknown as AiWebhookPayloadInput,
        );
        // Mirror non-silent AI alerts into Live Activity queue with unique per-alert ID so rapid tasks never overwrite each other
        if (body.silent !== true) {
          this.queue.push({
            id: `ai-${alert.id}`,
            title: alert.title,
            subtitle: alert.message,
            source: agent.name,
            severity: alert.severity,
            progress: alert.progress,
            priority: alert.status === 'waiting' || alert.status === 'error' ? 98 : 92,
            ttlMs: Math.max(5000, (alert.expiresAt ?? Date.now() + 9000) - Date.now()),
          });
        }
        res.statusCode = 201;
        res.end(
          JSON.stringify({
            ok: true,
            bellEnabled: this.getBellEnabled(),
            agent,
            alert,
          }),
        );
      } catch (err) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : 'Invalid JSON payload',
          }),
        );
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/activity') {
      try {
        const body = await this.readJsonBody(req);
        if (!body || typeof body.title !== 'string' || !body.title.trim()) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: 'Missing required "title" string' }));
          return;
        }
        const activity = this.queue.push(body as unknown as ActivityPayloadInput);
        const alert = this.aiMonitor?.ingestActivityWebhook(activity, body) ?? null;
        res.statusCode = 201;
        res.end(
          JSON.stringify({
            ok: true,
            bellEnabled: this.getBellEnabled(),
            activity,
            alert,
          }),
        );
      } catch (err) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : 'Invalid JSON payload',
          }),
        );
      }
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
  }

  private readJsonBody(
    req: http.IncomingMessage,
    maxBytes = MAX_BODY_BYTES,
  ): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let total = 0;

      req.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > maxBytes) {
          reject(new Error('Payload too large'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });

      req.on('end', () => {
        try {
          const text = Buffer.concat(chunks).toString('utf8');
          const parsed = JSON.parse(text) as Record<string, unknown>;
          resolve(parsed);
        } catch {
          reject(new Error('Malformed JSON'));
        }
      });

      req.on('error', (err) => reject(err));
    });
  }
}
