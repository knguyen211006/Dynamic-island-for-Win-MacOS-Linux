import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';
import QRCode from 'qrcode';
import { tr } from '../../shared/i18n';
import { selectBestLanIp } from '../../shared/lifeUtils';
import type { LanShareSession, ResolvedLanguage } from '../../shared/types';

function detectLanIp(): string {
  return selectBestLanIp(os.networkInterfaces());
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class LanShareService {
  private server: http.Server | null = null;
  private session: LanShareSession | null = null;
  private expireTimer: NodeJS.Timeout | null = null;
  private readonly listeners = new Set<(session: LanShareSession | null) => void>();
  private readonly uploadListeners = new Set<(savedPath: string) => void>();

  public subscribe(listener: (session: LanShareSession | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public onPhoneUpload(listener: (savedPath: string) => void): () => void {
    this.uploadListeners.add(listener);
    return () => this.uploadListeners.delete(listener);
  }

  public get(): LanShareSession | null {
    return this.session;
  }

  public async startShare(
    filePath: string,
    lang: ResolvedLanguage = 'vi',
  ): Promise<LanShareSession | null> {
    await this.stop();

    const resolved = path.resolve(filePath);
    let stat: fs.Stats;
    try {
      stat = await fsp.stat(resolved);
      if (stat.isDirectory()) return null;
    } catch {
      return null;
    }

    const fileName = path.basename(resolved);
    const token = crypto.randomBytes(10).toString('hex');
    const lanIp = detectLanIp();

    const titleText = tr(lang, 'Axiom Truyền File LAN', 'Axiom LAN Drop');
    const downloadBtn = tr(lang, 'Tải về điện thoại', 'Download to Phone');
    const uploadHeading = tr(lang, 'Gửi tệp lên máy tính', 'Send File to Computer');
    const uploadHint = tr(
      lang,
      'Chọn ảnh hoặc tệp trên điện thoại để gửi thẳng vào Kệ file Axiom Island.',
      'Select a photo or file on your phone to send directly to Axiom Island File Shelf.',
    );
    const uploadBtn = tr(lang, 'Gửi lên máy tính', 'Upload to Computer');
    const uploadingText = tr(lang, 'Đang tải lên...', 'Uploading...');
    const uploadOkText = tr(lang, 'Đã gửi vào Kệ file Axiom Island!', 'Sent to Axiom Island Shelf!');
    const uploadFailText = tr(lang, 'Tải lên thất bại', 'Upload failed');

    const server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', `http://${lanIp}`);

      if (req.method === 'GET' && url.pathname === `/s/${token}`) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html>
<html lang="${lang}"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${titleText}</title>
<style>
  body{margin:0;font-family:-apple-system,Segoe UI,sans-serif;background:#090b10;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:20px;box-sizing:border-box}
  .card{width:100%;max-width:420px;background:#121723;border:1px solid rgba(255,255,255,.12);border-radius:24px;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,.5)}
  h1{margin:0 0 6px;font-size:19px} p{margin:0 0 18px;color:#94a3b8;font-size:13px;word-break:break-all}
  .btn{display:block;width:100%;text-align:center;background:linear-gradient(135deg,#38bdf8,#818cf8);color:#06101d;font-weight:700;padding:13px;border-radius:14px;text-decoration:none;border:none;font-size:15px;box-sizing:border-box;cursor:pointer}
  hr{border:none;border-top:1px solid rgba(255,255,255,.1);margin:22px 0}
  input[type=file]{width:100%;color:#cbd5e1;margin-bottom:12px}
  #st{margin-top:10px;font-size:13px;color:#34d399}
</style></head>
<body><div class="card">
  <h1>${titleText}</h1>
  <p>${escapeHtml(fileName)} (${(stat.size / 1024).toFixed(1)} KB)</p>
  <a class="btn" href="/d/${token}">${downloadBtn}</a>
  <hr>
  <h1>${uploadHeading}</h1>
  <p>${uploadHint}</p>
  <input id="f" type="file" />
  <button class="btn" onclick="up()">${uploadBtn}</button>
  <div id="st"></div>
</div>
<script>
async function up(){
  const f=document.getElementById('f').files[0]; if(!f)return;
  const st=document.getElementById('st'); st.textContent=${JSON.stringify(uploadingText)};
  const r=await fetch('/u/${token}?name='+encodeURIComponent(f.name),{method:'POST',body:await f.arrayBuffer()});
  st.textContent=r.ok?${JSON.stringify(uploadOkText)}:${JSON.stringify(uploadFailText)};
}
</script></body></html>`);
        return;
      }

      if (req.method === 'GET' && url.pathname === `/d/${token}`) {
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
          'Content-Length': String(stat.size),
        });
        fs.createReadStream(resolved).pipe(res);
        return;
      }

      if (req.method === 'POST' && url.pathname === `/u/${token}`) {
        const rawName = path.basename(url.searchParams.get('name') || `phone-${Date.now()}.bin`);
        const safeName = rawName.replace(/[<>:"/\\|?*]/g, '_');
        const destDir = path.join(app.getPath('downloads'), 'AxiomDrop');
        const destPath = path.join(destDir, `${Date.now()}-${safeName}`);
        const chunks: Buffer[] = [];
        let total = 0;
        const maxUpload = 120 * 1024 * 1024;

        req.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total <= maxUpload) chunks.push(chunk);
        });
        req.on('end', () => {
          if (total > maxUpload || total === 0) {
            res.writeHead(413);
            res.end('Too large');
            return;
          }
          void fsp
            .mkdir(destDir, { recursive: true })
            .then(() => fsp.writeFile(destPath, Buffer.concat(chunks)))
            .then(() => {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: true }));
              for (const cb of this.uploadListeners) cb(destPath);
            })
            .catch(() => {
              res.writeHead(500);
              res.end('Write failed');
            });
        });
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '0.0.0.0', () => resolve());
    });

    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const shareUrl = `http://${lanIp}:${port}/s/${token}`;
    const qrDataUrl = await QRCode.toDataURL(shareUrl, {
      margin: 1,
      width: 170,
      color: { dark: '#f8fafc', light: '#090b10' },
    });

    this.server = server;
    const ttlMs = 15 * 60 * 1000;
    this.session = {
      active: true,
      url: shareUrl,
      qrDataUrl,
      fileName,
      expiresAt: Date.now() + ttlMs,
    };

    this.expireTimer = setTimeout(() => {
      void this.stop();
    }, ttlMs);

    this.emit();
    return this.session;
  }

  public async stop(): Promise<void> {
    if (this.expireTimer) {
      clearTimeout(this.expireTimer);
      this.expireTimer = null;
    }
    if (this.server) {
      const srv = this.server;
      this.server = null;
      srv.closeAllConnections?.();
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
    if (this.session !== null) {
      this.session = null;
      this.emit();
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.session);
    }
  }
}
