import { IsString, IsOptional, IsObject } from 'class-validator';

export class TrackEventDto {
  @IsString()
  siteId: string;

  @IsString()
  sessionId: string;

  @IsString()
  eventType: string; // 'page_view', 'click', 'scroll', 'form_submit'

  @IsOptional()
  @IsString()
  pagePath?: string;

  @IsOptional()
  @IsString()
  pageTitle?: string;

  @IsOptional()
  @IsString()
  elementId?: string;

  @IsOptional()
  @IsString()
  elementText?: string;

  @IsOptional()
  @IsString()
  elementSelector?: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}
