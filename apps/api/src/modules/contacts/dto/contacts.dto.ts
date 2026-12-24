import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { NotificationChannel } from '../../../generated/prisma/client';

const SUPPORTED_CONTACT_CHANNELS = [
  NotificationChannel.SMS,
  NotificationChannel.EMAIL,
] as const;

export class CreateContactDto {
  @ApiProperty({ example: 'Selamawit Bekele' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @ApiProperty({ example: 'Sister' })
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  relationship!: string;

  @ApiPropertyOptional({ example: '+251911223344' })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;

  @ApiPropertyOptional({ example: 'selam.test@example.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(180)
  email?: string;

  @ApiProperty({ enum: SUPPORTED_CONTACT_CHANNELS, default: NotificationChannel.EMAIL })
  @IsIn(SUPPORTED_CONTACT_CHANNELS)
  preferredChannel!: NotificationChannel;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  canReceiveSos?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  canReceiveJourney?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 20, default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  priorityOrder?: number;
}

export class UpdateContactDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  relationship?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(180)
  email?: string | null;

  @ApiPropertyOptional({ enum: SUPPORTED_CONTACT_CHANNELS })
  @IsOptional()
  @IsIn(SUPPORTED_CONTACT_CHANNELS)
  preferredChannel?: NotificationChannel;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canReceiveSos?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canReceiveJourney?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 20 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  priorityOrder?: number;
}

export class VerifyContactPublicDto {
  @ApiProperty()
  @IsString()
  @MinLength(20)
  @MaxLength(256)
  token!: string;

  @ApiProperty({ enum: ['ACCEPT', 'OPT_OUT'] })
  @IsIn(['ACCEPT', 'OPT_OUT'])
  decision!: 'ACCEPT' | 'OPT_OUT';
}

export class SandboxSimulateContactDto {
  @ApiProperty({ enum: ['ACCEPT', 'OPT_OUT'] })
  @IsIn(['ACCEPT', 'OPT_OUT'])
  decision!: 'ACCEPT' | 'OPT_OUT';
}
