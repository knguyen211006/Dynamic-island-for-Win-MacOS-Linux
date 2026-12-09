/**
 * Pure, cross-platform everyday-life utility engines (v4.0):
 * - EMVCo / Napas 247 VietQR payload + CRC-16/CCITT-FALSE
 * - Vietnamese Lunar Calendar (UTC+7 astronomical new moon calculation)
 * - Natural Vietnamese/English Expense & Smart Alarm parsers
 * - Bill Splitter, Stacked Sale & Unit Price Comparator
 * - Tracking-Parameter URL Cleaner, Text Formatter & Reading Time Estimator
 * - Habit Streak & Subscription Renewal calculators
 */

export const VIETNAM_BANKS = [
  { bin: '970436', name: 'Vietcombank' },
  { bin: '970407', name: 'Techcombank' },
  { bin: '970422', name: 'MB Bank' },
  { bin: '970416', name: 'ACB' },
  { bin: '970418', name: 'BIDV' },
  { bin: '970415', name: 'VietinBank' },
  { bin: '970423', name: 'TPBank' },
  { bin: '970432', name: 'VPBank' },
  { bin: '970403', name: 'Sacombank' },
  { bin: '970405', name: 'Agribank' },
  { bin: '970441', name: 'VIB' },
  { bin: '970448', name: 'OCB' },
  { bin: '970437', name: 'HDBank' },
  { bin: '970443', name: 'SHB' },
  { bin: '970454', name: 'Timo / BVBank' },
] as const;

function tlv(tag: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

export function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function stripDiacriticsAscii(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
}

export function buildVietQrPayload(params: {
  bankBin: string;
  accountNo: string;
  amountVnd?: number;
  memo?: string;
}): string {
  const bin = params.bankBin.replace(/\D/g, '').slice(0, 6);
  const acc = params.accountNo.replace(/\s+/g, '');
  if (!bin || !acc) return '';

  const amount =
    typeof params.amountVnd === 'number' && params.amountVnd > 0
      ? String(Math.round(params.amountVnd))
      : '';

  const beneficiary = tlv('00', bin) + tlv('01', acc);
  const napasAccount = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');

  let body = '';
  body += tlv('00', '01');
  body += tlv('01', amount ? '12' : '11');
  body += tlv('38', napasAccount);
  body += tlv('53', '704');
  if (amount) body += tlv('54', amount);
  body += tlv('58', 'VN');

  const cleanMemo = params.memo ? stripDiacriticsAscii(params.memo).slice(0, 50) : '';
  if (cleanMemo) {
    body += tlv('62', tlv('08', cleanMemo));
  }

  const withCrcTag = `${body}6304`;
  return `${withCrcTag}${crc16CcittFalse(withCrcTag)}`;
}

export function buildWifiQrPayload(
  ssid: string,
  password: string,
  security: 'WPA' | 'WEP' | 'nopass' = 'WPA',
): string {
  const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
  if (security === 'nopass') {
    return `WIFI:T:nopass;S:${esc(ssid)};;`;
  }
  return `WIFI:T:${security};S:${esc(ssid)};P:${esc(password)};;`;
}

// Parse shorthand VND amounts: "45k" -> 45000, "1.5tr" / "1tr5" / "1.5m" -> 1500000, "45.000" -> 45000, "120000" -> 120000
export function parseVndAmount(raw: string): number {
  const trimmed = raw.trim().toLowerCase().replace(/đ|vnd/g, '').trim();
  if (!trimmed) return 0;

  // Compact Vietnamese midpoint notation: "1tr5" -> 1_500_000, "2k5" -> 2_500, "1m25" -> 1_250_000
  const midMatch = trimmed.match(/^(\d+)\s*(k|ng|tr|trieu|m)\s*(\d+)$/);
  if (midMatch) {
    const whole = Number.parseInt(midMatch[1], 10);
    const unit = midMatch[2];
    const frac = Number.parseFloat(`0.${midMatch[3]}`);
    const mult = unit === 'k' || unit === 'ng' ? 1_000 : 1_000_000;
    return Math.round((whole + frac) * mult);
  }

  // Thousand-separated plain numbers without unit: "45.000", "1.250.000", "45,000"
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(trimmed)) {
    return Number.parseInt(trimmed.replace(/[.,]/g, ''), 10);
  }

  const cleaned = trimmed.replace(/,/g, '.').replace(/\s+/g, '');
  const match = cleaned.match(/^(\d+(?:\.\d+)?)(k|ng|tr|trieu|m)?$/);
  if (!match) {
    const digits = raw.replace(/\D/g, '');
    return digits ? Number.parseInt(digits, 10) : 0;
  }
  const num = Number.parseFloat(match[1]);
  const unit = match[2];
  if (unit === 'k' || unit === 'ng') return Math.round(num * 1000);
  if (unit === 'tr' || unit === 'trieu' || unit === 'm') return Math.round(num * 1_000_000);
  return Math.round(num);
}

const AMOUNT_TOKEN = '(?:\\d+\\s*(?:k|ng|tr|trieu|m)\\s*\\d+|\\d{1,3}(?:[.,]\\d{3})+|\\d+(?:[.,]\\d+)?\\s*(?:k|ng|tr|trieu|m)?)';

export function parseQuickExpense(input: string): { amountVnd: number; note: string } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const startMatch = trimmed.match(new RegExp(`^(${AMOUNT_TOKEN})(?:\\s+(.*)|$)`, 'i'));
  if (startMatch) {
    const amount = parseVndAmount(startMatch[1]);
    if (amount > 0) {
      return { amountVnd: amount, note: (startMatch[2] ?? '').trim() || 'Chi tiêu' };
    }
  }
  const endMatch = trimmed.match(new RegExp(`^(.*?)\\s+(${AMOUNT_TOKEN})$`, 'i'));
  if (endMatch) {
    const amount = parseVndAmount(endMatch[2]);
    if (amount > 0) {
      return { amountVnd: amount, note: endMatch[1].trim() || 'Chi tiêu' };
    }
  }
  return null;
}

// Natural Smart Alarm parser: "15p tắt bếp", "30s test", "1h30p rút đồ", "21:30 gọi về nhà", "7h15 dậy"
export function parseNaturalAlarm(
  input: string,
  nowMs = Date.now(),
): { triggerAt: number; label: string } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // 1) Wall clock time FIRST so "7h15 dậy" or "21:30 gọi mẹ" is never mistaken for "+7 hours"
  const colonClock = trimmed.match(/^(\d{1,2})\s*:\s*(\d{2})(?:\s+(.*)|$)$/i);
  const hClock = trimmed.match(
    /^(\d{1,2})h(\d{2})(?!\s*(?:p|ph|phut|phút|m|min|s|giay|giây|sec))(?:\s+(.*)|$)$/i,
  );
  const clockMatch = colonClock ?? hClock;
  if (clockMatch) {
    const hh = Number.parseInt(clockMatch[1], 10);
    const mm = Number.parseInt(clockMatch[2], 10);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      const target = new Date(nowMs);
      target.setHours(hh, mm, 0, 0);
      if (target.getTime() <= nowMs) {
        target.setDate(target.getDate() + 1);
      }
      return {
        triggerAt: target.getTime(),
        label:
          (clockMatch[3] ?? '').trim() ||
          `Báo thức ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
      };
    }
  }

  // 2) Relative duration: "15p tắt bếp", "1h30p rút đồ", "30s thử báo thức", "45 giây"
  const relMatch = trimmed.match(
    /^(?:(\d+)\s*(?:h|g|gio|giờ|hr))?\s*(?:(\d+)\s*(?:p|ph|phut|phút|m|min))?\s*(?:(\d+)\s*(?:s|giay|giây|sec))?(?:\s+(.*)|$)$/i,
  );
  if (relMatch && (relMatch[1] || relMatch[2] || relMatch[3])) {
    const hours = Number.parseInt(relMatch[1] || '0', 10);
    const mins = Number.parseInt(relMatch[2] || '0', 10);
    const secs = Number.parseInt(relMatch[3] || '0', 10);
    const totalMs = (hours * 3600 + mins * 60 + secs) * 1000;
    if (totalMs > 0) {
      const parts = [
        hours ? `${hours}h` : '',
        mins ? `${mins}p` : '',
        secs ? `${secs}s` : '',
      ].join('');
      return {
        triggerAt: nowMs + totalMs,
        label: (relMatch[4] ?? '').trim() || `Hẹn ${parts}`,
      };
    }
  }

  return null;
}

// Bill Splitter
export function calculateBillSplit(params: {
  subtotal: number;
  shippingOrTip: number;
  discount: number;
  people: number;
}): { finalTotal: number; perPerson: number } {
  const people = Math.max(1, Math.round(params.people));
  const finalTotal = Math.max(0, Math.round(params.subtotal + params.shippingOrTip - params.discount));
  return {
    finalTotal,
    perPerson: Math.ceil(finalTotal / people),
  };
}

// Stacked Sale Calculator & Unit Price Comparator
export function calculateStackedSale(params: {
  originalPrice: number;
  discountPercent: number;
  voucherPercent: number;
  voucherCap: number;
}): { afterSale: number; voucherSaved: number; finalPrice: number; totalSavedPercent: number } {
  const base = Math.max(0, params.originalPrice);
  const pct1 = Math.max(0, Math.min(100, params.discountPercent));
  const pct2 = Math.max(0, Math.min(100, params.voucherPercent));
  const afterSale = Math.round(base * (1 - pct1 / 100));
  const rawVoucher = Math.round(afterSale * (pct2 / 100));
  const voucherSaved = params.voucherCap > 0 ? Math.min(rawVoucher, params.voucherCap) : rawVoucher;
  const finalPrice = Math.max(0, afterSale - voucherSaved);
  const totalSavedPercent = base > 0 ? Math.round(((base - finalPrice) / base) * 100) : 0;
  return { afterSale, voucherSaved, finalPrice, totalSavedPercent };
}

export function compareUnitPrices(
  priceA: number,
  qtyA: number,
  priceB: number,
  qtyB: number,
): { unitA: number; unitB: number; winner: 'A' | 'B' | 'TIE'; savingsPercent: number } {
  const unitA = qtyA > 0 ? priceA / qtyA : 0;
  const unitB = qtyB > 0 ? priceB / qtyB : 0;
  if (unitA <= 0 || unitB <= 0 || Math.abs(unitA - unitB) < 1e-9) {
    return { unitA, unitB, winner: 'TIE', savingsPercent: 0 };
  }
  if (unitA < unitB) {
    return {
      unitA,
      unitB,
      winner: 'A',
      savingsPercent: Math.round(((unitB - unitA) / unitB) * 100),
    };
  }
  return {
    unitA,
    unitB,
    winner: 'B',
    savingsPercent: Math.round(((unitA - unitB) / unitA) * 100),
  };
}

// Clean Tracking URL
const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'yclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'si',
  'spm',
  'tt_from',
  'is_from_webapp',
  'sender_device',
  'share_app_id',
  'sp_atk',
  'xptdk',
  'ref',
  'ref_src',
  'ref_url',
  'feature',
  '_hsenc',
  '_hsmi',
  'mkt_tok',
]);

export function cleanTrackingUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const url = new URL(trimmed);
    const toDelete: string[] = [];
    for (const key of url.searchParams.keys()) {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) {
        toDelete.push(key);
      }
    }
    for (const k of toDelete) url.searchParams.delete(k);
    return url.toString();
  } catch {
    return trimmed;
  }
}

// Text stats & transforms
export function analyzeText(text: string): {
  words: number;
  chars: number;
  lines: number;
  readSeconds: number;
  speakSeconds: number;
} {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const lines = text ? text.split(/\r?\n/).length : 0;
  return {
    words,
    chars: text.length,
    lines,
    readSeconds: Math.ceil((words / 220) * 60),
    speakSeconds: Math.ceil((words / 135) * 60),
  };
}

export function transformText(
  text: string,
  mode: 'upper' | 'lower' | 'title' | 'clean',
): string {
  if (mode === 'upper') return text.toUpperCase();
  if (mode === 'lower') return text.toLowerCase();
  if (mode === 'title') {
    return text.replace(/\b\p{L}/gu, (ch) => ch.toUpperCase());
  }
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/[ \t]{2,}/g, ' '))
    .filter((line) => line.length > 0)
    .join('\n');
}

// Habit Streak calculator
export function todayIsoDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calculateHabitStreak(completedDates: string[], now = new Date()): number {
  const set = new Set(completedDates);
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!set.has(todayIsoDate(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let streak = 0;
  while (set.has(todayIsoDate(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

// Subscription days until next billing day
export function daysUntilBillingDay(billingDay: number, now = new Date()): number {
  const day = Math.min(31, Math.max(1, Math.round(billingDay)));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysInThisMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const clampedThis = Math.min(day, daysInThisMonth);
  let target = new Date(today.getFullYear(), today.getMonth(), clampedThis);
  if (target < today) {
    const nextMonthDays = new Date(today.getFullYear(), today.getMonth() + 2, 0).getDate();
    target = new Date(today.getFullYear(), today.getMonth() + 1, Math.min(day, nextMonthDays));
  }
  return Math.round((target.getTime() - today.getTime()) / (24 * 3600 * 1000));
}

// Vietnamese Lunar Calendar (Ho Ngoc Duc algorithm for UTC+7)
const PI = Math.PI;
const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];

function jdFromDate(dd: number, mm: number, yy: number): number {
  const a = Math.floor((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd =
    dd +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045;
  if (jd < 2299161) {
    jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
  }
  return jd;
}

function getNewMoonDay(k: number, timeZone: number): number {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 -= 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat =
    T < -11
      ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
  const JdNew = Jd1 + C1 - deltat;
  return Math.floor(JdNew + 0.5 + timeZone / 24);
}

function getSunLongitude(jdn: number, timeZone: number): number {
  const T = (jdn - 2451545.5 - timeZone / 24) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L -= PI * 2 * Math.floor(L / (PI * 2));
  return Math.floor((L / PI) * 6);
}

function getLunarMonth11(yy: number, timeZone: number): number {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  const sunLong = getSunLongitude(nm, timeZone);
  if (sunLong >= 9) nm = getNewMoonDay(k - 1, timeZone);
  return nm;
}

function getLeapMonthOffset(a11: number, timeZone: number): number {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

export interface VietnameseLunarDate {
  day: number;
  month: number;
  year: number;
  leap: boolean;
  yearCanChi: string;
  label: string;
}

export function solarToVietnameseLunar(date: Date, timeZone = 7): VietnameseLunarDate {
  const dd = date.getDate();
  const mm = date.getMonth() + 1;
  const yy = date.getFullYear();

  const dayNumber = jdFromDate(dd, mm, yy);
  const k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1, timeZone);
  if (monthStart > dayNumber) monthStart = getNewMoonDay(k, timeZone);

  let a11 = getLunarMonth11(yy, timeZone);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1, timeZone);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1, timeZone);
  }

  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let lunarLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) lunarLeap = true;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;

  const yearCanChi = `${CAN[(lunarYear + 6) % 10]} ${CHI[(lunarYear + 8) % 12]}`;
  const dayStr = lunarDay <= 10 ? `Mùng ${lunarDay}` : `${lunarDay}`;
  const monthStr = `${lunarMonth}${lunarLeap ? ' nhuận' : ''}`;
  return {
    day: lunarDay,
    month: lunarMonth,
    year: lunarYear,
    leap: lunarLeap,
    yearCanChi,
    label: `${dayStr}/${monthStr} ÂL (${yearCanChi})`,
  };
}

const VIRTUAL_IFACE_PATTERN =
  /vethernet|wsl|hyper-v|docker|vmware|virtualbox|vbox|tailscale|zerotier|hamachi|radmin|nordlynx|wireguard|loopback|teredo|isatap/i;

export interface SimpleNetInterface {
  family: string | number;
  internal: boolean;
  address: string;
}

export function selectBestLanIp(
  ifaces: Record<string, SimpleNetInterface[] | undefined>,
): string {
  const candidates: Array<{ address: string; score: number }> = [];
  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries) continue;
    const isVirtual = VIRTUAL_IFACE_PATTERN.test(name);
    const isPreferredPhysical = /^(wi-?fi|wlan|en\d+|eth\d+|ethernet)/i.test(name);
    for (const info of entries) {
      const isV4 = info.family === 'IPv4' || info.family === 4;
      if (!isV4 || info.internal || info.address.startsWith('169.254.')) continue;
      let score = 0;
      if (!isVirtual) score += 100;
      if (isPreferredPhysical) score += 40;
      if (info.address.startsWith('192.168.')) score += 25;
      else if (info.address.startsWith('10.')) score += 15;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(info.address)) score += 10;
      candidates.push({ address: info.address, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.address ?? '127.0.0.1';
}
