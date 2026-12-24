import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  ValidateNested,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { USER_CATEGORIES, type UserCategory } from '@safeher/shared';
import { Locale } from '../../../generated/prisma/client';

export class CategoryDetailsDto {
  @IsOptional() @IsString() @MaxLength(100) institution?: string;
  @IsOptional() @IsString() @MaxLength(100) fieldOfStudy?: string;
  @IsOptional() @IsString() @MaxLength(100) studyLevel?: string;
  @IsOptional() @IsString() @MaxLength(100) campusArea?: string;
  @IsOptional() @IsString() @MaxLength(100) organization?: string;
  @IsOptional() @IsString() @MaxLength(100) jobCategory?: string;
  @IsOptional() @IsString() @MaxLength(100) workplaceArea?: string;
  @IsOptional() @IsString() @MaxLength(100) businessName?: string;
  @IsOptional() @IsString() @MaxLength(100) businessCategory?: string;
}
export class UpdateProfileDto {
  @IsOptional() @IsIn(USER_CATEGORIES)
  userCategory?: UserCategory | null;

  @IsOptional() @ValidateNested() @Type(() => CategoryDetailsDto)
  categoryDetails?: CategoryDetailsDto | null;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  displayName?: string | null;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  subCity?: string | null;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  emergencyNote?: string | null;

  @ApiPropertyOptional({ enum: Locale })
  @IsOptional()
  @IsEnum(Locale)
  preferredLocale?: Locale;

  @ApiPropertyOptional({ example: '+251911223344' })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string | null;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
    message: 'New password must include uppercase, lowercase, and at least one number',
  })
  newPassword!: string;
}

export class DeleteAccountDto {
  @ApiProperty({ description: 'Current account password for destructive confirmation' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
