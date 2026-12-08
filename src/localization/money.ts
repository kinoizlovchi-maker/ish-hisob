import { currencies, type Currency } from '../../functions/src/payroll';

export function formatMoney(value: number | bigint, locale: string, currency: Currency): string {
  const digits = currencies[currency];
  const minor = BigInt(value);
  const scale = 10n ** BigInt(digits);
  const absolute = minor < 0n ? -minor : minor;
  const units = absolute / scale;
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
  });
  const fraction = (absolute % scale).toString().padStart(digits, '0');
  const safeUnits = units <= BigInt(Number.MAX_SAFE_INTEGER);
  // Hermes Intl accepts numbers. For larger balances, use only the locale's layout
  // and fill in the exact integer digits. Uzbek, Russian and English group by three.
  const magnitude = safeUnits ? Number(units) : 1_000_000;
  const parts = formatter.formatToParts(minor < 0n ? -magnitude : magnitude);
  const group = parts.find(part => part.type === 'group')?.value ?? '';
  let wroteInteger = false;
  return parts.map(part => {
    if (part.type === 'fraction') return fraction;
    if (safeUnits) return part.value;
    if (part.type === 'group') return '';
    if (part.type !== 'integer') return part.value;
    if (wroteInteger) return '';
    wroteInteger = true;
    return units.toString().replace(/\B(?=(\d{3})+(?!\d))/g, group);
  }).join('');
}
