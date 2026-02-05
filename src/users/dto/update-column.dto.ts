import {
  IsOptional,
  IsString,
  IsEmail,
  MinLength,
  IsBoolean,
  IsEnum,
} from 'class-validator';

export class UpdateColumnDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(6)
  password?: string;

  @IsOptional()
  @IsEnum(['client', 'business'])
  role?: string;

  @IsOptional()
  @IsBoolean()
  isEmailVerified?: boolean;
}
