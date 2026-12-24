import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as jwt from 'jsonwebtoken';
import { PrincipalType } from '@safeher/shared';
import { AppEnv } from '../config/env.schema';

export interface AccessTokenPayload {
  sub: string;
  principalType: PrincipalType;
  sid: string;
  ver: number;
}

const JWT_ISSUER = 'safeher-api';
const USER_AUDIENCE = 'safeher-user';
const ADMIN_AUDIENCE = 'safeher-admin';
export const ACCESS_TOKEN_TTL_SECONDS = 10 * 60; // 10 minutes
export const REFRESH_TOKEN_TTL_DAYS = 14;

@Injectable()
export class TokenService {
  constructor(private readonly configService: ConfigService<AppEnv, true>) {}

  signUserAccessToken(payload: Omit<AccessTokenPayload, 'principalType'>): string {
    const secret = this.configService.get('JWT_ACCESS_SECRET', { infer: true });
    return jwt.sign(
      {
        ...payload,
        principalType: PrincipalType.USER,
      },
      secret,
      {
        algorithm: 'HS256',
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        issuer: JWT_ISSUER,
        audience: USER_AUDIENCE,
      },
    );
  }

  verifyUserAccessToken(token: string): AccessTokenPayload | null {
    try {
      const secret = this.configService.get('JWT_ACCESS_SECRET', { infer: true });
      const decoded = jwt.verify(token, secret, {
        algorithms: ['HS256'],
        issuer: JWT_ISSUER,
        audience: USER_AUDIENCE,
      }) as jwt.JwtPayload & Partial<AccessTokenPayload>;

      if (
        typeof decoded.sub !== 'string' ||
        decoded.principalType !== PrincipalType.USER ||
        typeof decoded.sid !== 'string'
      ) {
        return null;
      }

      return {
        sub: decoded.sub,
        principalType: PrincipalType.USER,
        sid: decoded.sid,
        ver: typeof decoded.ver === 'number' ? decoded.ver : 1,
      };
    } catch {
      return null;
    }
  }

  signAdminAccessToken(payload: Omit<AccessTokenPayload, 'principalType'>): string {
    const secret = this.configService.get('ADMIN_JWT_ACCESS_SECRET', { infer: true });
    return jwt.sign(
      {
        ...payload,
        principalType: PrincipalType.ADMIN,
      },
      secret,
      {
        algorithm: 'HS256',
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        issuer: JWT_ISSUER,
        audience: ADMIN_AUDIENCE,
      },
    );
  }

  verifyAdminAccessToken(token: string): AccessTokenPayload | null {
    try {
      const secret = this.configService.get('ADMIN_JWT_ACCESS_SECRET', { infer: true });
      const decoded = jwt.verify(token, secret, {
        algorithms: ['HS256'],
        issuer: JWT_ISSUER,
        audience: ADMIN_AUDIENCE,
      }) as jwt.JwtPayload & Partial<AccessTokenPayload>;

      if (
        typeof decoded.sub !== 'string' ||
        decoded.principalType !== PrincipalType.ADMIN ||
        typeof decoded.sid !== 'string'
      ) {
        return null;
      }

      return {
        sub: decoded.sub,
        principalType: PrincipalType.ADMIN,
        sid: decoded.sid,
        ver: typeof decoded.ver === 'number' ? decoded.ver : 1,
      };
    } catch {
      return null;
    }
  }
}
