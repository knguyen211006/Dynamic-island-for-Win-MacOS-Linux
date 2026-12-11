import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { app } from 'electron';

const execFileAsync = promisify(execFile);

export class SmartDropService {
  public async zipFilesToDesktop(filePaths: string[]): Promise<string | null> {
    if (filePaths.length === 0) return null;
    const desktop = app.getPath('desktop');
    const outPath = path.join(desktop, `AxiomDrop-${Date.now()}.zip`);

    try {
      if (process.platform === 'win32') {
        const quotedPaths = filePaths
          .map((p) => `'${p.replace(/'/g, "''")}'`)
          .join(',');
        const cmd = `Compress-Archive -LiteralPath @(${quotedPaths}) -DestinationPath '${outPath.replace(/'/g, "''")}' -Force`;
        // Use -EncodedCommand (UTF-16LE Base64) so Vietnamese & Unicode filenames never fail
        const encoded = Buffer.from(cmd, 'utf16le').toString('base64');
        await execFileAsync(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
          { timeout: 30_000, windowsHide: true },
        );
        return outPath;
      }

      // macOS / Linux: check if any path is a directory so we don't corrupt folder structure with -j
      let hasDir = false;
      for (const p of filePaths) {
        try {
          if ((await fs.stat(p)).isDirectory()) {
            hasDir = true;
            break;
          }
        } catch {
          // Ignore missing entries
        }
      }
      try {
        const args = hasDir ? ['-r', outPath, ...filePaths] : ['-j', outPath, ...filePaths];
        await execFileAsync('zip', args, { timeout: 30_000 });
        return outPath;
      } catch {
        // Fallback on minimal Linux distros without `zip` binary: use built-in python3 zipfile
        await execFileAsync('python3', ['-m', 'zipfile', '-c', outPath, ...filePaths], {
          timeout: 30_000,
        });
        return outPath;
      }
    } catch {
      return null;
    }
  }

  public async readImageAsDataUrl(filePath: string): Promise<string | null> {
    try {
      const buf = await fs.readFile(filePath);
      if (buf.length === 0 || buf.length > 25 * 1024 * 1024) return null;
      const ext = path.extname(filePath).toLowerCase();
      const mime =
        ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : ext === '.gif'
              ? 'image/gif'
              : 'image/jpeg';
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch {
      return null;
    }
  }

  public async saveProcessedImage(
    originalPath: string,
    dataUrl: string,
    suffix: string,
    ext: 'webp' | 'jpg',
  ): Promise<string | null> {
    try {
      const match = dataUrl.match(/^data:image\/[a-z+]+;base64,(.+)$/i);
      if (!match) return null;
      const buf = Buffer.from(match[1], 'base64');
      const dir = path.dirname(originalPath);
      const base = path.basename(originalPath, path.extname(originalPath));
      const outPath = path.join(dir, `${base}-${suffix}.${ext}`);
      await fs.writeFile(outPath, buf);
      return outPath;
    } catch {
      return null;
    }
  }
}
