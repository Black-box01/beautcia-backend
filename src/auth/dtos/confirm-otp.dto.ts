import { IsEmail, IsString } from 'class-validator';

export class ConfirmOtpDto {
  @IsEmail()
  email: string;

  @IsString()
  token: string;
}
