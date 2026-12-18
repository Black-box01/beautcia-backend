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
  firstFreeBookingsCount: number;
  updatedAt: Date;
}

@Injectable()
export class PlatformSettingsService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getSettings(): Promise<PlatformSettings> {
    const rows = await this.databaseService.query(
      `SELECT "companyProfitPercentage", "firstFreeBookingsCount", "updatedAt"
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
      firstFreeBookingsCount: rows[0].firstFreeBookingsCount ?? 3,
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
    let firstFreeBookingsCount: number | null = null;
    try {
      companyProfitPercentage = normalizeCompanyProfitPercentage(
        dto.companyProfitPercentage,
      );
      if (dto.firstFreeBookingsCount !== undefined) {
        firstFreeBookingsCount = dto.firstFreeBookingsCount;
      }
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Invalid platform settings',
      );
    }

    const rows = await this.databaseService.query(
      `INSERT INTO "PlatformSetting" (id, "companyProfitPercentage", "firstFreeBookingsCount", "updatedAt")
       VALUES ('platform', $1, COALESCE($2::integer, 3), NOW())
       ON CONFLICT (id) DO UPDATE
       SET "companyProfitPercentage" = EXCLUDED."companyProfitPercentage",
           "firstFreeBookingsCount" = COALESCE(
             $2::integer,
             "PlatformSetting"."firstFreeBookingsCount"
           ),
           "updatedAt" = NOW()
       RETURNING "companyProfitPercentage", "firstFreeBookingsCount", "updatedAt"`,
      [companyProfitPercentage, firstFreeBookingsCount],
    );

    return {
      companyProfitPercentage: normalizeCompanyProfitPercentage(
        rows[0].companyProfitPercentage,
      ),
      firstFreeBookingsCount: rows[0].firstFreeBookingsCount,
      updatedAt: rows[0].updatedAt,
    };
  }
}
