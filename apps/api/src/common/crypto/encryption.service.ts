import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'crypto';

export class DecryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DecryptionError';
  }
}

export interface KeyringConfig {
  activeVersion: number;
  encryptionKeys: Record<number, Buffer>;
  blindIndexHmacKey: Buffer;
}

const IV_BYTES = 12;
const KEY_BYTES = 32;
const CIPHER_ALGO = 'aes-256-gcm';

export class EncryptionService {
  private readonly activeVersion: number;
  private readonly keys: Map<number, Buffer>;
  private readonly blindIndexKey: Buffer;

  constructor(config: KeyringConfig) {
    this.activeVersion = config.activeVersion;
    this.keys = new Map<number, Buffer>();

    for (const [verStr, keyBuf] of Object.entries(config.encryptionKeys)) {
      const version = Number(verStr);
      if (!Number.isInteger(version) || version <= 0) {
        throw new Error(`Invalid encryption key version: ${verStr}`);
      }
      if (keyBuf.length !== KEY_BYTES) {
        throw new Error(`Encryption key v${version} must be exactly ${KEY_BYTES} bytes`);
      }
      this.keys.set(version, keyBuf);
    }

    if (!this.keys.has(this.activeVersion)) {
      throw new Error(`Active encryption key version v${this.activeVersion} is missing from keyring`);
    }
    if (config.blindIndexHmacKey.length < KEY_BYTES) {
      throw new Error(`Blind index HMAC key must be at least ${KEY_BYTES} bytes`);
    }

    this.blindIndexKey = config.blindIndexHmacKey;
  }

  /**
   * Encrypts sensitive UTF-8 plaintext using AES-256-GCM with a unique 96-bit IV per record.
   * Output format: v<version>:<ivBase64>:<authTagBase64>:<ciphertextBase64>
   */
  encrypt(plaintext: string): string {
    const key = this.keys.get(this.activeVersion);
    if (!key) {
      throw new Error(`Missing active encryption key v${this.activeVersion}`);
    }

    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(CIPHER_ALGO, key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return [
      `v${this.activeVersion}`,
      iv.toString('base64'),
      authTag.toString('base64'),
      encrypted.toString('base64'),
    ].join(':');
  }

  /**
   * Decrypts an encrypted payload produced by encrypt() and verifies GCM authenticity.
   */
  decrypt(payload: string): string {
    const parts = payload.split(':');
    if (parts.length !== 4) {
      throw new DecryptionError('Malformed encrypted payload format');
    }

    const [versionTag, ivB64, tagB64, cipherB64] = parts;
    if (!versionTag || !versionTag.startsWith('v') || !ivB64 || !tagB64 || !cipherB64) {
      throw new DecryptionError('Malformed encrypted payload segments');
    }

    const version = Number(versionTag.slice(1));
    const key = this.keys.get(version);
    if (!key) {
      throw new DecryptionError(`Unsupported encryption key version v${version}`);
    }

    try {
      const iv = Buffer.from(ivB64, 'base64');
      const authTag = Buffer.from(tagB64, 'base64');
      const ciphertext = Buffer.from(cipherB64, 'base64');

      if (iv.length !== IV_BYTES || authTag.length !== 16) {
        throw new DecryptionError('Invalid IV or authentication tag length');
      }

      const decipher = createDecipheriv(CIPHER_ALGO, key, iv);
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return decrypted.toString('utf8');
    } catch (error) {
      if (error instanceof DecryptionError) {
        throw error;
      }
      throw new DecryptionError('Ciphertext integrity check failed');
    }
  }

  /**
   * Computes a deterministic HMAC-SHA256 blind index for canonicalized identifiers (email or E.164 phone).
   */
  computeBlindIndex(canonicalIdentifier: string): string {
    return createHmac('sha256', this.blindIndexKey).update(canonicalIdentifier, 'utf8').digest('hex');
  }

  /**
   * Generates a cryptographically strong opaque token (base64url).
   */
  generateOpaqueToken(byteLength = 48): string {
    return randomBytes(byteLength).toString('base64url');
  }

  /**
   * One-way SHA-256 digest for storing refresh/reset/verification tokens safely in DB.
   */
  hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken, 'utf8').digest('hex');
  }
}
