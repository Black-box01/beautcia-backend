import { IsEmail, IsString, IsOptional, IsObject } from 'class-validator';

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  password: string;

  @IsOptional()
  @IsString()
  pushToken?: string;

  @IsOptional()
  @IsObject()
  deviceInfo?: {
    osName?: string;
    osVersion?: string;
    modelName?: string;
    deviceType?: string;
  };
}
