import { PartialType } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsBoolean, IsArray, IsEmail, IsEnum, IsOptional, IsString, IsUrl, Matches, MaxLength, MinLength } from 'class-validator';
import { Locale, SupportCategory } from '../../generated/prisma/client';
export class AdminLoginDto {
  @IsEmail() @MaxLength(180) email!: string;
  @IsString() @MinLength(1) @MaxLength(128) password!: string;
}
export class OrganizationDto {
  @IsString() @MinLength(1) @MaxLength(180) nameEn!: string;
  @IsOptional() @IsString() @MaxLength(180) nameAm?: string;
  @IsOptional() @IsString() @MaxLength(180) nameOm?: string;
  @IsEnum(SupportCategory) category!: SupportCategory;
  @IsString() @MinLength(1) @MaxLength(2000) descriptionEn!: string;
  @IsOptional() @IsString() @MaxLength(2000) descriptionAm?: string;
  @IsOptional() @IsString() @MaxLength(2000) descriptionOm?: string;
  @IsString() @MinLength(1) @MaxLength(100) city!: string;
  @IsString() @MinLength(1) @MaxLength(300) addressText!: string;
  @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(24, { each: true }) phoneNumbers!: string[];
  @IsOptional() @IsEmail() @MaxLength(180) email?: string;
  @IsOptional() @IsUrl({ require_protocol: true, protocols: ['https', 'http'] }) @MaxLength(255) website?: string;
  @IsArray() @ArrayMaxSize(3) @IsEnum(Locale, { each: true }) languagesSupported!: Locale[];
  @IsOptional() @IsString() @MaxLength(160) operatingHours?: string;
}
export class UpdateOrganizationDto extends PartialType(OrganizationDto) {}
export class VerificationDto { @IsString() @MinLength(10) @MaxLength(1000) notes!: string; }
export class CreateAdminDto {
  @IsEmail() @MaxLength(180) email!: string;
  @IsString() @MinLength(1) @MaxLength(140) fullName!: string;
  @IsString() @MinLength(12) @MaxLength(128) @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).+$/) password!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique() @IsString({ each: true }) roleCodes!: string[];
}
export class RolesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique() @IsString({ each: true }) roleCodes!: string[];
}
export class CreateRoleDto {
  @IsString() @Matches(/^[A-Z][A-Z0-9_]{2,59}$/) code!: string;
  @IsString() @MinLength(1) @MaxLength(255) description!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ArrayUnique() @IsString({ each: true }) permissionCodes!: string[];
}

export class AdminStatusDto { @IsBoolean() active!: boolean; }
