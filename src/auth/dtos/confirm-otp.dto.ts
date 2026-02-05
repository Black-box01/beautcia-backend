import { IsEmail, IsString, Length } from 'class-validator';

export class ConfirmOtpDto {
  @IsEmail()
  email: string;

  @IsString()
  @Length(6, 6)
  token: string;
}
