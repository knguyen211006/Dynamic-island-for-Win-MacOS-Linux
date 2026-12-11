import { getLocaleTag, tr } from '../../shared/i18n';
import type { ResolvedLanguage } from '../../shared/types';

export interface CommandPreview {
  kind: 'math' | 'convert' | 'action' | 'note' | 'empty';
  title: string;
  subtitle: string;
  copyValue?: string;
  actionId?:
    | 'note'
    | 'snip'
    | 'lock'
    | 'caffeine'
    | 'zen'
    | 'breathe'
    | 'mic'
    | 'mute'
    | 'ocr'
    | 'color'
    | 'ports'
    | 'ai'
    | 'bell';
  payload?: string;
}

// Safe recursive-descent math parser (supports +, -, *, /, %, ^, parentheses, pi)
function evaluateMath(expr: string): number | null {
  const cleaned = expr
    .toLowerCase()
    .replace(/\bpi\b/g, String(Math.PI))
    .replace(/,/g, '')
    .replace(/\s+/g, '');

  if (!cleaned || !/^[0-9+\-*/%^().]+$/.test(cleaned)) return null;
  if (!/[+\-*/%^]/.test(cleaned)) return null;

  let pos = 0;

  const parseExpr = (): number => {
    let left = parseTerm();
    while (pos < cleaned.length && (cleaned[pos] === '+' || cleaned[pos] === '-')) {
      const op = cleaned[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (
      pos < cleaned.length &&
      (cleaned[pos] === '*' || cleaned[pos] === '/' || cleaned[pos] === '%')
    ) {
      const op = cleaned[pos++];
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') left = right === 0 ? Number.NaN : left / right;
      else left = left % right;
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (pos < cleaned.length && cleaned[pos] === '^') {
      pos++;
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = (): number => {
    if (cleaned[pos] === '+') {
      pos++;
      return parseUnary();
    }
    if (cleaned[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (cleaned[pos] === '(') {
      pos++;
      const val = parseExpr();
      if (cleaned[pos] !== ')') return Number.NaN;
      pos++;
      return val;
    }
    const start = pos;
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) pos++;
    if (start === pos) return Number.NaN;
    const num = Number(cleaned.slice(start, pos));
    if (cleaned[pos] === '%' && (pos + 1 === cleaned.length || /[+\-*/)^]/.test(cleaned[pos + 1]))) {
      pos++;
      return num / 100;
    }
    return num;
  };

  const result = parseExpr();
  if (pos !== cleaned.length || !Number.isFinite(result)) return null;
  return result;
}

const CONVERSIONS: Record<string, { to: string; fn: (v: number) => number }[]> = {
  usd: [{ to: 'vnd', fn: (v) => v * 25400 }, { to: 'eur', fn: (v) => v * 0.92 }],
  vnd: [{ to: 'usd', fn: (v) => v / 25400 }],
  eur: [{ to: 'usd', fn: (v) => v / 0.92 }, { to: 'vnd', fn: (v) => v * 27500 }],
  km: [{ to: 'mi', fn: (v) => v * 0.621371 }, { to: 'm', fn: (v) => v * 1000 }],
  mi: [{ to: 'km', fn: (v) => v * 1.60934 }],
  kg: [{ to: 'lb', fn: (v) => v * 2.20462 }],
  lb: [{ to: 'kg', fn: (v) => v / 2.20462 }],
  c: [{ to: 'f', fn: (v) => (v * 9) / 5 + 32 }],
  f: [{ to: 'c', fn: (v) => ((v - 32) * 5) / 9 }],
  mb: [{ to: 'gb', fn: (v) => v / 1024 }, { to: 'kb', fn: (v) => v * 1024 }],
  gb: [{ to: 'mb', fn: (v) => v * 1024 }, { to: 'tb', fn: (v) => v / 1024 }],
};

export function evaluateCommandInput(raw: string, lang: ResolvedLanguage = 'vi'): CommandPreview {
  const input = raw.trim();
  const locale = getLocaleTag(lang);

  if (!input) {
    return {
      kind: 'empty',
      title: tr(
        lang,
        'Gõ phép tính, đổi đơn vị hoặc lệnh bắt đầu bằng >',
        'Type math, unit conversion, or a > command',
      ),
      subtitle: tr(
        lang,
        'Ví dụ: 250000 * 1.08 • 100 usd to vnd • >note Mua cà phê • >zen • >ocr',
        'Examples: 250000 * 1.08 • 100 usd to vnd • >note Buy coffee • >zen • >ocr',
      ),
    };
  }

  // Quick note shortcut: ">note <text>", ">ghichu <text>", or "note: <text>"
  const noteMatch = input.match(/^(?:>note|>ghichu|note:)\s+(.+)$/i);
  if (noteMatch) {
    return {
      kind: 'note',
      title: tr(
        lang,
        `Lưu vào Sổ ghi chú: "${noteMatch[1].slice(0, 60)}"`,
        `Save to Notebook: "${noteMatch[1].slice(0, 60)}"`,
      ),
      subtitle: tr(lang, 'Nhấn Enter để tạo ghi chú ngay lập tức', 'Press Enter to create note'),
      actionId: 'note',
      payload: noteMatch[1],
    };
  }

  // Built-in quick actions (supports both English & Vietnamese command aliases)
  if (input.startsWith('>')) {
    const cmd = input.slice(1).toLowerCase();
    const map: Array<{
      keys: string[];
      id: CommandPreview['actionId'];
      title: string;
      sub: string;
    }> = [
      {
        keys: ['snip', 'chup'],
        id: 'snip',
        title: tr(lang, 'Chụp nhanh vùng màn hình', 'Capture Screen Region'),
        sub: tr(lang, 'Mở công cụ cắt ảnh màn hình', 'Launch native screenshot snipping tool'),
      },
      {
        keys: ['lock', 'khoa'],
        id: 'lock',
        title: tr(lang, 'Khóa màn hình ngay', 'Lock Screen Now'),
        sub: tr(lang, 'Khóa phiên làm việc máy tính', 'Lock your desktop session'),
      },
      {
        keys: ['caffeine', 'sang'],
        id: 'caffeine',
        title: tr(lang, 'Bật / Tắt Giữ sáng màn hình', 'Toggle Keep Awake (Caffeine)'),
        sub: tr(lang, 'Ngăn màn hình tự động tắt', 'Prevent display sleep'),
      },
      {
        keys: ['zen', 'thugian'],
        id: 'zen',
        title: tr(lang, 'Bật / Tắt Chế độ Thư giãn (Zen)', 'Toggle Zen Mode'),
        sub: tr(
          lang,
          'Giữ sáng + Tạm dừng nhạc + Tiếng mưa êm (không chạy đồng hồ Tập trung)',
          'Keep awake + Pause media + Soft rain (does not start Focus Timer)',
        ),
      },
      {
        keys: ['breathe', 'tho', 'hittho'],
        id: 'breathe',
        title: tr(lang, 'Hít thở xả stress 60 giây', '60s Stress-Relief Breathing'),
        sub: tr(lang, 'Nhịp hít thở co giãn mượt bằng vật lý RK4', 'Smooth RK4 guided breathing pacer'),
      },
      {
        keys: ['mic'],
        id: 'mic',
        title: tr(lang, 'Bật / Tắt Micro toàn hệ thống', 'Toggle System Microphone Mute'),
        sub: tr(lang, 'Tắt tiếng hoặc mở lại micro mặc định', 'Mute or unmute default mic'),
      },
      {
        keys: ['mute', 'tatloa'],
        id: 'mute',
        title: tr(lang, 'Bật / Tắt tiếng Loa', 'Toggle Speaker Mute'),
        sub: tr(lang, 'Tắt tiếng hoặc mở lại âm lượng hệ thống', 'Mute or unmute master audio'),
      },
      {
        keys: ['ocr', 'quet'],
        id: 'ocr',
        title: tr(lang, 'Quét chữ OCR từ ảnh bộ nhớ tạm', 'Run OCR on Clipboard Image'),
        sub: tr(lang, 'Trích xuất văn bản từ ảnh chụp màn hình', 'Extract text from clipboard screenshot'),
      },
      {
        keys: ['color', 'mau'],
        id: 'color',
        title: tr(lang, 'Mở ống hút màu trên màn hình', 'Open Screen Eyedropper'),
        sub: tr(lang, 'Lấy mã màu #HEX và tự động sao chép', 'Pick #HEX color and auto-copy'),
      },
      {
        keys: ['ports', 'cong'],
        id: 'ports',
        title: tr(lang, 'Xem các cổng Localhost đang mở', 'Inspect Listening Localhost Ports'),
        sub: tr(lang, 'Chuyển nhanh sang tab Cổng & Docker', 'Jump to Ports & Docker tab'),
      },
      {
        keys: ['ai', 'giamsat'],
        id: 'ai',
        title: tr(lang, 'Mở bảng Giám sát AI đang chạy', 'Open Running AI Monitor'),
        sub: tr(lang, 'Xem tiến trình AI, Webhook và thông báo Ting-Ting', 'View AI processes, webhook & Ting-Ting alerts'),
      },
      {
        keys: ['bell', 'chuong', 'muteai'],
        id: 'bell',
        title: tr(lang, 'Bật / Tắt chuông thông báo AI', 'Toggle AI Notification Bell'),
        sub: tr(lang, 'Tắt hoặc bật lại âm báo Ting-Ting khi có request AI', 'Mute or unmute Ting-Ting chime for AI alerts'),
      },
    ];
    const hit = map.find((m) => m.keys.some((k) => k.startsWith(cmd))) ?? map[0];
    return {
      kind: 'action',
      title: hit.title,
      subtitle: hit.sub,
      actionId: hit.id,
    };
  }

  // Unit & currency conversion: "<number> <from> to <to>"
  const convMatch = input.match(/^(-?\d+(?:\.\d+)?)\s*([a-z]+)\s+(?:to|in|sang)\s+([a-z]+)$/i);
  if (convMatch) {
    const val = Number.parseFloat(convMatch[1]);
    const from = convMatch[2].toLowerCase();
    const to = convMatch[3].toLowerCase();
    const rule = CONVERSIONS[from]?.find((r) => r.to === to);
    if (rule) {
      const converted = rule.fn(val);
      const formatted = converted.toLocaleString(locale, { maximumFractionDigits: 3 });
      return {
        kind: 'convert',
        title: `${formatted} ${to.toUpperCase()}`,
        subtitle: tr(
          lang,
          `${val} ${from.toUpperCase()} → Nhấn Enter để sao chép kết quả`,
          `${val} ${from.toUpperCase()} → Press Enter to copy result`,
        ),
        copyValue: `${formatted} ${to.toUpperCase()}`,
      };
    }
  }

  // Math expression
  const mathVal = evaluateMath(input);
  if (mathVal !== null) {
    const formatted = Number.isInteger(mathVal)
      ? mathVal.toLocaleString(locale)
      : Number(mathVal.toFixed(6)).toLocaleString(locale, { maximumFractionDigits: 6 });
    return {
      kind: 'math',
      title: `= ${formatted}`,
      subtitle: tr(
        lang,
        'Nhấn Enter để sao chép giá trị chính xác vào bộ nhớ tạm',
        'Press Enter to copy exact value to clipboard',
      ),
      copyValue: String(Number(mathVal.toFixed(6))),
    };
  }

  return {
    kind: 'note',
    title: tr(
      lang,
      `Lưu "${input.slice(0, 56)}" vào Sổ ghi chú`,
      `Save "${input.slice(0, 56)}" to Notebook`,
    ),
    subtitle: tr(lang, 'Nhấn Enter để tạo ghi chú nhanh', 'Press Enter to create quick note'),
    actionId: 'note',
    payload: input,
  };
}
