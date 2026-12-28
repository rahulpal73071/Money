import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function resolveSecretKey(overrideSecret?: string): Buffer {
  const raw = overrideSecret ?? process.env.APP_ENCRYPTION_KEY;
  if (!raw || raw.trim().length < 16) {
    throw new Error(
      "APP_ENCRYPTION_KEY is missing or too short. Provide a 32-byte base64 secret."
    );
  }

  const trimmed = raw.trim();
  // Try base64 32-byte decode first; otherwise derive a 32-byte key via SHA-256
  const decoded = Buffer.from(trimmed, "base64");
  if (decoded.length === 32 && decoded.toString("base64") === trimmed) {
    return decoded;
  }

  return crypto.createHash("sha256").update(trimmed, "utf8").digest();
}

/**
 * Encrypts a sensitive string (such as a user-provided Gemini API key)
 * using AES-256-GCM with a random 96-bit IV per encryption.
 * Output format: `v1:<iv_b64>:<tag_b64>:<ciphertext_b64>`
 */
export function encryptSecret(plaintext: string, secretOverride?: string): string {
  if (!plaintext || typeof plaintext !== "string") {
    throw new Error("Cannot encrypt an empty secret");
  }
  const key = resolveSecretKey(secretOverride);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    "v1",
    iv.toString("base64"),
    tag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

/**
 * Decrypts a secret produced by `encryptSecret`.
 */
export function decryptSecret(payload: string, secretOverride?: string): string {
  if (!payload || typeof payload !== "string") {
    throw new Error("Encrypted payload is missing");
  }
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Unsupported encrypted secret format");
  }

  const [, ivB64, tagB64, dataB64] = parts;
  const key = resolveSecretKey(secretOverride);
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const ciphertext = Buffer.from(dataB64, "base64");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(tag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * Masks an API key safely for UI display (`••••••••1234`), never exposing full secret.
 */
export function getKeyLast4(secret: string): string {
  const clean = secret.trim();
  if (clean.length <= 4) return "****";
  return clean.slice(-4);
}
