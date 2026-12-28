import Decimal from "decimal.js";

export type NumberFormatStyle = "indian" | "international";
export type DateFormatStyle = "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";

export const CURRENCY_META: Record<
  string,
  { symbol: string; code: string; name: string; decimals: number }
> = {
  INR: { symbol: "₹", code: "INR", name: "Indian Rupee", decimals: 2 },
  USD: { symbol: "$", code: "USD", name: "US Dollar", decimals: 2 },
  EUR: { symbol: "€", code: "EUR", name: "Euro", decimals: 2 },
  GBP: { symbol: "£", code: "GBP", name: "British Pound", decimals: 2 },
  AED: { symbol: "AED ", code: "AED", name: "UAE Dirham", decimals: 2 },
  SGD: { symbol: "S$", code: "SGD", name: "Singapore Dollar", decimals: 2 },
};

export function toDecimal(value: number | string | Decimal | null | undefined): Decimal {
  if (value instanceof Decimal) return value;
  if (value === null || value === undefined || value === "") return new Decimal(0);
  try {
    return new Decimal(value);
  } catch {
    return new Decimal(0);
  }
}

export function round2(value: number | string | Decimal): number {
  return toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function formatMoney(
  amount: number | string | Decimal,
  options?: {
    currency?: string;
    numberFormat?: NumberFormatStyle;
    compact?: boolean;
    showDecimals?: boolean;
    privacyMode?: boolean;
    showSign?: boolean;
  }
): string {
  const currency = options?.currency ?? "INR";
  const meta = CURRENCY_META[currency] ?? { symbol: `${currency} `, code: currency, decimals: 2 };

  if (options?.privacyMode) {
    return `${meta.symbol}•••••`;
  }

  const dec = toDecimal(amount);
  const isNeg = dec.isNegative();
  const abs = dec.abs();
  const num = abs.toNumber();
  const numberFormat = options?.numberFormat ?? "indian";

  let formatted = "";
  if (options?.compact && currency === "INR" && numberFormat === "indian") {
    if (num >= 10_000_000) {
      formatted = `${(num / 10_000_000).toFixed(2)} Cr`;
    } else if (num >= 100_000) {
      formatted = `${(num / 100_000).toFixed(2)} L`;
    } else if (num >= 1_000) {
      formatted = `${(num / 1_000).toFixed(1)}k`;
    }
  } else if (options?.compact) {
    if (num >= 1_000_000) {
      formatted = `${(num / 1_000_000).toFixed(2)}M`;
    } else if (num >= 1_000) {
      formatted = `${(num / 1_000).toFixed(1)}k`;
    }
  }

  if (!formatted) {
    const showDecimals =
      options?.showDecimals !== undefined
        ? options.showDecimals
        : !abs.mod(1).isZero();
    const locale = numberFormat === "indian" ? "en-IN" : "en-US";
    formatted = new Intl.NumberFormat(locale, {
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    }).format(num);
  }

  const sign = isNeg ? "-" : options?.showSign && dec.greaterThan(0) ? "+" : "";
  return `${sign}${meta.symbol}${formatted}`;
}

export function convertCurrency(
  amount: number | string | Decimal,
  fromCurrency: string,
  toCurrency: string,
  ratesInrPerUnit: Record<string, number>
): number {
  if (fromCurrency === toCurrency) return round2(amount);
  const fromRate = ratesInrPerUnit[fromCurrency] ?? 1;
  const toRate = ratesInrPerUnit[toCurrency] ?? 1;
  if (toRate === 0) return round2(amount);
  // amount in INR = amount * fromRate; target = inr / toRate
  return round2(toDecimal(amount).times(fromRate).div(toRate));
}

export function formatDisplayDate(
  dateStr: string | Date,
  format: DateFormatStyle = "DD/MM/YYYY"
): string {
  const d = typeof dateStr === "string" ? new Date(`${dateStr.slice(0, 10)}T00:00:00`) : dateStr;
  if (Number.isNaN(d.getTime())) return String(dateStr);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();

  if (format === "MM/DD/YYYY") return `${mm}/${dd}/${yyyy}`;
  if (format === "YYYY-MM-DD") return `${yyyy}-${mm}-${dd}`;
  return `${dd}/${mm}/${yyyy}`;
}

export function getMonthKey(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  return `${yyyy}-${mm}`;
}

export function addMonthsToKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return getMonthKey(d);
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
}

export function getFinancialYearRange(
  refDate: Date = new Date(),
  startMonth: number = 4
): { label: string; startDate: string; endDate: string } {
  const year = refDate.getFullYear();
  const month = refDate.getMonth() + 1;
  const startYear = month >= startMonth ? year : year - 1;
  const endYear = startYear + 1;
  const start = new Date(startYear, startMonth - 1, 1);
  const end = new Date(endYear, startMonth - 1, 0);
  const toIso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const label =
    startMonth === 1
      ? `CY ${startYear}`
      : `FY ${startYear}-${String(endYear).slice(-2)}`;

  return { label, startDate: toIso(start), endDate: toIso(end) };
}
