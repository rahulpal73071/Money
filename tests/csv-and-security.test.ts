import { describe, expect, it } from "vitest";
import crypto from "node:crypto";
import {
  exportTransactionsToCsv,
  mapCsvRowsToTransactions,
  parseCsvText,
} from "@/lib/finance/csv";
import { decryptSecret, encryptSecret, getKeyLast4 } from "@/lib/security/encryption";
import { parseJsonResponse, sanitizeErrorMessage } from "@/lib/ai/gemini-server";
import type { Transaction } from "@/lib/finance/types";

describe("CSV Importer/Exporter & Security Encryption", () => {
  it("parses bank CSV rows with quoted commas and detects duplicate hashes", () => {
    const csv = `Date,Description,Amount
28/12/2026,"Swiggy, Bangalore",-450.50
2026-12-27,Monthly Salary Credit,95000`;

    const rows = parseCsvText(csv);
    expect(rows.length).toBe(3);

    const mapped = mapCsvRowsToTransactions({
      rows,
      hasHeader: true,
      accountId: "acc-hdfc",
      mapping: { dateCol: 0, descCol: 1, amountCol: 2 },
    });

    expect(mapped.length).toBe(2);
    expect(mapped[0].date).toBe("2026-12-28");
    expect(mapped[0].amount).toBe(450.5);
    expect(mapped[0].type).toBe("expense");
    expect(mapped[1].type).toBe("income");

    const mappedAgain = mapCsvRowsToTransactions({
      rows,
      hasHeader: true,
      accountId: "acc-hdfc",
      mapping: { dateCol: 0, descCol: 1, amountCol: 2 },
    });
    expect(mapped[0].importHash).toBe(mappedAgain[0].importHash);
  });

  it("escapes CSV formula injection characters on export", () => {
    const tx: Transaction = {
      id: "1",
      workspace_id: "w1",
      type: "expense",
      amount: 100,
      transaction_date: "2026-12-28",
      description: "=CMD('calc')",
      merchant_name: "+Malicious",
      category_id: null,
      account_id: "a1",
      transfer_account_id: null,
      payment_method: "upi",
      notes: "",
      is_split: false,
      is_recurring: false,
      is_cleared: true,
      is_reconciled: false,
      goal_id: null,
      debt_id: null,
      import_hash: null,
      is_demo: false,
      created_at: "2026-12-28T00:00:00Z",
    };

    const csv = exportTransactionsToCsv([tx], { a1: "HDFC" }, {});
    expect(csv).toContain("'=CMD('calc')");
    expect(csv).toContain("'+Malicious");
  });

  it("encrypts and decrypts Gemini API keys via AES-256-GCM and rejects tampering", () => {
    const secret = crypto.randomBytes(32).toString("base64");
    const sampleKey = "AIzaSyDummyExampleKey1234567890ABCD";

    const cipher = encryptSecret(sampleKey, secret);
    expect(cipher.startsWith("v1:")).toBe(true);
    expect(cipher).not.toContain(sampleKey);
    expect(getKeyLast4(sampleKey)).toBe("ABCD");

    const plain = decryptSecret(cipher, secret);
    expect(plain).toBe(sampleKey);

    // Tamper ciphertext
    const parts = cipher.split(":");
    const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:AAAA`;
    expect(() => decryptSecret(tampered, secret)).toThrow();
  });

  it("redacts AIza and AQ API keys from sanitized error logs and strips fenced JSON", () => {
    const fakeAizaKey = "AIzaSyTestSecretKey9876543210XYZ";
    const fakeAqKey = "AQ.TestDummySecretKey9876543210ABCDEFGHabcdefgh1234";
    const err = new Error(`Upstream failed with ${fakeAizaKey} and ${fakeAqKey}`);
    const sanitized = sanitizeErrorMessage(err);
    expect(sanitized).not.toContain(fakeAizaKey);
    expect(sanitized).not.toContain(fakeAqKey);
    expect(sanitized).toContain("[REDACTED_KEY]");

    const parsed = parseJsonResponse<{ ok: boolean }>('```json\n{"ok":true}\n```', { ok: false });
    expect(parsed.ok).toBe(true);
  });
});
