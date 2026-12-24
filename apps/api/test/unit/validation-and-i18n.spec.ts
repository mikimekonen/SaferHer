import {
  isValidCoordinates,
  normalizeEmail,
  normalizeEthiopianPhone,
} from '@safeher/shared';
import { I18N_MANIFEST, MESSAGES_BY_LOCALE, SUPPORTED_LOCALES } from '@safeher/i18n';
import { validateEnv } from '../../src/common/config/env.schema';
import { randomBytes } from 'crypto';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, val]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return flattenKeys(val as Record<string, unknown>, path);
    }
    return [path];
  });
}

describe('Shared Validation, Env Guardrails & Multilingual Parity', () => {
  it('normalizes Ethio Telecom (+2519) and Safaricom (+2517) Ethiopian numbers', () => {
    expect(normalizeEthiopianPhone('0911 22-3344')).toBe('+251911223344');
    expect(normalizeEthiopianPhone('+251711223344')).toBe('+251711223344');
    expect(normalizeEthiopianPhone('251911223344')).toBe('+251911223344');
    expect(normalizeEthiopianPhone('0811223344')).toBeNull();
    expect(normalizeEthiopianPhone('invalid')).toBeNull();
    expect(normalizeEmail(' Hanna.Test@Example.COM ')).toBe('hanna.test@example.com');
  });

  it('validates coordinate ranges safely', () => {
    expect(isValidCoordinates(9.032, 38.746)).toBe(true);
    expect(isValidCoordinates(91, 38.746)).toBe(false);
    expect(isValidCoordinates(9.032, Number.NaN)).toBe(false);
  });

  it('ensures en, am, and om translation files have identical key parity and valid Ethiopic script', () => {
    const enKeys = flattenKeys(MESSAGES_BY_LOCALE.en as unknown as Record<string, unknown>).sort();
    for (const locale of SUPPORTED_LOCALES) {
      const localeKeys = flattenKeys(
        MESSAGES_BY_LOCALE[locale] as unknown as Record<string, unknown>,
      ).sort();
      expect(localeKeys).toEqual(enKeys);
    }
    expect(/[\u1200-\u137F]/.test(MESSAGES_BY_LOCALE.am.common.tagline)).toBe(true);
    expect(I18N_MANIFEST.locales.am.humanReviewed).toBe(false);
    expect(I18N_MANIFEST.locales.om.humanReviewed).toBe(false);
  });

  it('rejects insecure environment configurations', () => {
    const key = randomBytes(32).toString('base64');
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
        REDIS_URL: 'redis://localhost:6379',
        ALLOWED_ORIGINS: 'https://safeher.et',
        JWT_ACCESS_SECRET: 'x'.repeat(64),
        JWT_REFRESH_SECRET: 'y'.repeat(64),
        ADMIN_JWT_ACCESS_SECRET: 'x'.repeat(64),
        DATA_ENCRYPTION_KEY_V1: key,
        BLIND_INDEX_HMAC_KEY: key,
        COOKIE_SECURE: 'true',
      }),
    ).toThrow(/ADMIN_JWT_ACCESS_SECRET/);
  });
});
