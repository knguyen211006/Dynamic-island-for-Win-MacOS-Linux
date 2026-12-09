import type { SupportedPlatform } from '../../shared/types';
import type { PlatformAdapter } from './base';
import { LinuxAdapter } from './linux';
import { MacOSAdapter } from './macos';
import { WindowsAdapter } from './windows';

export function resolveSupportedPlatform(): SupportedPlatform {
  if (process.platform === 'darwin') return 'darwin';
  if (process.platform === 'linux') return 'linux';
  return 'win32';
}

export function createPlatformAdapter(): PlatformAdapter {
  const platform = resolveSupportedPlatform();
  switch (platform) {
    case 'darwin':
      return new MacOSAdapter();
    case 'linux':
      return new LinuxAdapter();
    case 'win32':
    default:
      return new WindowsAdapter();
  }
}

export * from './base';
