import {
  IsEmail,
  IsString,
  MinLength,
  IsEnum,
  IsOptional,
  IsObject,
} from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;

  @IsString()
  name: string;

  @IsEnum(['client', 'business'])
  role: string = 'client';

  @IsOptional()
  @IsString()
  referralCode?: string;

  @IsOptional()
  @IsString()
  pushToken?: string;

  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  city?: string;

  /**
   * Optional social-ad attribution captured client-side (X/twclid, UTM,
   * AdServices token). Stored into "SocialAttribution" after user creation.
   */
  @IsOptional()
  @IsObject()
  attribution?: {
    source?: string;
    twclid?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmContent?: string;
    landingUrl?: string;
    installId?: string;
    adServicesToken?: string;
    platform?: string;
  };
}
