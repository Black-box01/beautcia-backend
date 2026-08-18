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
  async findAllGrouped(siteId = 'main_website'): Promise<{
    settings: Record<string, any[]>;
    contentItems: Record<string, any[]>;
  }> {
    const settings = await this.databaseService.query(
      'SELECT * FROM "SiteSetting" WHERE "siteId" = $1 ORDER BY "group", "order"',
      [siteId],
    );
    const items = await this.databaseService.query(
      'SELECT * FROM "ContentItem" WHERE "siteId" = $1 ORDER BY section, "order"',
      [siteId],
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

    return { settings: settingsGrouped, contentItems: itemsGrouped };
  }

  /**
   * Get settings for a specific group
   */
  async findSettingsByGroup(siteId: string, group: string): Promise<any[]> {
    return this.databaseService.query(
      'SELECT * FROM "SiteSetting" WHERE "siteId" = $1 AND "group" = $2 ORDER BY "order"',
      [siteId, group],
    );
  }

  /**
   * Get content items for a specific section
   */
  async findItemsBySection(siteId: string, section: string): Promise<any[]> {
    return this.databaseService.query(
      'SELECT * FROM "ContentItem" WHERE "siteId" = $1 AND section = $2 ORDER BY "order"',
      [siteId, section],
    );
  }

  /**
   * Bulk upsert settings (INSERT ... ON CONFLICT DO UPDATE)
   */
  async updateSettings(siteId: string, updates: UpdateSettingDto[]): Promise<any[]> {
    const results: any[] = [];

    for (const setting of updates) {
      const result = await this.databaseService.query(
        `INSERT INTO "SiteSetting" ("siteId", "group", "key", "value", "label", "type")
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT ("siteId", "group", "key")
         DO UPDATE SET "value" = $4, "label" = COALESCE($5, "SiteSetting"."label"), "type" = COALESCE($6, "SiteSetting"."type"), "updatedAt" = CURRENT_TIMESTAMP
         RETURNING *`,
        [
          siteId,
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
  async createItem(siteId: string, dto: CreateContentItemDto): Promise<any> {
    const result = await this.databaseService.query(
      `INSERT INTO "ContentItem" ("siteId", section, "order", data, "isActive")
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        siteId,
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
   * Seed default content for a specific site
   */
  async seedDefaultContent(siteId = 'main_website'): Promise<{ seeded: boolean; message: string }> {
    // Check if settings already exist for this site
    const existingSettings = await this.databaseService.query(
      'SELECT COUNT(*) FROM "SiteSetting" WHERE "siteId" = $1',
      [siteId],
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
        `INSERT INTO "SiteSetting" ("siteId", "group", "key", "value", "label", "type", "order")
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT ("siteId", "group", "key") DO NOTHING`,
        [siteId, s.group, s.key, s.value, s.label, s.type, s.order],
      );
    }

    // Check if content items already exist for this site
    const existingItems = await this.databaseService.query(
      'SELECT COUNT(*) FROM "ContentItem" WHERE "siteId" = $1',
      [siteId],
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

    // Seed site-specific content items
    if (siteId === 'vendor_landing') {
      await this.seedVendorLanding(siteId);
    } else if (siteId === 'customer_landing') {
      await this.seedCustomerLanding(siteId);
    } else {
      await this.seedMainWebsiteContent(siteId, defaultItems);
    }

    this.logger.log(`Default CMS content seeded successfully for site: ${siteId}`);
    return { seeded: true, message: `Default content seeded successfully for site: ${siteId}` };
  }

  // ─── Site-Specific Seeders ──────────────────────────────────────────────────

  private async seedMainWebsiteContent(siteId: string, defaultItems: any[]) {
    for (const item of defaultItems) {
      await this.databaseService.query(
        `INSERT INTO "ContentItem" ("siteId", section, "order", data, "isActive")
         VALUES ($1, $2, $3, $4, $5)`,
        [siteId, item.section, item.order, JSON.stringify(item.data), true],
      );
    }
  }

  private async seedVendorLanding(siteId: string) {
    // Vendor-focused content items
    const vendorItems = [
      // Features — vendor-focused
      { section: 'features', order: 0, data: { title: 'Get Paid Before You Show Up', description: 'No more chasing payments. Clients pay upfront so your time is always valued and protected.', icon: 'wallet' } },
      { section: 'features', order: 1, data: { title: 'Zero No-Shows', description: 'Pre-paid bookings mean clients are committed. Say goodbye to empty chairs and wasted products.', icon: 'shield' } },
      { section: 'features', order: 2, data: { title: 'New Customers Find You', description: 'Your profile appears to nearby customers searching for your services. Grow your client base effortlessly.', icon: 'search' } },
      { section: 'features', order: 3, data: { title: 'Manage Everything In-App', description: 'Calendar, bookings, payments, and messages — all in one place. Run your business from your phone.', icon: 'calendar' } },
      { section: 'features', order: 4, data: { title: 'Build Your Reputation', description: 'Collect verified reviews from real clients. Higher ratings mean more bookings and better earnings.', icon: 'star' } },
      { section: 'features', order: 5, data: { title: 'Flexible Scheduling', description: 'Set your own hours, block unavailable times, and manage appointments on your terms.', icon: 'clock' } },

      // How It Works — vendor perspective
      { section: 'how_it_works', order: 0, data: { step: 1, title: 'Create Your Professional Profile', description: 'Sign up, add your services, set your prices, and upload portfolio photos. It takes less than 5 minutes.' } },
      { section: 'how_it_works', order: 1, data: { step: 2, title: 'Get Discovered By Clients', description: 'Nearby customers find you through search. They browse your profile, reviews, and availability.' } },
      { section: 'how_it_works', order: 2, data: { step: 3, title: 'Receive Pre-Paid Bookings', description: 'Clients book and pay upfront. You get notified instantly. Show up, deliver your service, and get paid.' } },
    ];

    for (const item of vendorItems) {
      await this.databaseService.query(
        `INSERT INTO "ContentItem" ("siteId", section, "order", data, "isActive")
         VALUES ($1, $2, $3, $4, $5)`,
        [siteId, item.section, item.order, JSON.stringify(item.data), true],
      );
    }

    // Seed vendor testimonials
    const vendorTestimonials = [
      { name: 'Amara O.', role: 'Makeup Artist, Lagos', avatar: '', rating: 5, quote: 'Before Beautcia I was losing at least two bookings a week. Now my customers pay before I even pick up my kit. I have not had a no-show since I joined.' },
      { name: 'Chioma E.', role: 'Hair Stylist, Abuja', avatar: '', rating: 5, quote: 'The app changed my business. I get new clients every week now, and the money is always secure. No more arguments over payments.' },
      { name: 'Fatima B.', role: 'Nail Technician, Lagos', avatar: '', rating: 5, quote: 'I love how easy it is to manage my schedule. Everything is in one place — bookings, payments, messages. My income has increased by 40%.' },
      { name: 'Ngozi A.', role: 'Skincare Specialist, PH', avatar: '', rating: 5, quote: 'Beautcia helped me go from working in a salon to running my own mobile business. The platform handles everything so I can focus on my craft.' },
    ];

    for (let i = 0; i < vendorTestimonials.length; i++) {
      const t = vendorTestimonials[i];
      await this.databaseService.query(
        `INSERT INTO "Testimonial" ("siteId", name, role, avatar, rating, quote, "isActive", "order")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [siteId, t.name, t.role, t.avatar, t.rating, t.quote, true, i],
      );
    }

    // Seed vendor FAQs
    const vendorFAQs = [
      { question: 'How does Beautcia protect me from no-shows?', answer: 'All clients pay upfront when booking. The payment is held securely until the service is completed. This means you are guaranteed payment for every confirmed booking — no more wasted time or products.' },
      { question: 'How do I get new clients through Beautcia?', answer: 'Your professional profile appears to nearby customers who are searching for your services. They can see your portfolio, reviews, ratings, and availability. It is like having a marketing team working for you 24/7.' },
      { question: 'When do I receive my payment?', answer: 'Payments are released to your account immediately after the service is marked complete. Depending on your bank, funds appear within 24 hours. No waiting, no chasing.' },
      { question: 'Can I set my own prices and schedule?', answer: 'Absolutely. You have full control over your pricing, working hours, and availability. Block out time whenever you need it. Your calendar is entirely in your hands.' },
      { question: 'Is there a fee to join Beautcia?', answer: 'Signing up is completely free. Beautcia earns a small commission on each completed booking. There are no monthly fees, no hidden charges, and no upfront costs.' },
      { question: 'What if a client wants to cancel?', answer: 'Clients can cancel through the app according to your cancellation policy. If they cancel within the protected window, you still receive your payment. We keep things fair for everyone.' },
    ];

    for (let i = 0; i < vendorFAQs.length; i++) {
      const f = vendorFAQs[i];
      await this.databaseService.query(
        `INSERT INTO "FAQ" ("siteId", question, answer, "isActive", "order")
         VALUES ($1, $2, $3, $4, $5)`,
        [siteId, f.question, f.answer, true, i],
      );
    }
  }

  private async seedCustomerLanding(siteId: string) {
    // Customer-focused content items
    const customerItems = [
      // How It Works — customer perspective
      { section: 'how_it_works', order: 0, data: { step: 1, title: 'Download and Sign Up', description: 'Get the Beautcia app from Google Play or App Store. Create your account in seconds with your email or social login. It is free and takes less than a minute.' } },
      { section: 'how_it_works', order: 1, data: { step: 2, title: 'Discover and Book', description: 'Browse beauty professionals near you. Filter by service, rating, price, and availability. See real reviews and photos. Pick your perfect match and book instantly.' } },
      { section: 'how_it_works', order: 2, data: { step: 3, title: 'Pay Securely and Enjoy', description: 'Pay safely through the app. Your money is protected until your service is done. Show up, look amazing, and rate your experience. It is that simple.' } },
    ];

    for (const item of customerItems) {
      await this.databaseService.query(
        `INSERT INTO "ContentItem" ("siteId", section, "order", data, "isActive")
         VALUES ($1, $2, $3, $4, $5)`,
        [siteId, item.section, item.order, JSON.stringify(item.data), true],
      );
    }

    // Seed customer testimonials
    const customerTestimonials = [
      { name: 'Adaeze N.', role: 'Customer', avatar: '', rating: 5, quote: 'I booked a makeup artist for my wedding and she was absolutely amazing! The whole process was so easy — I found her on Beautcia, read her reviews, and booked in under 2 minutes.' },
      { name: 'Blessing O.', role: 'Customer', avatar: '', rating: 5, quote: 'Finally an app that makes finding good hairstylists so easy. I used to rely on word of mouth, now I can see photos, reviews, and prices before I book. Love it!' },
      { name: 'Jennifer K.', role: 'Customer', avatar: '', rating: 5, quote: 'The secure payment gives me so much peace of mind. I know my money is safe until the service is done. Had one issue and support resolved it within hours.' },
      { name: 'Kemi A.', role: 'Customer', avatar: '', rating: 5, quote: 'I have tried other beauty apps but Beautcia is by far the best. The professionals are verified, the prices are fair, and the booking experience is seamless.' },
    ];

    for (let i = 0; i < customerTestimonials.length; i++) {
      const t = customerTestimonials[i];
      await this.databaseService.query(
        `INSERT INTO "Testimonial" ("siteId", name, role, avatar, rating, quote, "isActive", "order")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [siteId, t.name, t.role, t.avatar, t.rating, t.quote, true, i],
      );
    }

    // Seed customer FAQs
    const customerFAQs = [
      { question: 'How do I book a beauty service on Beautcia?', answer: 'Simply download the Beautcia app, create an account, browse beauty professionals in your area, choose your service and preferred time, and book instantly. You can filter by service type, location, rating, and price to find your perfect match.' },
      { question: 'Is it safe to pay through the app?', answer: 'Absolutely! Beautcia uses secure payment processing. Your money is held safely until your service is completed. This protects both you and the professional. No cash needed, no awkward transactions.' },
      { question: 'What if I need to cancel or reschedule my appointment?', answer: 'You can easily cancel or reschedule through the app. We recommend giving at least 24 hours notice. Cancellation policies may vary by professional, but we always aim to be fair to both customers and professionals.' },
      { question: 'How do I know the professionals are verified?', answer: 'All beauty professionals on Beautcia go through a verification process. They must provide valid identification, proof of qualifications, and portfolio photos. We only accept verified professionals onto the platform.' },
      { question: 'Can I see reviews before booking?', answer: 'Yes! All reviews are from verified customers who have actually booked and received services. You can read detailed reviews, see ratings, and make informed decisions based on real experiences.' },
      { question: 'What services can I book on Beautcia?', answer: 'Beautcia offers a wide range of beauty services including hair styling, makeup artistry, nail services, skincare treatments, massages, waxing, threading, and more. We are constantly adding new services and professionals.' },
    ];

    for (let i = 0; i < customerFAQs.length; i++) {
      const f = customerFAQs[i];
      await this.databaseService.query(
        `INSERT INTO "FAQ" ("siteId", question, answer, "isActive", "order")
         VALUES ($1, $2, $3, $4, $5)`,
        [siteId, f.question, f.answer, true, i],
      );
    }
  }
}
