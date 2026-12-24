import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
export class CreateJourneyDto {
  @IsString() @MinLength(1) @MaxLength(120) title!: string;
  @IsOptional() @IsString() @MaxLength(200) start?: string;
  @IsString() @MinLength(1) @MaxLength(200) destination!: string;
  @IsDateString() expectedArrivalAt!: string;
  @IsInt() @Min(5) @Max(120) checkinIntervalMinutes!: number;
  @IsArray() @ArrayUnique() @ArrayMaxSize(20) @IsUUID('4', { each: true }) contactIds!: string[];
  @IsBoolean() notifyOnMissed!: boolean;
}
