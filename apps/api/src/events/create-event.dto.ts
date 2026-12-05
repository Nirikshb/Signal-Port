import { IsISO8601, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreateEventDto {
  @IsString()
  @Matches(/^[a-zA-Z0-9_.-]{1,120}$/)
  event!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  userId?: string;

  @IsOptional()
  @IsObject()
  properties?: Record<string, unknown>;

  @IsOptional()
  @IsISO8601()
  timestamp?: string;
}
