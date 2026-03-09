import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const TAG_LENGTH = 16;

/**
 * Get the encryption key from environment or fall back to a dev key.
 * In production, CREDENTIALS_ENCRYPTION_KEY must be set (32-byte hex = 64 hex chars).
 */
export function getEncryptionKey(): Buffer {
  const envKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (envKey) {
    const buf = Buffer.from(envKey, 'hex');
    if (buf.length !== 32) {
      throw new Error(
        `CREDENTIALS_ENCRYPTION_KEY must be 64 hex characters (32 bytes). Got ${envKey.length} characters.`,
      );
    }
    return buf;
  }

  // Dev fallback — deterministic key for development / testing only
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CREDENTIALS_ENCRYPTION_KEY is required in production');
  }

  return Buffer.from(
    'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2',
    'hex',
  );
}

/**
 * Encrypt a plaintext string using AES-256-GCM.
 * Returns: `iv_hex:ciphertext_hex:tag_hex`
 */
export function encryptCredentials(plaintext: string, key?: Buffer): string {
  const encKey = key ?? getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, encKey, iv);

  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${encrypted}:${tag.toString('hex')}`;
}

/**
 * Decrypt a ciphertext string produced by encryptCredentials.
 * Input: `iv_hex:ciphertext_hex:tag_hex`
 */
export function decryptCredentials(ciphertext: string, key?: Buffer): string {
  const encKey = key ?? getEncryptionKey();
  const parts = ciphertext.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted credentials format');
  }

  const [ivHex, encryptedHex, tagHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');

  const decipher = createDecipheriv(ALGORITHM, encKey, iv);
  decipher.setAuthTag(tag);

  let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}
