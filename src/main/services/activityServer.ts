import http from 'node:http';
import type { ActivityPayloadInput, BrowserMediaSyncPayload } from '../../shared/types';
import type { ActivityQueueService } from './activityQueue';

const MAX_BODY_BYTES = 16 * 1024;
const MAX_MEDIA_SYNC_BYTES = 512 * 1024;

export class LiveActivityWebhookServer {
  private server: http.Server | null = null;
  private activePort: number;
  private mediaSyncHandler: ((payload: BrowserMediaSyncPayload) => void) | null = null;

  constructor(
    private readonly queue: ActivityQueueService,
    private readonly preferredPort = 47821,
  ) {
    this.activePort = preferredPort;
  }

  public onMediaSync(handler: (payload: BrowserMediaSyncPayload) => void): void {
    this.mediaSyncHandler = handler;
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

    if (req.method === 'POST' && url.pathname === '/activity') {
      try {
        const body = await this.readJsonBody(req);
        if (!body || typeof body.title !== 'string' || !body.title.trim()) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: 'Missing required "title" string' }));
          return;
        }
        const activity = this.queue.push(body as unknown as ActivityPayloadInput);
        res.statusCode = 201;
        res.end(JSON.stringify({ ok: true, activity }));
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
