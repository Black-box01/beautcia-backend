import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { UpdateSettingDto } from './dto/update-setting.dto';
import { CreateContentItemDto } from './dto/create-content-item.dto';
import { UpdateContentItemDto } from './dto/update-content-item.dto';

@Injectable()
export class SiteContentService {
  private readonly logger = new Logger(SiteContentService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Returns all settings grouped by group + all content items grouped by section
   */
  async findAllGrouped(): Promise<{
    settings: Record<string, any[]>;
    items: Record<string, any[]>;
  }> {
    const settings = await this.databaseService.query(
      'SELECT * FROM "SiteSetting" ORDER BY "group", "order"',
    );
    const items = await this.databaseService.query(
      'SELECT * FROM "ContentItem" ORDER BY section, "order"',
    );

    // Group settings by group
    const settingsGrouped: Record<string, any[]> = {};
    for (const setting of settings) {
      const group = setting.group;
      if (!settingsGrouped[group]) {
        settingsGrouped[group] = [];
      }
      settingsGrouped[group].push(setting);
    }

    // Group items by section
    const itemsGrouped: Record<string, any[]> = {};
    for (const item of items) {
      const section = item.section;
      if (!itemsGrouped[section]) {
        itemsGrouped[section] = [];
      }
      itemsGrouped[section].push(item);
    }

    return { settings: settingsGrouped, items: itemsGrouped };
  }

  /**
   * Get settings for a specific group
   */
  async findSettingsByGroup(group: string): Promise<any[]> {
    return this.databaseService.query(
      'SELECT * FROM "SiteSetting" WHERE "group" = $1 ORDER BY "order"',
      [group],
    );
  }

  /**
   * Get content items for a specific section
   */
  async findItemsBySection(section: string): Promise<any[]> {
    return this.databaseService.query(
      'SELECT * FROM "ContentItem" WHERE section = $1 ORDER BY "order"',
      [section],
    );
  }

  /**
   * Bulk upsert settings (INSERT ... ON CONFLICT DO UPDATE)
   */
  async updateSettings(updates: UpdateSettingDto[]): Promise<any[]> {
    const results: any[] = [];

    for (const setting of updates) {
      const result = await this.databaseService.query(
        `INSERT INTO "SiteSetting" ("group", "key", "value", "label", "type")
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT ("group", "key")
         DO UPDATE SET "value" = $3, "label" = COALESCE($4, "SiteSetting"."label"), "type" = COALESCE($5, "SiteSetting"."type"), "updatedAt" = CURRENT_TIMESTAMP
         RETURNING *`,
        [
          setting.group,
          setting.key,
          setting.value || null,
          setting.label || null,
          setting.type || 'text',
        ],
      );
      results.push(result[0]);
    }

    return results;
  }

  /**
   * Create a content item
   */
  async createItem(dto: CreateContentItemDto): Promise<any> {
    const result = await this.databaseService.query(
      `INSERT INTO "ContentItem" (section, "order", data, "isActive")
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [
        dto.section,
        dto.order || 0,
        JSON.stringify(dto.data || {}),
        dto.isActive !== undefined ? dto.isActive : true,
      ],
    );
    return result[0];
  }

  /**
   * Update a content item
   */
  async updateItem(id: string, dto: UpdateContentItemDto): Promise<any> {
    await this.findOneItem(id);

    const updates: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (dto.section !== undefined) {
      updates.push(`section = $${paramIndex++}`);
      params.push(dto.section);
    }

    if (dto.order !== undefined) {
      updates.push(`"order" = $${paramIndex++}`);
      params.push(dto.order);
    }

    if (dto.data !== undefined) {
      updates.push(`data = $${paramIndex++}`);
      params.push(JSON.stringify(dto.data));
    }

    if (dto.isActive !== undefined) {
      updates.push(`"isActive" = $${paramIndex++}`);
      params.push(dto.isActive);
    }

    if (updates.length === 0) {
      return this.findOneItem(id);
    }

    params.push(id);
    const result = await this.databaseService.query(
      `UPDATE "ContentItem" SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
      params,
    );
    return result[0];
  }

  /**
   * Delete a content item
   */
  async deleteItem(id: string): Promise<{ deleted: boolean }> {
    await this.findOneItem(id);
    await this.databaseService.query(
      'DELETE FROM "ContentItem" WHERE id = $1',
      [id],
    );
    return { deleted: true };
  }

  /**
   * Find a single content item by ID
   */
  private async findOneItem(id: string): Promise<any> {
    const results = await this.databaseService.query(
      'SELECT * FROM "ContentItem" WHERE id = $1',
      [id],
    );
    if (results.length === 0) {
      throw new NotFoundException('Content item not found');
    }
    return results[0];
  }

  /**
   * Seed default content if tables are empty
   */
  async seedDefaultContent(): Promise<{ seeded: boolean; message: string }> {
    // Check if settings already exist
    const existingSettings = await this.databaseService.query(
      'SELECT COUNT(*) FROM "SiteSetting"',
    );
    const settingsCount = parseInt(existingSettings[0]?.count || '0', 10);

    if (settingsCount > 0) {
      return { seeded: false, message: 'Settings already exist. Skipping seed.' };
    }

    // Seed default site settings
    const defaultSettings = [
      // General
      { group: 'general', key: 'siteName', value: 'Beautcia', label: 'Site Name', type: 'text', order: 0 },
      { group: 'general', key: 'siteTagline', value: 'Easy way for quality beauty service', label: 'Site Tagline', type: 'text', order: 1 },
      { group: 'general', key: 'siteDescription', value: 'Discover the best beauty services and salons near you. Book appointments with ease and enjoy professional beauty treatments.', label: 'Site Description', type: 'textarea', order: 2 },
      { group: 'general', key: 'supportEmail', value: 'support@beautcia.com', label: 'Support Email', type: 'text', order: 3 },
      { group: 'general', key: 'supportPhone', value: '+2348055199229', label: 'Support Phone', type: 'text', order: 4 },
      { group: 'general', key: 'supportWhatsApp', value: '+2348055199229', label: 'Support WhatsApp', type: 'text', order: 5 },
      { group: 'general', key: 'businessHours', value: 'Mon-Fri: 9AM-5PM, Sat: 10AM-2PM', label: 'Business Hours', type: 'text', order: 6 },

      // Hero
      { group: 'hero', key: 'headline', value: 'Welcome to Beautcia', label: 'Hero Headline', type: 'text', order: 0 },
      { group: 'hero', key: 'subheadline', value: 'Find, Book, and Enjoy Premium Services', label: 'Hero Subheadline', type: 'text', order: 1 },
      { group: 'hero', key: 'ctaText', value: 'Get Started', label: 'CTA Button Text', type: 'text', order: 2 },
      { group: 'hero', key: 'ctaSubtext', value: 'Join thousands of satisfied customers', label: 'CTA Subtext', type: 'text', order: 3 },

      // Social
      { group: 'social', key: 'facebookUrl', value: 'https://www.facebook.com/share/1QLqVDix66/', label: 'Facebook URL', type: 'url', order: 0 },
      { group: 'social', key: 'instagramUrl', value: 'https://www.instagram.com/beautcia?igsh=bmQwOXI3eTZneWQ3', label: 'Instagram URL', type: 'url', order: 1 },
      { group: 'social', key: 'tiktokUrl', value: 'https://www.tiktok.com/@beautcia?_r=1&_t=ZS-93IPyDf3kKP', label: 'TikTok URL', type: 'url', order: 2 },
      { group: 'social', key: 'xUrl', value: 'https://x.com/Beautcia1315881', label: 'X (Twitter) URL', type: 'url', order: 3 },

      // Footer
      { group: 'footer', key: 'aboutText', value: 'Beautcia connects you with the best beauty professionals in Nigeria. Book appointments, discover salons, and enjoy premium beauty services.', label: 'Footer About Text', type: 'textarea', order: 0 },
      { group: 'footer', key: 'copyrightText', value: '© 2026 Beautcia. All rights reserved.', label: 'Copyright Text', type: 'text', order: 1 },

      // CTA
      { group: 'cta', key: 'headline', value: 'Ready to Look and Feel Your Best?', label: 'CTA Headline', type: 'text', order: 0 },
      { group: 'cta', key: 'description', value: 'Download the Beautcia app today and discover a world of beauty at your fingertips.', label: 'CTA Description', type: 'textarea', order: 1 },
    ];

    for (const s of defaultSettings) {
      await this.databaseService.query(
        `INSERT INTO "SiteSetting" ("group", "key", "value", "label", "type", "order")
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT ("group", "key") DO NOTHING`,
        [s.group, s.key, s.value, s.label, s.type, s.order],
      );
    }

    // Check if content items already exist
    const existingItems = await this.databaseService.query(
      'SELECT COUNT(*) FROM "ContentItem"',
    );
    const itemsCount = parseInt(existingItems[0]?.count || '0', 10);

    if (itemsCount > 0) {
      return { seeded: true, message: 'Settings seeded. Content items already exist.' };
    }

    // Seed default content items
    const defaultItems = [
      // Features
      { section: 'features', order: 0, data: { title: 'Easy Booking', description: 'Book appointments with your favorite beauty professionals in just a few taps.', icon: 'calendar' } },
      { section: 'features', order: 1, data: { title: 'Top Professionals', description: 'Connect with certified and reviewed beauty experts near you.', icon: 'star' } },
      { section: 'features', order: 2, data: { title: 'Secure Payments', description: 'Pay safely through the app with multiple payment options.', icon: 'shield' } },
      { section: 'features', order: 3, data: { title: 'Real Reviews', description: 'Read honest reviews from real customers to make informed choices.', icon: 'message' } },
      { section: 'features', order: 4, data: { title: 'Location Based', description: 'Find beauty services near you with location-aware search.', icon: 'map' } },
      { section: 'features', order: 5, data: { title: 'Instant Confirmation', description: 'Get instant booking confirmation and reminders so you never miss an appointment.', icon: 'bell' } },

      // How It Works
      { section: 'how_it_works', order: 0, data: { title: 'Search & Discover', description: 'Browse beauty services and professionals in your area.', stepNumber: 1 } },
      { section: 'how_it_works', order: 1, data: { title: 'Book Appointment', description: 'Choose your service, pick a time, and book instantly.', stepNumber: 2 } },
      { section: 'how_it_works', order: 2, data: { title: 'Enjoy & Review', description: 'Get your treatment, enjoy the experience, and leave a review.', stepNumber: 3 } },

      // Stats
      { section: 'stats', order: 0, data: { value: '3253+', label: 'Downloads', suffix: '+' } },
      { section: 'stats', order: 1, data: { value: '2534', label: 'Active Users', suffix: '+' } },
      { section: 'stats', order: 2, data: { value: '4.8', label: 'App Rating', suffix: '' } },

      // Showcase
      { section: 'showcase', order: 0, data: { imageUrl: '', label: 'Hair Styling' } },
      { section: 'showcase', order: 1, data: { imageUrl: '', label: 'Makeup Artistry' } },
      { section: 'showcase', order: 2, data: { imageUrl: '', label: 'Nail Design' } },
      { section: 'showcase', order: 3, data: { imageUrl: '', label: 'Skincare' } },
      { section: 'showcase', order: 4, data: { imageUrl: '', label: 'Massage Therapy' } },

      // Team
      { section: 'team', order: 0, data: { name: 'Beauty Team', role: 'Founder & CEO', bio: 'Passionate about connecting people with the best beauty professionals.', imageUrl: '' } },
    ];

    for (const item of defaultItems) {
      await this.databaseService.query(
        `INSERT INTO "ContentItem" (section, "order", data, "isActive")
         VALUES ($1, $2, $3, $4)`,
        [item.section, item.order, JSON.stringify(item.data), true],
      );
    }

    this.logger.log('Default CMS content seeded successfully');
    return { seeded: true, message: 'Default content seeded successfully.' };
  }
}
