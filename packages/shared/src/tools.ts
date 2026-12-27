// RoamCut. Author: Ajay Reddy Gopu
/** Logic that the phone app and the website both need. */
export class SharedTools {
  /** Shows pence or cents as money, so no screen formats amounts by hand. */
  static formatMoney(minor: number, currency: string, locale = 'en-GB'): string {
    const format = new Intl.NumberFormat(locale, { style: 'currency', currency });
    const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
    return format.format(minor / 10 ** digits);
  }

  /** Reads typed money such as "84", "84.5" or "1,084.50" as pence. Null if it is not money. */
  static parseMoney(text: string): number | null {
    const clean = text.replace(/[\s,£€$]/g, '');
    const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(clean);
    return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0') || 0) : null;
  }

  /** Converts at a rate written as text, using whole numbers to avoid rounding drift. */
  static convertMinor(minor: number, rate: string): number {
    const [whole = '0', fraction = ''] = rate.split('.');
    const scale = 10n ** BigInt(fraction.length);
    const scaled = BigInt(minor) * BigInt(whole + fraction);
    return Number((scaled * 2n + scale) / (scale * 2n));
  }

  /** Splits an amount so the shares always add up; the first person takes odd pennies. */
  static splitMinor(total: number, people: number): number[] {
    if (people < 1) throw new RangeError('Need at least one person');
    const each = Math.floor(total / people);
    return Array.from({ length: people }, (_, i) => (i === 0 ? total - each * (people - 1) : each));
  }

  /** Reads DD/MM/YYYY as YYYY-MM-DD. Null if there is no such day or it is in the future. */
  static parseBirthDate(text: string, today = new Date()): string | null {
    const match = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})$/.exec(text.trim());
    if (!match) return null;
    const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(year, month - 1, day));
    const real = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
    return real && year > 1900 && date <= today ? date.toISOString().slice(0, 10) : null;
  }
}
