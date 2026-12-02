import { IsNumber, Max, Min } from 'class-validator';

export class UpdatePlatformSettingsDto {
  @IsNumber({ maxDecimalPlaces: 0 })
  @Min(0)
  @Max(50)
  companyProfitPercentage: number;

  @IsNumber({ maxDecimalPlaces: 0 })
  @Min(0)
  @Max(100)
  firstFreeBookingsCount: number;
}
