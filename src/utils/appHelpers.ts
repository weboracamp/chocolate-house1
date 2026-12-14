// Shared timezone, money precision, validation, ID generation, and sanitization helpers

export const CAIRO_TIME_ZONE = 'Africa/Cairo';
export const MAX_MONEY_AMOUNT = 100_000;
export const MAX_SHIFT_CASH_AMOUNT = 10_000_000;

/**
 * Round monetary values consistently to 2 decimal places using epsilon correction
 * to eliminate IEEE-754 floating-point drift (e.g. 0.1 + 0.2 -> 0.3).
 */
export function roundMoney(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Parse and validate a user-entered numeric amount.
 */
export function parseValidAmount(
  value: unknown,
  options: { min?: number; max?: number; round?: boolean } = {}
): { ok: true; value: number } | { ok: false } {
  const { min = 0, max = MAX_MONEY_AMOUNT, round = true } = options;
  const raw = typeof value === 'string' ? value.trim() : value;
  if (raw === '' || raw === null || raw === undefined) return { ok: false };
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) {
    return { ok: false };
  }
  return { ok: true, value: round ? roundMoney(num) : num };
}

interface CairoDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number;
  minute: number;
  second: number;
}

const cairoPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CAIRO_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export function getCairoDateParts(input: Date | string | number = new Date()): CairoDateParts | null {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return null;

  const parts = cairoPartsFormatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hourRaw = Number(map.hour);
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const minute = Number(map.minute);
  const second = Number(map.second);

  if (![year, month, day, hour, minute, second].every(Number.isFinite)) {
    return null;
  }

  return { year, month, day, hour, minute, second };
}

export function getCairoDateKey(input: Date | string | number = new Date()): string {
  const parts = getCairoDateParts(input);
  if (!parts) return '';
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function getCairoMonthKey(input: Date | string | number = new Date()): string {
  const parts = getCairoDateParts(input);
  if (!parts) return '';
  return `${parts.year}-${String(parts.month).padStart(2, '0')}`;
}

export function getCairoYearKey(input: Date | string | number = new Date()): string {
  const parts = getCairoDateParts(input);
  if (!parts) return '';
  return `${parts.year}`;
}

export function isSameCairoDay(a: Date | string | number, b: Date | string | number = new Date()): boolean {
  const ka = getCairoDateKey(a);
  const kb = getCairoDateKey(b);
  return ka !== '' && ka === kb;
}

export function isSameCairoMonth(a: Date | string | number, b: Date | string | number = new Date()): boolean {
  const ka = getCairoMonthKey(a);
  const kb = getCairoMonthKey(b);
  return ka !== '' && ka === kb;
}

export function isSameCairoYear(a: Date | string | number, b: Date | string | number = new Date()): boolean {
  const ka = getCairoYearKey(a);
  const kb = getCairoYearKey(b);
  return ka !== '' && ka === kb;
}

/**
 * Determine UTC offset (in milliseconds) of Africa/Cairo at a given timestamp.
 * Handles DST transitions automatically via Intl.DateTimeFormat.
 */
function getCairoUtcOffsetMs(utcTimestampMs: number): number {
  const parts = getCairoDateParts(utcTimestampMs);
  if (!parts) return 2 * 60 * 60 * 1000;
  const asUtcMs = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const truncatedRefMs = Math.floor(utcTimestampMs / 1000) * 1000;
  return asUtcMs - truncatedRefMs;
}

function cairoWallClockToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number
): number {
  const approxUtcMs = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const offset1 = getCairoUtcOffsetMs(approxUtcMs);
  const refinedUtcMs = approxUtcMs - offset1;
  const offset2 = getCairoUtcOffsetMs(refinedUtcMs);
  return approxUtcMs - offset2;
}

export function getCairoDayBoundsIso(reference: Date | string | number = new Date()): {
  dateKey: string;
  startIso: string;
  endIso: string;
} {
  const parts = getCairoDateParts(reference) ?? {
    year: new Date().getUTCFullYear(),
    month: new Date().getUTCMonth() + 1,
    day: new Date().getUTCDate(),
    hour: 0,
    minute: 0,
    second: 0,
  };
  const startMs = cairoWallClockToUtcMs(parts.year, parts.month, parts.day, 0, 0, 0, 0);
  const endMs = cairoWallClockToUtcMs(parts.year, parts.month, parts.day, 23, 59, 59, 999);
  return {
    dateKey: `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`,
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

export function getCairoMonthBoundsIso(reference: Date | string | number = new Date()): {
  monthKey: string;
  year: number;
  monthIndex: number;
  startIso: string;
  endIso: string;
} {
  const parts = getCairoDateParts(reference) ?? {
    year: new Date().getUTCFullYear(),
    month: new Date().getUTCMonth() + 1,
    day: new Date().getUTCDate(),
    hour: 0,
    minute: 0,
    second: 0,
  };
  const lastDay = new Date(Date.UTC(parts.year, parts.month, 0)).getUTCDate();
  const startMs = cairoWallClockToUtcMs(parts.year, parts.month, 1, 0, 0, 0, 0);
  const endMs = cairoWallClockToUtcMs(parts.year, parts.month, lastDay, 23, 59, 59, 999);
  return {
    monthKey: `${parts.year}-${String(parts.month).padStart(2, '0')}`,
    year: parts.year,
    monthIndex: parts.month - 1,
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

export function getCairoYearBoundsIso(reference: Date | string | number = new Date()): {
  yearKey: string;
  year: number;
  startIso: string;
  endIso: string;
} {
  const parts = getCairoDateParts(reference) ?? {
    year: new Date().getUTCFullYear(),
    month: 1,
    day: 1,
    hour: 0,
    minute: 0,
    second: 0,
  };
  const startMs = cairoWallClockToUtcMs(parts.year, 1, 1, 0, 0, 0, 0);
  const endMs = cairoWallClockToUtcMs(parts.year, 12, 31, 23, 59, 59, 999);
  return {
    yearKey: `${parts.year}`,
    year: parts.year,
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

export function getCairoPeriodBoundsIso(
  period: 'daily' | 'monthly' | 'yearly',
  reference: Date | string | number = new Date()
): { startIso: string; endIso: string } {
  if (period === 'daily') {
    const { startIso, endIso } = getCairoDayBoundsIso(reference);
    return { startIso, endIso };
  }
  if (period === 'monthly') {
    const { startIso, endIso } = getCairoMonthBoundsIso(reference);
    return { startIso, endIso };
  }
  const { startIso, endIso } = getCairoYearBoundsIso(reference);
  return { startIso, endIso };
}

/**
 * Generate a standard RFC-4122 v4 UUID suitable for Postgres TEXT/UUID primary keys
 * and deterministic dedupe between optimistic state and Realtime INSERT events.
 */
export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Generate a collision-resistant CH- prefixed order number (e.g. CH-261214-8F3K2A).
 * Combines Cairo YYMMDD date with 6 base36 crypto-random chars (~2.17B combinations/day).
 */
export function generateOrderNumber(): string {
  const parts = getCairoDateParts(new Date());
  const yy = parts ? String(parts.year).slice(-2) : String(new Date().getUTCFullYear()).slice(-2);
  const mm = parts ? String(parts.month).padStart(2, '0') : String(new Date().getUTCMonth() + 1).padStart(2, '0');
  const dd = parts ? String(parts.day).padStart(2, '0') : String(new Date().getUTCDate()).padStart(2, '0');

  const alphabet = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let suffix = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }

  return `CH-${yy}${mm}${dd}-${suffix}`;
}

/**
 * Neutralize Excel/CSV formula injection (=, +, -, @, Tab, CR),
 * including strings padded with leading whitespace.
 */
export function sanitizeExcelCell(value: unknown): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  const str = String(value);
  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function sanitizeTelHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const cleaned = String(phone).replace(/[^0-9+]/g, '');
  if (!cleaned || cleaned === '+') return null;
  return `tel:${cleaned}`;
}

export function sanitizeWhatsAppDigits(phone: string | null | undefined): string {
  if (!phone) return '';
  return String(phone).replace(/[^0-9]/g, '');
}

export function sanitizeMailtoHref(email: string | null | undefined): string | null {
  if (!email) return null;
  const cleaned = String(email).trim().replace(/[\r\n\s<>]/g, '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) return null;
  return `mailto:${cleaned}`;
}
