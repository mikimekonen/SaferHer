import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { ERROR_CODES } from '@safeher/shared';
import { AccountStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AppEnv } from '../config/env.schema';
import { AuthenticatedPrincipal } from '../decorators/current-user.decorator';
import { TokenService } from '../auth/token.service';

export const ACCESS_COOKIE_NAME = 'safeher_access';
export const REFRESH_COOKIE_NAME = 'safeher_refresh';
export const CSRF_HEADER_NAME = 'x-requested-with';
export const CSRF_HEADER_VALUE = 'SafeHerWeb';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function validateCsrfForCookieRequest(
  request: Request,
  allowedOriginsRaw: string,
): void {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) {
    return;
  }

  const csrfHeader = request.headers[CSRF_HEADER_NAME];
  if (csrfHeader !== CSRF_HEADER_VALUE) {
    throw new ForbiddenException({
      code: ERROR_CODES.CSRF_VALIDATION_FAILED,
      message: 'Missing required SafeHer CSRF protection header',
    });
  }

  const allowedOrigins = new Set(
    allowedOriginsRaw
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  );

  const originHeader = request.headers.origin;
  const refererHeader = request.headers.referer;
  let requestOrigin: string | null = null;

  if (typeof originHeader === 'string' && originHeader.length > 0) {
    requestOrigin = originHeader;
  } else if (typeof refererHeader === 'string' && refererHeader.length > 0) {
    try {
      requestOrigin = new URL(refererHeader).origin;
    } catch {
      requestOrigin = null;
    }
  }

  if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
    throw new ForbiddenException({
      code: ERROR_CODES.CSRF_VALIDATION_FAILED,
      message: 'Request origin is not permitted for cookie-authenticated mutation',
    });
  }
}

@Injectable()
export class UserAuthGuard implements CanActivate {
  constructor(
    private readonly tokenService: TokenService,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { currentUser?: AuthenticatedPrincipal }>();

    const authHeader = request.headers.authorization;
    let rawToken: string | undefined;
    let authTransport: 'cookie' | 'bearer' = 'cookie';

    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      rawToken = authHeader.slice('Bearer '.length).trim();
      authTransport = 'bearer';
    } else if (request.cookies && typeof request.cookies[ACCESS_COOKIE_NAME] === 'string') {
      rawToken = request.cookies[ACCESS_COOKIE_NAME];
      authTransport = 'cookie';
    }

    if (!rawToken) {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Authentication required',
      });
    }

    if (authTransport === 'cookie') {
      validateCsrfForCookieRequest(
        request,
        this.configService.get('ALLOWED_ORIGINS', { infer: true }),
      );
    }

    const payload = this.tokenService.verifyUserAccessToken(rawToken);
    if (!payload) {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Invalid or expired access token',
      });
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid },
      select: {
        id: true,
        userId: true,
        isRevoked: true,
        expiresAt: true,
        user: {
          select: {
            id: true,
            accountStatus: true,
            deletedAt: true,
          },
        },
      },
    });

    if (
      !session ||
      session.userId !== payload.sub ||
      session.isRevoked ||
      session.expiresAt <= new Date() ||
      session.user.deletedAt !== null
    ) {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Session is no longer active',
      });
    }

    if (session.user.accountStatus === AccountStatus.SUSPENDED) {
      throw new ForbiddenException({
        code: ERROR_CODES.ACCOUNT_SUSPENDED,
        message: 'Account has been suspended',
      });
    }

    if (session.user.accountStatus !== AccountStatus.ACTIVE) {
      throw new ForbiddenException({
        code: ERROR_CODES.EMAIL_NOT_VERIFIED,
        message: 'Account verification required',
      });
    }

    request.currentUser = {
      userId: session.userId,
      sessionId: session.id,
      authTransport,
    };
    return true;
  }
}
