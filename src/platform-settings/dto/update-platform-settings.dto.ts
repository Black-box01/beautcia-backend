import { IsNumber, Max, Min } from 'class-validator';

export class UpdatePlatformSettingsDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  companyProfitPercentage: number;
}
