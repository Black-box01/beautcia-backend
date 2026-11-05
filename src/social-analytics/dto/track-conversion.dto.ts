import { IsString, IsOptional, IsIn, IsNumber } from 'class-validator';

/**
 * Server-side conversion event relayed to the X Ads Conversions API.
 * The mobile app NEVER talks to X directly — it posts here and this
 * backend signs/relays using the stored business account token.
 */
export class TrackConversionDto {
  @IsString()
  @IsIn(['signup', 'purchase', 'booking', 'app_install', 'other'])
  eventType: string;

  @IsOptional()
  @IsString()
  twclid?: string;

  @IsOptional()
  @IsString()
  installId?: string;

  /** SHA-256 hash of the user email, computed client-side (never raw email). */
  @IsOptional()
  @IsString()
  hashedEmail?: string;

  @IsOptional()
  @IsString()
  adServicesToken?: string;

  @IsOptional()
  @IsNumber()
  value?: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  userId?: string;
}
