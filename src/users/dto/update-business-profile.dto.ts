import {
  IsOptional,
  IsString,
  IsEmail,
  MinLength,
  IsUrl,
} from 'class-validator';

export class UpdateBusinessProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  businessName?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEmail()
  businessEmail?: string;

  @IsOptional()
  @IsUrl()
  website?: string;

  @IsOptional()
  @IsString()
  openingHours?: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsUrl()
  profileImageUrl?: string;

  @IsOptional()
  @IsString()
  workHours?: string;

  @IsOptional()
  @IsString()
  serviceLocation?: string;

  @IsOptional()
  @IsString()
  idType?: string;

  @IsOptional()
  @IsUrl()
  idFrontUrl?: string;

  @IsOptional()
  @IsUrl()
  idBackUrl?: string;

  @IsOptional()
  @IsUrl()
  facialVerificationUrl?: string;

  // Bank details fields
  @IsOptional()
  @IsString()
  accountName?: string;

  @IsOptional()
  @IsString()
  accountNumber?: string;

  @IsOptional()
  @IsString()
  bankName?: string;

  // Gallery images field
  @IsOptional()
  galleryImages?: string[];
}
