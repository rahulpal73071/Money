import type { PaymentMethod, Transaction, TransactionType } from "./types";

export interface ParsedCsvRow {
  rowIndex: number;
  date: string;
  description: string;
  merchant: string;
  amount: number;
  type: TransactionType;
  paymentMethod: PaymentMethod;
  notes: string;
  importHash: string;
}

/**
 * Parses raw CSV text handling quoted commas and escaped double quotes.
 */
export function parseCsvText(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

export function normalizeImportDate(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const month = dmy[2].padStart(2, "0");
    let year = dmy[3];
    if (year.length === 2) year = `20${year}`;
    return `${year}-${month}-${day}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * Deterministic lightweight hash for duplicate detection across CSV imports.
 */
export function computeImportHash(
  accountId: string,
  date: string,
  amount: number,
  description: string,
  type: TransactionType
): string {
  const input = `${accountId}|${date}|${amount.toFixed(2)}|${type}|${description.toLowerCase().trim()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `imp_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

export function mapCsvRowsToTransactions(params: {
  rows: string[][];
  hasHeader: boolean;
  accountId: string;
  mapping: {
    dateCol: number;
    descCol: number;
    amountCol: number;
    debitCol?: number;
    creditCol?: number;
    typeCol?: number;
    merchantCol?: number;
    notesCol?: number;
  };
}): ParsedCsvRow[] {
  const start = params.hasHeader ? 1 : 0;
  const result: ParsedCsvRow[] = [];

  for (let i = start; i < params.rows.length; i++) {
    const r = params.rows[i];
    const dateStr = normalizeImportDate(r[params.mapping.dateCol] ?? "");
    if (!dateStr) continue;

    const desc = (r[params.mapping.descCol] ?? "").trim();
    const merchant =
      params.mapping.merchantCol !== undefined && params.mapping.merchantCol >= 0
        ? (r[params.mapping.merchantCol] ?? "").trim()
        : desc.split("/")[0]?.slice(0, 48) ?? "";

    let amount = 0;
    let type: TransactionType = "expense";

    if (
      params.mapping.debitCol !== undefined &&
      params.mapping.debitCol >= 0 &&
      params.mapping.creditCol !== undefined &&
      params.mapping.creditCol >= 0
    ) {
      const debitRaw = (r[params.mapping.debitCol] ?? "").replace(/[^0-9.-]/g, "");
      const creditRaw = (r[params.mapping.creditCol] ?? "").replace(/[^0-9.-]/g, "");
      const debit = Math.abs(parseFloat(debitRaw) || 0);
      const credit = Math.abs(parseFloat(creditRaw) || 0);
      if (credit > 0 && debit === 0) {
        amount = credit;
        type = "income";
      } else if (debit > 0) {
        amount = debit;
        type = "expense";
      }
    } else {
      const rawAmt = (r[params.mapping.amountCol] ?? "").replace(/[^0-9.-]/g, "");
      const num = parseFloat(rawAmt);
      if (Number.isNaN(num) || num === 0) continue;
      amount = Math.abs(num);
      const typeRaw =
        params.mapping.typeCol !== undefined && params.mapping.typeCol >= 0
          ? (r[params.mapping.typeCol] ?? "").toLowerCase()
          : "";
      if (typeRaw.includes("cr") || typeRaw.includes("income") || num > 0 && typeRaw.includes("deposit")) {
        type = "income";
      } else if (typeRaw.includes("refund")) {
        type = "refund";
      } else if (num < 0) {
        type = "expense";
      } else if (!typeRaw && num > 0) {
        // Default positive single-column statement amounts to expense unless labeled credit/income
        type = desc.toLowerCase().includes("salary") || desc.toLowerCase().includes("credit")
          ? "income"
          : "expense";
      }
    }

    if (amount <= 0) continue;

    const lower = desc.toLowerCase();
    const paymentMethod: PaymentMethod = lower.includes("upi")
      ? "upi"
      : lower.includes("neft")
        ? "neft"
        : lower.includes("imps")
          ? "imps"
          : lower.includes("rtgs")
            ? "rtgs"
            : lower.includes("atm") || lower.includes("cash")
              ? "cash"
              : lower.includes("card")
                ? "debit_card"
                : "other";

    const notes =
      params.mapping.notesCol !== undefined && params.mapping.notesCol >= 0
        ? (r[params.mapping.notesCol] ?? "").trim()
        : "";

    result.push({
      rowIndex: i + 1,
      date: dateStr,
      description: desc || merchant || "Imported transaction",
      merchant,
      amount: Math.round(amount * 100) / 100,
      type,
      paymentMethod,
      notes,
      importHash: computeImportHash(params.accountId, dateStr, amount, desc, type),
    });
  }

  return result;
}

function escapeCsvCell(value: string): string {
  // Guard against spreadsheet formula injection (=, +, -, @)
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  if (/[",\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportTransactionsToCsv(
  transactions: Transaction[],
  accountNames: Record<string, string>,
  categoryNames: Record<string, string>
): string {
  const header = [
    "Date",
    "Type",
    "Amount",
    "Description",
    "Merchant",
    "Category",
    "Account",
    "Transfer To",
    "Payment Method",
    "Tags",
    "Notes",
  ];

  const lines = [header.join(",")];
  for (const tx of transactions) {
    lines.push(
      [
        tx.transaction_date,
        tx.type,
        tx.amount.toFixed(2),
        tx.description,
        tx.merchant_name,
        tx.category_id ? (categoryNames[tx.category_id] ?? "") : tx.is_split ? "Split" : "",
        accountNames[tx.account_id] ?? "",
        tx.transfer_account_id ? (accountNames[tx.transfer_account_id] ?? "") : "",
        tx.payment_method,
        (tx.tags ?? []).join("; "),
        tx.notes,
      ]
        .map((c) => escapeCsvCell(String(c ?? "")))
        .join(",")
    );
  }
  return lines.join("\n");
}
