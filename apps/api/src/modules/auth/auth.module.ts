import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { DevelopmentPhoneOtpDelivery, PhoneOtpDelivery, PhoneOtpService } from './phone-otp.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, PhoneOtpService, { provide: PhoneOtpDelivery, useClass: DevelopmentPhoneOtpDelivery }],
  exports: [AuthService],
})
export class AuthModule {}
