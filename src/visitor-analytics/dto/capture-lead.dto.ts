import { IsString, IsOptional } from 'class-validator';

export class CaptureLeadDto {
  @IsString()
  siteId: string;

  @IsString()
  sessionId: string;

  @IsString()
  email: string;

  @IsOptional()
  @IsString()
  contact?: string;
}
