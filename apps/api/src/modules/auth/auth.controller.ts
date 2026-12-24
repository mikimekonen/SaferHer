import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { ClientPlatform, ERROR_CODES, LoginResponseDto } from '@safeher/shared';
import { AppEnv } from '../../common/config/env.schema';
import { AuthenticatedPrincipal, CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  UserAuthGuard,
  validateCsrfForCookieRequest,
} from '../../common/guards/user-auth.guard';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_DAYS } from '../../common/auth/token.service';
import { AuthService, AuthSessionTokens, RequestContextMeta } from './auth.service';
import {
  ResetPhoneDto,
  PhoneDto,
  VerifyPhoneDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  ResendVerificationDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/auth-actions.dto';
import { RegisterDto } from './dto/register.dto';
import { PhoneOtpService } from './phone-otp.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService<AppEnv, true>,
    private readonly phoneOtp: PhoneOtpService,
  ) {}

  @Post('register')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: 'Register an adult (18+) SafeHer user account' })
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.register(dto, this.extractContext(req));
  }

  @Post('verify-phone')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async verifyPhone(@Body() dto: VerifyPhoneDto) {
    return this.phoneOtp.verify(dto.phone, dto.code);
  }

  @Post('resend-phone')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async resendPhone(@Body() dto: PhoneDto) {
    const result = await this.phoneOtp.resend(dto.phone);
    return { message: 'If verification is pending, a code was requested.', ...result };
  }

  @Post('forgot-phone-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async forgotPhonePassword(@Body() dto: PhoneDto) {
    const result = await this.phoneOtp.requestReset(dto.phone);
    return { message: 'If the account is eligible, a code was requested.', ...result };
  }

  @Post('reset-phone-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async resetPhonePassword(@Body() dto: ResetPhoneDto) {
    return this.phoneOtp.resetPassword(dto.phone, dto.code, dto.newPassword);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sign in with email or Ethiopian phone (supports web cookies & mobile Bearer)' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request & { requestId?: string },
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    const ctx = this.extractContext(req);
    const session = await this.authService.login(dto, ctx);
    return this.formatSessionResponse(session, ctx.platform, res);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and issue new access token' })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request & { requestId?: string },
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    const ctx = this.extractContext(req);
    const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    const usingCookie = !dto.refreshToken && Boolean(cookieToken);

    if (usingCookie) {
      validateCsrfForCookieRequest(
        req,
        this.configService.get('ALLOWED_ORIGINS', { infer: true }),
      );
    }

    const rawRefreshToken = dto.refreshToken ?? cookieToken;
    if (!rawRefreshToken) {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Refresh token is required',
      });
    }

    try {
      const session = await this.authService.refresh(rawRefreshToken, ctx);
      return this.formatSessionResponse(session, ctx.platform, res);
    } catch (error) {
      this.clearAuthCookies(res);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(UserAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke current session and clear cookies' })
  async logout(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Req() req: Request & { requestId?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.logout(
      principal.userId,
      principal.sessionId,
      this.extractContext(req),
    );
    this.clearAuthCookies(res);
    return result;
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @UseGuards(UserAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke all active sessions for the current user' })
  async logoutAll(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Req() req: Request & { requestId?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.logoutAll(
      principal.userId,
      this.extractContext(req),
    );
    this.clearAuthCookies(res);
    return result;
  }

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm account email address via single-use token' })
  async verifyEmail(
    @Body() dto: VerifyEmailDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.verifyEmail(dto, this.extractContext(req));
  }

  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Resend email verification link (anti-enumeration uniform response)' })
  async resendVerification(@Body() dto: ResendVerificationDto) {
    return this.authService.resendVerification(dto);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Request password reset link (anti-enumeration uniform response)' })
  async forgotPassword(
    @Body() dto: ForgotPasswordDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.forgotPassword(dto, this.extractContext(req));
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Reset password using single-use token and revoke active sessions' })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.resetPassword(dto, this.extractContext(req));
  }

  private extractContext(req: Request & { requestId?: string }): RequestContextMeta {
    const headerPlatform = req.headers['x-client-platform'];
    const platform =
      headerPlatform === ClientPlatform.MOBILE ? ClientPlatform.MOBILE : ClientPlatform.WEB;
    return {
      rawIp: req.ip,
      userAgent: req.headers['user-agent'] ?? null,
      requestId: req.requestId ?? null,
      platform,
    };
  }

  private formatSessionResponse(
    session: AuthSessionTokens,
    platform: ClientPlatform,
    res: Response,
  ): LoginResponseDto {
    if (platform === ClientPlatform.MOBILE) {
      return {
        user: session.user,
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        expiresInSeconds: session.expiresInSeconds,
      };
    }

    const secure = this.configService.get('COOKIE_SECURE', { infer: true });
    const domain = this.configService.get('COOKIE_DOMAIN', { infer: true }) || undefined;

    res.cookie(ACCESS_COOKIE_NAME, session.accessToken, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/api/v1',
      domain,
      maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
    });

    res.cookie(REFRESH_COOKIE_NAME, session.refreshToken, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/api/v1/auth',
      domain,
      maxAge: REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    });

    return {
      user: session.user,
      expiresInSeconds: session.expiresInSeconds,
    };
  }

  private clearAuthCookies(res: Response): void {
    const secure = this.configService.get('COOKIE_SECURE', { infer: true });
    const domain = this.configService.get('COOKIE_DOMAIN', { infer: true }) || undefined;

    res.clearCookie(ACCESS_COOKIE_NAME, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/api/v1',
      domain,
    });
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/api/v1/auth',
      domain,
    });
  }
}
