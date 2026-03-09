import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { encryptCredentials, decryptCredentials, getEncryptionKey } from '../src/lib/crypto.js';

describe('Credentials Encryption', () => {
  const testKey = Buffer.from(
    'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2',
    'hex',
  );

  it('encrypts and decrypts a simple string', () => {
    const plaintext = '{"webhookUrl":"https://hooks.slack.com/test"}';
    const encrypted = encryptCredentials(plaintext, testKey);
    const decrypted = decryptCredentials(encrypted, testKey);

    expect(decrypted).toBe(plaintext);
    expect(encrypted).not.toBe(plaintext);
  });

  it('produces format iv:ciphertext:tag', () => {
    const encrypted = encryptCredentials('test', testKey);
    const parts = encrypted.split(':');

    expect(parts).toHaveLength(3);
    // IV = 16 bytes = 32 hex chars
    expect(parts[0]).toHaveLength(32);
    // Tag = 16 bytes = 32 hex chars
    expect(parts[2]).toHaveLength(32);
  });

  it('produces different ciphertexts for the same plaintext (random IV)', () => {
    const plaintext = 'same-input';
    const encrypted1 = encryptCredentials(plaintext, testKey);
    const encrypted2 = encryptCredentials(plaintext, testKey);

    expect(encrypted1).not.toBe(encrypted2);
    // But both decrypt to the same value
    expect(decryptCredentials(encrypted1, testKey)).toBe(plaintext);
    expect(decryptCredentials(encrypted2, testKey)).toBe(plaintext);
  });

  it('fails to decrypt with wrong key', () => {
    const plaintext = 'secret-data';
    const encrypted = encryptCredentials(plaintext, testKey);

    const wrongKey = Buffer.from(
      'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
      'hex',
    );

    expect(() => decryptCredentials(encrypted, wrongKey)).toThrow();
  });

  it('fails on invalid encrypted format', () => {
    expect(() => decryptCredentials('invalid', testKey)).toThrow('Invalid encrypted credentials format');
    expect(() => decryptCredentials('a:b', testKey)).toThrow('Invalid encrypted credentials format');
  });

  it('handles complex JSON credentials', () => {
    const credentials = JSON.stringify({
      accessToken: 'xoxb-12345-67890-abcdef',
      refreshToken: 'rt_1234567890',
      expiresAt: '2026-12-31T23:59:59Z',
    });

    const encrypted = encryptCredentials(credentials, testKey);
    const decrypted = decryptCredentials(encrypted, testKey);
    const parsed = JSON.parse(decrypted);

    expect(parsed.accessToken).toBe('xoxb-12345-67890-abcdef');
    expect(parsed.refreshToken).toBe('rt_1234567890');
    expect(parsed.expiresAt).toBe('2026-12-31T23:59:59Z');
  });

  it('handles Unicode content', () => {
    const plaintext = '{"displayName":"営業チーム Slack"}';
    const encrypted = encryptCredentials(plaintext, testKey);
    const decrypted = decryptCredentials(encrypted, testKey);

    expect(decrypted).toBe(plaintext);
  });

  describe('getEncryptionKey()', () => {
    const originalKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
    const originalEnv = process.env.NODE_ENV;

    afterEach(() => {
      if (originalKey !== undefined) {
        process.env.CREDENTIALS_ENCRYPTION_KEY = originalKey;
      } else {
        delete process.env.CREDENTIALS_ENCRYPTION_KEY;
      }
      if (originalEnv !== undefined) {
        process.env.NODE_ENV = originalEnv;
      } else {
        delete process.env.NODE_ENV;
      }
    });

    it('returns dev fallback key when env not set', () => {
      delete process.env.CREDENTIALS_ENCRYPTION_KEY;
      process.env.NODE_ENV = 'development';

      const key = getEncryptionKey();
      expect(key).toBeInstanceOf(Buffer);
      expect(key.length).toBe(32);
    });

    it('uses env var when set', () => {
      const hexKey = 'a'.repeat(64); // 32 bytes
      process.env.CREDENTIALS_ENCRYPTION_KEY = hexKey;

      const key = getEncryptionKey();
      expect(key).toBeInstanceOf(Buffer);
      expect(key.length).toBe(32);
    });

    it('throws on invalid key length', () => {
      process.env.CREDENTIALS_ENCRYPTION_KEY = 'tooshort';

      expect(() => getEncryptionKey()).toThrow('64 hex characters');
    });
  });
});
