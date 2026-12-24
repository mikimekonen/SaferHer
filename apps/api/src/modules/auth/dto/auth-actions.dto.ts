import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'hanna.tesfaye.test@example.com' })
  @IsString()
  @MinLength(3)
  @MaxLength(180)
  identifier!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

export class RefreshTokenDto {
  @ApiPropertyOptional({ description: 'Required for mobile clients; web clients use HttpOnly cookie' })
  @IsOptional()
  @IsString()
  @MinLength(20)
  @MaxLength(256)
  refreshToken?: string;
}

export class VerifyEmailDto {
  @ApiProperty()
  @IsString()
  @MinLength(20)
  @MaxLength(256)
  token!: string;
}

export class ResendVerificationDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(180)
  email!: string;
}

export class ForgotPasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(180)
  email!: string;
}

export class ResetPasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(20)
  @MaxLength(256)
  token!: string;

  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  newPassword!: string;
}

export class PhoneDto {
  @IsString() @MinLength(8) @MaxLength(24) phone!: string;
}
export class VerifyPhoneDto extends PhoneDto {
  @IsString() @Matches(/^\d{8}$/) code!: string;
}

export class ResetPhoneDto extends VerifyPhoneDto {
  @IsString() @MinLength(10) @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/)
  newPassword!: string;
}
