import { getLocaleTag, tr } from '../../shared/i18n';
import type { ResolvedLanguage } from '../../shared/types';

export function getSoftboxToneLabel(
  tone: 'warm' | 'neutral' | 'cool',
  lang: ResolvedLanguage = 'vi',
): string {
  if (tone === 'warm') return tr(lang, 'Ấm', 'Warm');
  if (tone === 'cool') return tr(lang, 'Lạnh', 'Cool');
  return tr(lang, 'Trung tính', 'Neutral');
}

export function formatClock(date: Date, lang: ResolvedLanguage = 'vi'): string {
  return date.toLocaleTimeString(getLocaleTag(lang), {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatTimer(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number, lang: ResolvedLanguage = 'vi'): string {
  if (bytes <= 0) return tr(lang, 'Thư mục', 'Folder');
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  return `${value.toFixed(value >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatRate(bytesPerSec: number): string {
  if (bytesPerSec < 1024) return `${bytesPerSec} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
}

export function formatUptime(sec: number, lang: ResolvedLanguage = 'vi'): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return lang === 'en' ? `${h}h ${m}m` : `${h}g ${m}p`;
}

export function fmtVnd(n: number): string {
  return `${Math.round(n).toLocaleString('vi-VN')}đ`;
}

export function hexToRgbString(hex: string): string {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  return `rgb(${r}, ${g}, ${b})`;
}
