import { IsString, IsEmail, IsOptional } from 'class-validator';

export class OAuthLoginDto {
  @IsString()
  provider: string;

  @IsString()
  accessToken: string;

  @IsString()
  @IsOptional()
  refreshToken?: string;
}
