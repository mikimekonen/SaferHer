import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { PasswordService } from '../../src/common/auth/password.service';
import { TokenService } from '../../src/common/auth/token.service';
import { AppEnv } from '../../src/common/config/env.schema';
import { validateCsrfForCookieRequest } from '../../src/common/guards/user-auth.guard';

describe('TokenService, PasswordService & Cookie CSRF Validation', () => {
  const mockConfig = {
    get: (key: string) => {
      if (key === 'JWT_ACCESS_SECRET') return 'u'.repeat(64);
      if (key === 'ADMIN_JWT_ACCESS_SECRET') return 'a'.repeat(64);
      return undefined;
    },
  } as unknown as ConfigService<AppEnv, true>;

  it('isolates User JWTs from Admin JWTs strictly', () => {
    const tokenService = new TokenService(mockConfig);

    const userJwt = tokenService.signUserAccessToken({ sub: 'user-1', sid: 'sess-1', ver: 1 });
    const adminJwt = tokenService.signAdminAccessToken({ sub: 'admin-1', sid: 'asess-1', ver: 1 });

    expect(tokenService.verifyUserAccessToken(userJwt)?.sub).toBe('user-1');
    expect(tokenService.verifyUserAccessToken(adminJwt)).toBeNull();
    expect(tokenService.verifyAdminAccessToken(adminJwt)?.sub).toBe('admin-1');
    expect(tokenService.verifyAdminAccessToken(userJwt)).toBeNull();
  });

  it('hashes passwords with Argon2id and runs dummy verification safely', async () => {
    const pwdService = new PasswordService();
    const hash = await pwdService.hash('SafeHer-Strong-2026');

    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await pwdService.verify(hash, 'SafeHer-Strong-2026')).toBe(true);
    expect(await pwdService.verify(hash, 'WrongPassword')).toBe(false);
    expect(await pwdService.verifyOrDummy(null, 'AnyPassword')).toBe(false);
  }, 120_000);

  it('enforces Origin and X-Requested-With on mutating cookie requests', () => {
    const allowedOrigins = 'http://localhost:3000';

    const getReq = { method: 'GET', headers: {} } as unknown as Request;
    expect(() => validateCsrfForCookieRequest(getReq, allowedOrigins)).not.toThrow();

    const missingHeaderReq = {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
    } as unknown as Request;
    expect(() => validateCsrfForCookieRequest(missingHeaderReq, allowedOrigins)).toThrow();

    const evilOriginReq = {
      method: 'DELETE',
      headers: { origin: 'https://evil.example', 'x-requested-with': 'SafeHerWeb' },
    } as unknown as Request;
    expect(() => validateCsrfForCookieRequest(evilOriginReq, allowedOrigins)).toThrow();

    const validReq = {
      method: 'PATCH',
      headers: { origin: 'http://localhost:3000', 'x-requested-with': 'SafeHerWeb' },
    } as unknown as Request;
    expect(() => validateCsrfForCookieRequest(validReq, allowedOrigins)).not.toThrow();
  });
});
