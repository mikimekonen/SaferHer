import { DecryptionError, EncryptionService } from '../../src/common/crypto/encryption.service';
import { anonymizeIpPrefix, redactSensitiveObject } from '../../src/common/crypto/redaction';
import { randomBytes } from 'crypto';

describe('EncryptionService & Privacy Utilities', () => {
  const keyV1 = randomBytes(32);
  const keyV2 = randomBytes(32);
  const hmacKey = randomBytes(32);

  it('encrypts and decrypts UTF-8 strings (including Amharic Ethiopic script) with unique IVs', () => {
    const service = new EncryptionService({
      activeVersion: 1,
      encryptionKeys: { 1: keyV1 },
      blindIndexHmacKey: hmacKey,
    });

    const plaintext = 'ሃና ተስፋዬ · ቦሌ ክፍለ ከተማ (+251911000001)';
    const enc1 = service.encrypt(plaintext);
    const enc2 = service.encrypt(plaintext);

    expect(enc1).not.toEqual(enc2);
    expect(enc1.startsWith('v1:')).toBe(true);
    expect(service.decrypt(enc1)).toEqual(plaintext);
    expect(service.decrypt(enc2)).toEqual(plaintext);
  });

  it('supports key rotation by decrypting v1 payloads when v2 is active', () => {
    const v1Service = new EncryptionService({
      activeVersion: 1,
      encryptionKeys: { 1: keyV1 },
      blindIndexHmacKey: hmacKey,
    });
    const oldCiphertext = v1Service.encrypt('9.005401,38.763611');

    const v2Service = new EncryptionService({
      activeVersion: 2,
      encryptionKeys: { 1: keyV1, 2: keyV2 },
      blindIndexHmacKey: hmacKey,
    });
    const newCiphertext = v2Service.encrypt('9.010000,38.770000');

    expect(newCiphertext.startsWith('v2:')).toBe(true);
    expect(v2Service.decrypt(oldCiphertext)).toEqual('9.005401,38.763611');
    expect(v2Service.decrypt(newCiphertext)).toEqual('9.010000,38.770000');
  });

  it('rejects tampered ciphertext or malformed payloads', () => {
    const service = new EncryptionService({
      activeVersion: 1,
      encryptionKeys: { 1: keyV1 },
      blindIndexHmacKey: hmacKey,
    });

    const ciphertext = service.encrypt('sensitive-location');
    const parts = ciphertext.split(':');
    const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:AAAA${parts[3]?.slice(4)}`;

    expect(() => service.decrypt(tampered)).toThrow(DecryptionError);
    expect(() => service.decrypt('invalid-payload')).toThrow(DecryptionError);
  });

  it('produces deterministic blind indexes and one-way SHA-256 token hashes', () => {
    const service = new EncryptionService({
      activeVersion: 1,
      encryptionKeys: { 1: keyV1 },
      blindIndexHmacKey: hmacKey,
    });

    const idxA = service.computeBlindIndex('+251911223344');
    const idxB = service.computeBlindIndex('+251911223344');
    const idxC = service.computeBlindIndex('+251911223345');

    expect(idxA).toEqual(idxB);
    expect(idxA).not.toEqual(idxC);
    expect(idxA).toHaveLength(64);

    const token = service.generateOpaqueToken();
    expect(token.length).toBeGreaterThan(40);
    expect(service.hashToken(token)).toHaveLength(64);
    expect(service.hashToken(token)).not.toEqual(token);
  });

  it('redacts PII and coordinates in log payloads and truncates client IPs', () => {
    const redacted = redactSensitiveObject({
      requestId: 'req_123',
      password: 'secret-password',
      nested: { latitude: 9.03, longitude: 38.74, status: 'QUEUED' },
    }) as Record<string, unknown>;

    expect(redacted.password).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).latitude).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).status).toBe('QUEUED');

    expect(anonymizeIpPrefix('::ffff:196.188.45.123')).toBe('196.188.45.0/24');
    expect(anonymizeIpPrefix('2001:db8:85a3:0:0:8a2e:370:7334')).toBe('2001:db8:85a3::/48');
  });
});
