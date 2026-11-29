import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { UpdatePlatformSettingsDto } from './dto/update-platform-settings.dto';
import { normalizeCompanyProfitPercentage } from './commission.util';

export interface PlatformSettings {
  companyProfitPercentage: number;
  updatedAt: Date;
}

@Injectable()
export class PlatformSettingsService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getSettings(): Promise<PlatformSettings> {
    const rows = await this.databaseService.query(
      `SELECT "companyProfitPercentage", "updatedAt"
       FROM "PlatformSetting" WHERE id = 'platform'`,
    );

    if (rows.length === 0) {
      throw new ServiceUnavailableException(
        'Platform settings are not initialized',
      );
    }

    return {
      companyProfitPercentage: normalizeCompanyProfitPercentage(
        rows[0].companyProfitPercentage,
      ),
      updatedAt: rows[0].updatedAt,
    };
  }

  async getCompanyProfitPercentage(): Promise<number> {
    const settings = await this.getSettings();
    return settings.companyProfitPercentage;
  }

  async updateSettings(
    dto: UpdatePlatformSettingsDto,
  ): Promise<PlatformSettings> {
    let companyProfitPercentage: number;
    try {
      companyProfitPercentage = normalizeCompanyProfitPercentage(
        dto.companyProfitPercentage,
      );
    } catch (error) {
      throw new BadRequestException(error.message);
    }

    const rows = await this.databaseService.query(
      `INSERT INTO "PlatformSetting" (id, "companyProfitPercentage", "updatedAt")
       VALUES ('platform', $1, NOW())
       ON CONFLICT (id) DO UPDATE
       SET "companyProfitPercentage" = EXCLUDED."companyProfitPercentage",
           "updatedAt" = NOW()
       RETURNING "companyProfitPercentage", "updatedAt"`,
      [companyProfitPercentage],
    );

    return {
      companyProfitPercentage: normalizeCompanyProfitPercentage(
        rows[0].companyProfitPercentage,
      ),
      updatedAt: rows[0].updatedAt,
    };
  }
}
