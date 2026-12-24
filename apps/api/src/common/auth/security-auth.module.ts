import { Global, Module } from '@nestjs/common';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';
import { UserAuthGuard } from '../guards/user-auth.guard';

@Global()
@Module({
  providers: [PasswordService, TokenService, AuthRateLimitService, UserAuthGuard],
  exports: [PasswordService, TokenService, AuthRateLimitService, UserAuthGuard],
})
export class SecurityAuthModule {}
