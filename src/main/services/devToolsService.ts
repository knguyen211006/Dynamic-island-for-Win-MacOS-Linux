import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DockerContainerInfo, ListeningPortInfo } from '../../shared/types';

const execFileAsync = promisify(execFile);

async function runCmd(file: string, args: string[], timeout = 3000): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(file, args, { timeout, windowsHide: true });
    return stdout;
  } catch {
    return null;
  }
}

export class DevToolsService {
  public async listListeningPorts(): Promise<ListeningPortInfo[]> {
    if (process.platform === 'win32') {
      return this.listPortsWindows();
    }
    return this.listPortsUnix();
  }

  private async listPortsWindows(): Promise<ListeningPortInfo[]> {
    const [netOut, taskOut] = await Promise.all([
      runCmd('netstat.exe', ['-ano', '-p', 'tcp']),
      runCmd('tasklist.exe', ['/FO', 'CSV', '/NH']),
    ]);
    if (!netOut) return [];

    const pidName = new Map<number, string>();
    if (taskOut) {
      for (const line of taskOut.split(/\r?\n/)) {
        const match = line.match(/^"([^"]+)","(\d+)"/);
        if (match) {
          pidName.set(Number.parseInt(match[2], 10), match[1]);
        }
      }
    }

    const seen = new Set<string>();
    const results: ListeningPortInfo[] = [];

    for (const line of netOut.split(/\r?\n/)) {
      if (!line.includes('LISTENING')) continue;
      const cols = line.trim().split(/\s+/);
      if (cols.length < 5) continue;
      const localAddr = cols[1];
      const pid = Number.parseInt(cols[4], 10);
      if (!pid || pid <= 4 || pid === process.pid) continue;

      const lastColon = localAddr.lastIndexOf(':');
      if (lastColon < 0) continue;
      const port = Number.parseInt(localAddr.slice(lastColon + 1), 10);
      if (!port || port < 80 || port === 135 || port === 445) continue;

      const key = `${port}:${pid}`;
      if (seen.has(key)) continue;
      seen.add(key);

      results.push({
        port,
        pid,
        address: localAddr.slice(0, lastColon),
        processName: pidName.get(pid) ?? `PID ${pid}`,
      });
    }

    return results.sort((a, b) => a.port - b.port).slice(0, 24);
  }

  private async listPortsUnix(): Promise<ListeningPortInfo[]> {
    const out = await runCmd('lsof', ['-iTCP', '-sTCP:LISTEN', '-P', '-n']);
    if (out) {
      const seen = new Set<string>();
      const results: ListeningPortInfo[] = [];

      for (const line of out.split(/\r?\n/).slice(1)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length < 9) continue;
        const processName = cols[0];
        const pid = Number.parseInt(cols[1], 10);
        if (!pid || pid === process.pid) continue;
        const nameCol = cols[8];
        const portMatch = nameCol.match(/:(\d+)$/);
        if (!portMatch) continue;
        const port = Number.parseInt(portMatch[1], 10);
        if (!port) continue;
        const key = `${port}:${pid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({
          port,
          pid,
          address: nameCol.slice(0, nameCol.lastIndexOf(':')) || '127.0.0.1',
          processName,
        });
      }

      return results.sort((a, b) => a.port - b.port).slice(0, 24);
    }

    // Linux fallback when `lsof` is not installed: use `ss -tlnp` (iproute2)
    if (process.platform === 'linux') {
      const ssOut = await runCmd('ss', ['-tlnp']);
      if (!ssOut) return [];
      const seen = new Set<string>();
      const results: ListeningPortInfo[] = [];
      for (const line of ssOut.split(/\r?\n/).slice(1)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length < 5) continue;
        const localAddr = cols[3];
        const portMatch = localAddr.match(/:(\d+)$/);
        const pidMatch = line.match(/pid=(\d+)/);
        const procMatch = line.match(/users:\(\("([^"]+)"/);
        if (!portMatch || !pidMatch) continue;
        const port = Number.parseInt(portMatch[1], 10);
        const pid = Number.parseInt(pidMatch[1], 10);
        if (!port || !pid || pid === process.pid) continue;
        const key = `${port}:${pid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({
          port,
          pid,
          address: localAddr.slice(0, localAddr.lastIndexOf(':')) || '127.0.0.1',
          processName: procMatch ? procMatch[1] : `PID ${pid}`,
        });
      }
      return results.sort((a, b) => a.port - b.port).slice(0, 24);
    }

    return [];
  }

  public async killPid(pid: number): Promise<boolean> {
    if (!Number.isInteger(pid) || pid <= 4 || pid === process.pid) return false;
    if (process.platform === 'win32') {
      const out = await runCmd('taskkill.exe', ['/PID', String(pid), '/F']);
      return out !== null;
    }
    try {
      process.kill(pid, 'SIGTERM');
      return true;
    } catch {
      return false;
    }
  }

  public async listDockerContainers(): Promise<DockerContainerInfo[]> {
    const out = await runCmd('docker', [
      'ps',
      '-a',
      '--format',
      '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Status}}',
    ]);
    if (!out) return [];
    return out
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [id, name, image, status] = line.split('\t');
        const statusStr = status ?? '';
        return {
          id: id ?? '',
          name: name ?? '',
          image: image ?? '',
          status: statusStr,
          running: /^up/i.test(statusStr),
        };
      })
      .filter((c) => c.id.length > 0)
      .slice(0, 16);
  }

  public async dockerAction(
    containerId: string,
    action: 'start' | 'stop' | 'restart',
  ): Promise<boolean> {
    if (!/^[a-f0-9]{4,64}$/i.test(containerId)) return false;
    const out = await runCmd('docker', [action, containerId], 8000);
    return out !== null;
  }
}
