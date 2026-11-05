import { IsString, IsOptional, IsIn } from 'class-validator';

/**
 * Attached by the mobile app right after registration (or inline in the
 * register payload) to record which social campaign acquired the user.
 */
export class AttachAttributionDto {
  @IsString()
  userId: string;

  @IsString()
  @IsIn(['x', 'meta', 'tiktok', 'google', 'other'])
  source: string;

  @IsOptional()
  @IsString()
  twclid?: string;

  @IsOptional()
  @IsString()
  utmSource?: string;

  @IsOptional()
  @IsString()
  utmMedium?: string;

  @IsOptional()
  @IsString()
  utmCampaign?: string;

  @IsOptional()
  @IsString()
  utmContent?: string;

  @IsOptional()
  @IsString()
  landingUrl?: string;

  @IsOptional()
  @IsString()
  installId?: string;

  @IsOptional()
  @IsString()
  adServicesToken?: string;

  @IsOptional()
  @IsIn(['ios', 'android', 'web'])
  platform?: string;
}
