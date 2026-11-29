import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { UpdateSettingDto } from './dto/update-setting.dto';
import { CreateContentItemDto } from './dto/create-content-item.dto';
import { UpdateContentItemDto } from './dto/update-content-item.dto';

@Injectable()
export class SiteContentService implements OnModuleInit {
  private readonly logger = new Logger(SiteContentService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  async onModuleInit() {
    const sites = ['main_website', 'vendor_landing', 'customer_landing'];
    for (const siteId of sites) {
      // Ensure features header settings exist
      const featuresSettings = [
        {
          group: 'features',
          key: 'title',
          value: 'Everything You Need in One App',
          label: 'Features Title',
          type: 'text',
          order: 0,
        },
        {
          group: 'features',
          key: 'description',
          value:
            'Build your reputation with verified client reviews and grow your visibility in the beauty community.',
          label: 'Features Description',
          type: 'textarea',
          order: 1,
        },
      ];
      // Ensure why_beautcia header settings exist
      const whySettings = [
        {
          group: 'why_beautcia',
          key: 'title',
          value: 'Booking = Payment. No DMs Required.',
          label: 'Why Beautcia Title',
          type: 'text',
          order: 0,
        },
        {
          group: 'why_beautcia',
          key: 'description',
          value:
            "Get booked even while you're working or sleeping. Track all your appointments and payment history, and run your business better.",
          label: 'Why Beautcia Description',
          type: 'textarea',
          order: 1,
        },
      ];
      // Ensure showcase header settings exist
      const showcaseSettings = [
        {
          group: 'showcase',
          key: 'title',
          value: 'Beauty Professionals Who Trust Beautcia',
          label: 'Showcase Title',
          type: 'text',
          order: 0,
        },
        {
          group: 'showcase',
          key: 'description',
          value:
            'From content creators to independent artists, see how beauty professionals are growing their business and connecting with clients through Beautcia.',
          label: 'Showcase Description',
          type: 'textarea',
          order: 1,
        },
      ];
      // Ensure about header settings exist
      const aboutSettings = [
        {
          group: 'about',
          key: 'eyebrow',
          value: 'About Beautcia',
          label: 'About Eyebrow',
          type: 'text',
          order: 0,
        },
        {
          group: 'about',
          key: 'title',
          value: 'About Beautcia',
          label: 'About Title',
          type: 'text',
          order: 1,
        },
        {
          group: 'about',
          key: 'description',
          value:
            "Nigeria's Booking & Payment App for Beauty Professionals and Wellness Experts",
          label: 'About Subtitle',
          type: 'textarea',
          order: 2,
        },
        {
          group: 'about',
          key: 'intro_paragraph',
          value:
            'Beautcia is a booking and payment app built for Nigerian beauty and wellness professionals (MUA, tattoo artist, henna artist, barbers, salon owners, nail techs and lash and brow specialists etc) to help them stop losing income to no-shows and WhatsApp chaos, by letting clients book appointments and pay deposits upfront, automatically.',
          label: 'Intro Paragraph',
          type: 'textarea',
          order: 3,
        },
        {
          group: 'about',
          key: 'story_title',
          value: 'Our Story: Why We Built Beautcia',
          label: 'Story Title',
          type: 'text',
          order: 4,
        },
        {
          group: 'about',
          key: 'story_intro',
          value:
            "Beautcia didn't start as a business plan. It started with a phone.",
          label: 'Story Intro',
          type: 'textarea',
          order: 5,
        },
        {
          group: 'about',
          key: 'story_paragraph1',
          value:
            'Lucky\'s younger sibling is a makeup artist, one of thousands of talented beauty professionals across Nigeria running an entire business through WhatsApp. Watching her, he saw the same thing happen over and over: She will have a fully booked Saturday that fell apart because three clients didn\'t show up. Someone promised a deposit they never sent. Hours spent typing the same responses "Good afternoon, please what time are you free?" to five different chats, none of them reliable.',
          label: 'Story Paragraph 1',
          type: 'textarea',
          order: 6,
        },
        {
          group: 'about',
          key: 'story_paragraph2',
          value:
            "And not just the beauty professionals, he saw the stress of having to find professionals for family members who were visiting from outside the state, and even when they got there the price changed because it was just word of mouth promise and no real structure or evidence to secure the customer's deposit.",
          label: 'Story Paragraph 2',
          type: 'textarea',
          order: 7,
        },
        {
          group: 'about',
          key: 'story_paragraph3',
          value:
            "None of that is a personal failure. It's what happens when a market is forced to run a modern service business on a tool that was never built for booking, payments, or scheduling. WhatsApp, Tiktok and Instagram DM are brilliant for conversation. It was never designed to hold a business together.",
          label: 'Story Paragraph 3',
          type: 'textarea',
          order: 8,
        },
        {
          group: 'about',
          key: 'story_paragraph4',
          value:
            "That gap between the real talent of Nigerian beauty professionals and the informal tools they're stuck using is why Beautcia exists.",
          label: 'Story Paragraph 4',
          type: 'textarea',
          order: 9,
        },
        {
          group: 'about',
          key: 'story_highlight',
          value:
            "We're early. We're not the biggest platform in this space yet, and we won't pretend otherwise. What we are is close to the problem built by people with real relationships inside this industry, not outsiders guessing at what beauty professionals need.",
          label: 'Story Highlight',
          type: 'textarea',
          order: 10,
        },
        {
          group: 'about',
          key: 'who_title',
          value: 'Who Beautcia Is For',
          label: 'Who Title',
          type: 'text',
          order: 11,
        },
        {
          group: 'about',
          key: 'who_description',
          value:
            'Beautcia serves two groups, beauty and wellness professionals who need reliable booking and payment tools, and their clients who want a simple, trustworthy way to book and pay for appointments.',
          label: 'Who Description',
          type: 'textarea',
          order: 12,
        },
        {
          group: 'about',
          key: 'for_pro_title',
          value: 'For beauty professionals',
          label: 'For Professionals Title',
          type: 'text',
          order: 13,
        },
        {
          group: 'about',
          key: 'for_pro_description',
          value:
            "Whether you're a student-preneur doing makeup on the side, a freelance MUA building a name for yourself, or a salon owner managing a full team, Beautcia gives you a booking calendar, deposit collection, and automatic reminders, so your income doesn't depend on people keeping their word in a chat thread.",
          label: 'For Professionals Description',
          type: 'textarea',
          order: 14,
        },
        {
          group: 'about',
          key: 'for_clients_title',
          value: 'For clients',
          label: 'For Clients Title',
          type: 'text',
          order: 15,
        },
        {
          group: 'about',
          key: 'for_clients_description',
          value:
            "Booking a beauty appointment shouldn't mean waiting hours for a WhatsApp reply, or wondering if you've actually secured your slot. With Beautcia, you book, you pay your deposit, you get a reminder, Done. No back-and-forth required.",
          label: 'For Clients Description',
          type: 'textarea',
          order: 16,
        },
        {
          group: 'about',
          key: 'different_title',
          value: 'What Makes Beautcia Different?',
          label: 'Different Title',
          type: 'text',
          order: 17,
        },
        {
          group: 'about',
          key: 'different_paragraph1',
          value:
            'Beautcia is built specifically for the realities of the Nigerian beauty and wellness market, not adapted from a foreign scheduling tool.',
          label: 'Different Paragraph 1',
          type: 'textarea',
          order: 18,
        },
        {
          group: 'about',
          key: 'different_paragraph2',
          value:
            'Most booking software is built for salons in markets where card payments, fixed addresses, and predictable client behavior are the norm. That\'s not the reality most Nigerian beauty professionals work in. Deposits are cultural, not optional. Trust is earned client by client. And the "system" most professionals currently use, memory, screenshots, and WhatsApp Business is held together by sheer discipline.',
          label: 'Different Paragraph 2',
          type: 'textarea',
          order: 19,
        },
        {
          group: 'about',
          key: 'different_paragraph3',
          value:
            'We built Beautcia around that reality instead of ignoring it.',
          label: 'Different Paragraph 3',
          type: 'textarea',
          order: 20,
        },
        {
          group: 'about',
          key: 'based_title',
          value: 'Where Is Beautcia Based?',
          label: 'Based Title',
          type: 'text',
          order: 21,
        },
        {
          group: 'about',
          key: 'based_description',
          value:
            'Beautcia is a Nigerian company, built for the Nigerian beauty and wellness market. We are in Port Harcourt, Rivers State, Nigeria.',
          label: 'Based Description',
          type: 'textarea',
          order: 22,
        },
        {
          group: 'about',
          key: 'mission_title',
          value: 'Our Mission',
          label: 'Mission Title',
          type: 'text',
          order: 23,
        },
        {
          group: 'about',
          key: 'mission_description',
          value:
            'To give every Nigerian beauty and wellness professional from the student doing makeup between classes to the salon owner managing a full team the tools to run their business on their own terms, without losing income to unreliable systems.',
          label: 'Mission Description',
          type: 'textarea',
          order: 24,
        },
        {
          group: 'about',
          key: 'vision_title',
          value: 'Our Vision',
          label: 'Vision Title',
          type: 'text',
          order: 25,
        },
        {
          group: 'about',
          key: 'vision_description',
          value:
            'To become the leading booking and payment platform for beauty and wellness professionals across Africa, empowering them to build sustainable businesses.',
          label: 'Vision Description',
          type: 'textarea',
          order: 26,
        },
        {
          group: 'about',
          key: 'closing_text',
          value:
            "Beautcia, built by people who've watched this industry up close, for the professionals who deserve better than a WhatsApp chat as their business system.",
          label: 'Closing Text',
          type: 'textarea',
          order: 27,
        },
      ];

      // Customer landing specific settings
      const customerFeaturesSettings = [
        {
          group: 'features',
          key: 'title',
          value: 'Everything You Need For Your Beauty Appointments',
          label: 'Features Title',
          type: 'text',
          order: 0,
        },
        {
          group: 'features',
          key: 'description',
          value: "From discovery to booking to payment — we've got you covered",
          label: 'Features Description',
          type: 'textarea',
          order: 1,
        },
      ];
      const customerWhySettings = [
        {
          group: 'why_beautcia',
          key: 'title',
          value: 'Everything You Need in One App',
          label: 'Why Beautcia Title',
          type: 'text',
          order: 0,
        },
        {
          group: 'why_beautcia',
          key: 'description',
          value:
            'Build your reputation with verified client reviews and grow your visibility in the beauty community.',
          label: 'Why Beautcia Description',
          type: 'textarea',
          order: 1,
        },
      ];
      const customerHowItWorksSettings = [
        {
          group: 'how_it_works',
          key: 'kicker',
          value: 'How It Works',
          label: 'How It Works Kicker',
          type: 'text',
          order: 0,
        },
        {
          group: 'how_it_works',
          key: 'title',
          value: 'Book Your Beauty Service In 3 Easy Steps',
          label: 'How It Works Title',
          type: 'text',
          order: 1,
        },
        {
          group: 'how_it_works',
          key: 'subtitle',
          value: 'From download to appointment in minutes — it is that simple',
          label: 'How It Works Subtitle',
          type: 'textarea',
          order: 2,
        },
      ];
      const customerCtaSettings = [
        {
          group: 'cta',
          key: 'kicker',
          value: 'Ready To Look Your Best?',
          label: 'CTA Kicker',
          type: 'text',
          order: 0,
        },
        {
          group: 'cta',
          key: 'title',
          value:
            'Download Beautcia Today And Book Your Next Beauty Appointment',
          label: 'CTA Title',
          type: 'textarea',
          order: 1,
        },
        {
          group: 'cta',
          key: 'subtitle',
          value:
            'Join thousands of happy customers who trust Beautcia for their beauty needs. It is free, fast, and easy.',
          label: 'CTA Subtitle',
          type: 'textarea',
          order: 2,
        },
      ];
      const customerHeroSettings = [
        {
          group: 'hero',
          key: 'trust_text',
          value: 'Our customers are happy and stressfree!',
          label: 'Hero Trust Text',
          type: 'text',
          order: 3,
        },
      ];

      // Use site-specific settings: customer_landing and vendor_landing get their own values in Phase 2
      const finalFeaturesSettings =
        siteId === 'customer_landing'
          ? customerFeaturesSettings
          : siteId === 'vendor_landing'
            ? []
            : featuresSettings;
      const finalWhySettings =
        siteId === 'customer_landing'
          ? customerWhySettings
          : siteId !== 'main_website'
            ? []
            : whySettings;
      const finalShowcaseSettings =
        siteId !== 'main_website' ? [] : showcaseSettings; // Only main_website uses showcase
      const finalAboutSettings = siteId !== 'main_website' ? [] : aboutSettings; // Only main_website uses about
      const finalHowItWorksSettings =
        siteId === 'customer_landing' ? customerHowItWorksSettings : [];
      const finalCtaSettings =
        siteId === 'customer_landing' ? customerCtaSettings : [];
      const finalHeroSettings =
        siteId === 'customer_landing' ? customerHeroSettings : [];

      for (const s of [
        ...finalFeaturesSettings,
        ...finalWhySettings,
        ...finalShowcaseSettings,
        ...finalAboutSettings,
        ...finalHowItWorksSettings,
        ...finalCtaSettings,
        ...finalHeroSettings,
      ]) {
        await this.databaseService.query(
          `INSERT INTO "SiteSetting" ("siteId", "group", "key", "value", "label", "type", "order", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
           ON CONFLICT ("siteId", "group", "key") DO NOTHING`,
          [siteId, s.group, s.key, s.value, s.label, s.type, s.order],
        );
      }

      // Force-update why_beautcia settings for customer_landing (overwrite stale main_website values)
      if (siteId === 'customer_landing') {
        for (const s of customerWhySettings) {
          await this.databaseService.query(
            `INSERT INTO "SiteSetting" ("siteId", "group", "key", "value", "label", "type", "order", "createdAt", "updatedAt")
             VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
             ON CONFLICT ("siteId", "group", "key") DO UPDATE
             SET "value" = $4, "label" = $5, "type" = $6, "updatedAt" = NOW()`,
            [siteId, s.group, s.key, s.value, s.label, s.type, s.order],
          );
        }
      }

      // Ensure why_images content items exist
      const whyImages = [
        {
          section: 'why_images',
          order: 0,
          data: {
            imageUrl:
              'https://res.cloudinary.com/dawrwdnvn/image/upload/v1785246630/shared_mmxzey.jpg',
            alt: 'Beautcia',
            tag: 'Services I shared',
          },
        },
        {
          section: 'why_images',
          order: 1,
          data: {
            imageUrl:
              'https://images.unsplash.com/photo-1455849318743-b2233052fcff?auto=format&fit=crop&w=800&q=80',
            alt: 'Beauty professional using Beautcia',
            tag: '',
          },
        },
        {
          section: 'why_images',
          order: 2,
          data: {
            imageUrl:
              'https://images.unsplash.com/photo-1600948836101-f9ffda59d250?auto=format&fit=crop&w=800&q=80',
            alt: 'Stylist connecting with clients',
            tag: '',
          },
        },
      ];
      const existingWhyImages = await this.databaseService.query(
        'SELECT COUNT(*) FROM "ContentItem" WHERE "siteId" = $1 AND section = $2',
        [siteId, 'why_images'],
      );
      if (parseInt(existingWhyImages[0]?.count || '0', 10) === 0) {
        for (const img of whyImages) {
          await this.databaseService.query(
            `INSERT INTO "ContentItem" ("siteId", section, "order", data, "isActive", "createdAt", "updatedAt")
             VALUES ($1, $2, $3, $4, true, NOW(), NOW())`,
            [siteId, img.section, img.order, JSON.stringify(img.data)],
          );
        }
      }

      // Ensure customer_landing features items have icons (patch existing items)
      if (siteId === 'customer_landing') {
        const iconMap: Record<string, string> = {
          'Verified Reviews': 'badge-check',
          'Book Confidently': 'shield-check',
          'Smart Reminders': 'bell-ring',
          'Transparent Pricing': 'credit-card',
          '24/7 Availability': 'clock',
          'Save Favorites': 'bookmark',
          'Discover Top Professionals': 'search',
          'Book In Seconds': 'zap',
          'Secure Payments': 'lock',
        };
        for (const [title, icon] of Object.entries(iconMap)) {
          await this.databaseService.query(
            `UPDATE "ContentItem" SET data = jsonb_set(data, '{icon}', $1)
             WHERE "siteId" = $2 AND section = 'features' AND data->>'title' = $3 AND (data->>'icon' IS NULL OR data->>'icon' = '')`,
            [JSON.stringify(icon), siteId, title],
          );
        }
      }

      // Ensure customer_landing hero_features items exist
      if (siteId === 'customer_landing') {
        const existingHeroFeatures = await this.databaseService.query(
          'SELECT COUNT(*) FROM "ContentItem" WHERE "siteId" = $1 AND section = $2',
          [siteId, 'hero_features'],
        );
        if (parseInt(existingHeroFeatures[0]?.count || '0', 10) === 0) {
          const heroFeatures = [
            {
              section: 'hero_features',
              order: 0,
              data: { title: 'Book Instantly', icon: 'sparkles' },
            },
            {
              section: 'hero_features',
              order: 1,
              data: { title: 'Secure Payments', icon: 'credit-card' },
            },
            {
              section: 'hero_features',
              order: 2,
              data: { title: 'Top-Rated Pros', icon: 'star' },
            },
            {
              section: 'hero_features',
              order: 3,
              data: { title: 'Easy Scheduling', icon: 'calendar' },
            },
          ];
          for (const item of heroFeatures) {
            await this.databaseService.query(
              `INSERT INTO "ContentItem" ("siteId", section, "order", data, "isActive", "createdAt", "updatedAt")
               VALUES ($1, $2, $3, $4, true, NOW(), NOW())`,
              [siteId, item.section, item.order, JSON.stringify(item.data)],
            );
          }
        }
      }

      // Fix hero_features icons for customer_landing (patch existing items with wrong icons)
      if (siteId === 'customer_landing') {
        const heroIconMap: Record<string, string> = {
          'Book Instantly': 'sparkles',
          'Secure Payments': 'credit-card',
          'Top-Rated Pros': 'star',
          'Easy Scheduling': 'calendar',
        };
        for (const [title, icon] of Object.entries(heroIconMap)) {
          await this.databaseService.query(
            `UPDATE "ContentItem" SET data = jsonb_set(data, '{icon}', $1)
             WHERE "siteId" = $2 AND section = 'hero_features' AND data->>'title' = $3 AND data->>'icon' != $4`,
            [JSON.stringify(icon), siteId, title, icon],
          );
        }
        // Remove description from hero_features items (they only have title + icon)
        await this.databaseService.query(
          `UPDATE "ContentItem" SET data = data - 'description'
           WHERE "siteId" = $1 AND section = 'hero_features' AND data ? 'description'`,
          [siteId],
        );
      }

      // Ensure features_banner content items exist
      const existingBanner = await this.databaseService.query(
        'SELECT COUNT(*) FROM "ContentItem" WHERE "siteId" = $1 AND section = $2',
        [siteId, 'features_banner'],
      );
      if (parseInt(existingBanner[0]?.count || '0', 10) === 0) {
        const bannerImages = [
          {
            section: 'features_banner',
            order: 0,
            data: {
              imageUrl:
                'https://images.unsplash.com/photo-1600948836101-f9ffda59d250?auto=format&fit=crop&w=800&q=80',
              alt: 'Beauty professional managing bookings',
            },
          },
          {
            section: 'features_banner',
            order: 1,
            data: {
              imageUrl: '/beautcia2.jpeg',
              alt: 'Beautcia content creator',
            },
          },
          {
            section: 'features_banner',
            order: 2,
            data: {
              imageUrl:
                'https://images.unsplash.com/photo-1516975080664-ed2fc6a32937?auto=format&fit=crop&w=800&q=80',
              alt: 'Salon interior with modern equipment',
            },
          },
        ];
        for (const img of bannerImages) {
          await this.databaseService.query(
            `INSERT INTO "ContentItem" ("siteId", section, "order", data, "isActive", "createdAt", "updatedAt")
             VALUES ($1, $2, $3, $4, true, NOW(), NOW())`,
            [siteId, img.section, img.order, JSON.stringify(img.data)],
          );
        }
      }

      // Seed default blog posts if none exist
      const existingBlogPosts = await this.databaseService.query(
        'SELECT COUNT(*) FROM "BlogPost" WHERE "siteId" = $1',
        [siteId],
      );
      if (parseInt(existingBlogPosts[0]?.count || '0', 10) === 0) {
        const defaultBlogPosts = [
          {
            slug: 'how-online-booking-transforms-beauty-business',
            title: 'How Online Booking Transforms Beauty Business',
            summary:
              'Discover how moving from WhatsApp to online booking can increase your revenue by 40% and reduce no-shows.',
            content:
              'The beauty industry in Nigeria has long relied on informal booking methods. WhatsApp messages, phone calls, and DMs have been the standard way clients book appointments. But this approach has serious limitations that cost professionals time and money.\n\nOnline booking changes everything. When clients can see your availability and book instantly, you eliminate hours of back-and-forth messaging. They can book at 2 AM while you sleep, ensuring you never miss a potential client.\n\nThe results speak for themselves. Professionals who switch to online booking typically see a 40% increase in bookings within the first three months. Why? Because you remove friction from the booking process.',
            image:
              'https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=800&q=80',
            author: 'Beautcia Team',
            status: 'published',
            publishedAt: new Date('2025-01-15'),
          },
          {
            slug: 'reducing-no-shows-with-deposit-system',
            title: 'Reducing No-Shows with Deposit System',
            summary:
              'Learn how requiring deposits can cut no-shows by 80% and protect your income.',
            content: `No-shows are the silent killer of beauty businesses. When a client doesn't show up, you lose not just the income from that appointment, but also the time you could have spent serving another paying client.

The deposit system solves this problem elegantly. When clients pay a deposit upfront, they have skin in the game. They're financially committed to showing up. Research shows that requiring deposits can reduce no-shows by up to 80%.

But how do you collect deposits without making the process awkward or complicated?`,
            image:
              'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=80',
            author: 'Beautcia Team',
            status: 'published',
            publishedAt: new Date('2025-01-10'),
          },
          {
            slug: 'building-personal-brand-beauty-professional',
            title: 'Building Your Personal Brand as a Beauty Professional',
            summary:
              "Your personal brand is your most valuable asset. Here's how to build one that attracts high-paying clients.",
            content: `In the beauty industry, your personal brand is everything. It's what separates you from the hundreds of other professionals offering similar services. A strong brand attracts clients who value your work and are willing to pay premium prices.

But building a brand isn't just about having a nice logo or posting regularly on Instagram. It's about creating a consistent experience that reflects your values, style, and expertise.

Start by defining what makes you unique. What's your specialty? What's your approach to client service? What do you want to be known for?`,
            image:
              'https://images.unsplash.com/photo-1487412720507-e7ab37603c6f?auto=format&fit=crop&w=800&q=80',
            author: 'Beautcia Team',
            status: 'published',
            publishedAt: new Date('2025-01-05'),
          },
        ];
        for (const post of defaultBlogPosts) {
          await this.databaseService.query(
            `INSERT INTO "BlogPost" ("siteId", slug, title, summary, content, image, author, status, "publishedAt", "updatedAt")
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
             ON CONFLICT (slug) DO NOTHING`,
            [
              siteId,
              post.slug,
              post.title,
              post.summary,
              post.content,
              post.image,
              post.author,
              post.status,
              post.publishedAt,
            ],
          );
        }
      }

      // Seed default FAQs if none exist
      const existingFAQs = await this.databaseService.query(
        'SELECT COUNT(*) FROM "FAQ" WHERE "siteId" = $1',
        [siteId],
      );
      if (parseInt(existingFAQs[0]?.count || '0', 10) === 0) {
        const defaultFAQs = [
          {
            question: 'What is Beautcia?',
            answer:
              'Beautcia is a booking and payment platform designed specifically for Nigerian beauty and wellness professionals. It helps you manage appointments, collect deposits, and grow your business without the chaos of WhatsApp booking.',
            order: 0,
          },
          {
            question: 'How does Beautcia help reduce no-shows?',
            answer:
              'Beautcia requires clients to pay a deposit when booking. This financial commitment significantly reduces no-shows because clients have skin in the game. You can also set your own deposit policies and cancellation rules.',
            order: 1,
          },
          {
            question: "Can I use Beautcia if I'm a freelance MUA?",
            answer:
              "Absolutely! Beautcia is perfect for freelance makeup artists, whether you're just starting out or have an established client base. You can manage your calendar, collect deposits, and build your brand all in one place.",
            order: 2,
          },
          {
            question: 'How do I get paid through Beautcia?',
            answer:
              "Clients pay their deposit through Beautcia when they book. The remaining balance can be collected in person on the day of service via cash or bank transfer. We're working on full payment integration for the future.",
            order: 3,
          },
          {
            question: 'Is Beautcia free to use?',
            answer:
              'Beautcia offers a free tier with essential features. Premium plans are available for professionals who need advanced features like team management, analytics, and priority support.',
            order: 4,
          },
          {
            question: 'How is Beautcia different from other booking apps?',
            answer:
              'Unlike generic booking apps, Beautcia is built specifically for the Nigerian beauty market. We understand the unique challenges you face: deposit collection, no-shows, WhatsApp chaos, and the need for mobile-first solutions.',
            order: 5,
          },
          {
            question: 'Can my clients book appointments at any time?',
            answer:
              'Yes! Your clients can book appointments 24/7 through Beautcia. They can see your real-time availability and book instantly without waiting for you to respond to messages.',
            order: 6,
          },
          {
            question: 'What if I need help using Beautcia?',
            answer:
              "Our support team is always ready to help. You can reach us through the app's help center, email, or our social media channels. We also provide tutorials and guides to help you get the most out of Beautcia.",
            order: 7,
          },
        ];
        for (const faq of defaultFAQs) {
          await this.databaseService.query(
            `INSERT INTO "FAQ" ("siteId", question, answer, "order", "isActive", "updatedAt")
             VALUES ($1, $2, $3, $4, true, NOW())`,
            [siteId, faq.question, faq.answer, faq.order],
          );
        }
      }

      // Seed default testimonials if none exist
      const existingTestimonials = await this.databaseService.query(
        'SELECT COUNT(*) FROM "Testimonial" WHERE "siteId" = $1',
        [siteId],
      );
      if (parseInt(existingTestimonials[0]?.count || '0', 10) === 0) {
        const defaultTestimonials = [
          {
            name: 'Adaeze O.',
            role: 'Freelance MUA',
            avatar: 'A',
            rating: 5,
            quote:
              'Beautcia changed my business completely. I used to spend hours replying to WhatsApp messages and dealing with no-shows. Now clients book and pay deposits automatically. My income increased by 50% in just two months!',
            order: 0,
          },
          {
            name: 'Chioma N.',
            role: 'Nail Technician',
            avatar: 'C',
            rating: 5,
            quote:
              "The deposit system is a game-changer. Clients who pay deposits actually show up. I've reduced my no-show rate from 30% to almost zero. This app understands what Nigerian beauty professionals need.",
            order: 1,
          },
          {
            name: 'Fatima B.',
            role: 'Salon Owner',
            avatar: 'F',
            rating: 5,
            quote:
              "Managing my team's appointments was a nightmare before Beautcia. Now everything is in one place. Clients can book online, pay deposits, and get reminders. My salon runs so much smoother now.",
            order: 2,
          },
          {
            name: 'Blessing E.',
            role: 'Lash Artist',
            avatar: 'B',
            rating: 5,
            quote:
              "I love how professional Beautcia makes me look. Clients appreciate the easy booking process and the fact that they can secure their appointments with a deposit. It's built for us!",
            order: 3,
          },
          {
            name: 'Tolu A.',
            role: 'Barber',
            avatar: 'T',
            rating: 5,
            quote:
              "As a barber, I was skeptical about booking apps. But Beautcia proved me wrong. It's simple, fast, and my clients love it. No more double bookings or missed appointments.",
            order: 4,
          },
          {
            name: 'Amara K.',
            role: 'Hair Stylist',
            avatar: 'A',
            rating: 5,
            quote:
              'Beautcia helped me transition from a side hustle to a full-time business. The automated reminders and deposit system give me peace of mind. I can focus on my craft instead of chasing clients.',
            order: 5,
          },
        ];
        for (const testimonial of defaultTestimonials) {
          await this.databaseService.query(
            `INSERT INTO "Testimonial" ("siteId", name, role, avatar, rating, quote, "isActive", "order", "updatedAt")
             VALUES ($1, $2, $3, $4, $5, $6, true, $7, NOW())`,
            [
              siteId,
              testimonial.name,
              testimonial.role,
              testimonial.avatar,
              testimonial.rating,
              testimonial.quote,
              testimonial.order,
            ],
          );
        }
      }

      // Seed section header settings for each site (so admin can edit them)
      const sectionHeaderSettings: {
        group: string;
        key: string;
        value: string;
        label: string;
        type: string;
        order: number;
      }[] = [];

      // Social links settings (shared defaults)
      const socialSettings = [
        {
          group: 'social',
          key: 'facebookUrl',
          value: 'https://www.facebook.com/share/14Xa78npsGr/?mibextid=wwXIfr',
          label: 'Facebook URL',
          type: 'url',
          order: 0,
        },
        {
          group: 'social',
          key: 'instagramUrl',
          value: 'https://www.instagram.com/beautcia?igsh=bmQwOXI3eTZneWQ3',
          label: 'Instagram URL',
          type: 'url',
          order: 1,
        },
        {
          group: 'social',
          key: 'xUrl',
          value: 'https://x.com/Beautcia1315881',
          label: 'X (Twitter) URL',
          type: 'url',
          order: 2,
        },
        {
          group: 'social',
          key: 'tiktokUrl',
          value: 'https://www.tiktok.com/@beautcia?_r=1&_t=ZS-95amweAsToG',
          label: 'TikTok URL',
          type: 'url',
          order: 3,
        },
      ];

      if (siteId === 'vendor_landing') {
        sectionHeaderSettings.push(
          {
            group: 'hero',
            key: 'eyebrow',
            value: 'Get Paid Before Your Clients Even Show Up',
            label: 'Hero Eyebrow',
            type: 'text',
            order: 0,
          },
          {
            group: 'hero',
            key: 'headline',
            value: 'Stop Losing Money to No-Shows & Cancellations',
            label: 'Hero Headline',
            type: 'text',
            order: 1,
          },
          {
            group: 'hero',
            key: 'lead',
            value:
              'Beautcia holds payment before every appointment so your money is always protected. Get booked, get paid, and let new customers find you— all in ONE app.',
            label: 'Hero Lead',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'hero',
            key: 'trust_text',
            value:
              'Beautcia changed my business completely. I used to spend hours replying to WhatsApp messages and dealing with no-shows. Now clients book and pay deposits automatically. My income increased by 50% in just two months!',
            label: 'Hero Trust Text',
            type: 'textarea',
            order: 3,
          },
          {
            group: 'hero',
            key: 'trust_stars',
            value: '5',
            label: 'Hero Trust Star Rating',
            type: 'text',
            order: 4,
          },
          {
            group: 'hero',
            key: 'trust_name',
            value: 'Adaeze O.',
            label: 'Hero Trust Writer Name',
            type: 'text',
            order: 5,
          },
          {
            group: 'hero',
            key: 'trust_image',
            value: '',
            label: 'Hero Trust Profile Image URL',
            type: 'text',
            order: 6,
          },
          {
            group: 'features',
            key: 'title',
            value: 'Everything You Need to Get Paid & Grow',
            label: 'Features Title',
            type: 'text',
            order: 0,
          },
          {
            group: 'features',
            key: 'description',
            value:
              'Powerful features designed specifically for beauty professionals and business owners',
            label: 'Features Description',
            type: 'textarea',
            order: 1,
          },
          {
            group: 'how_it_works',
            key: 'kicker',
            value: 'How It Works',
            label: 'How It Works Kicker',
            type: 'text',
            order: 0,
          },
          {
            group: 'how_it_works',
            key: 'title',
            value: 'Here is How Beautcia Works',
            label: 'How It Works Title',
            type: 'text',
            order: 1,
          },
          {
            group: 'how_it_works',
            key: 'subtitle',
            value:
              'Get paid before your clients even show up in 3 simple steps',
            label: 'How It Works Subtitle',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'testimonials',
            key: 'kicker',
            value: 'Testimonials',
            label: 'Testimonials Kicker',
            type: 'text',
            order: 0,
          },
          {
            group: 'testimonials',
            key: 'title',
            value: 'What Beauty Business Owners Are Saying',
            label: 'Testimonials Title',
            type: 'text',
            order: 1,
          },
          {
            group: 'testimonials',
            key: 'subtitle',
            value:
              'Real stories from real beauty professionals who get paid with Beautcia',
            label: 'Testimonials Subtitle',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'faq',
            key: 'kicker',
            value: 'FAQ',
            label: 'FAQ Kicker',
            type: 'text',
            order: 0,
          },
          {
            group: 'faq',
            key: 'title',
            value: 'Common Questions from Beauty Professionals',
            label: 'FAQ Title',
            type: 'text',
            order: 1,
          },
          {
            group: 'faq',
            key: 'subtitle',
            value:
              'Everything you need to know about getting paid with Beautcia',
            label: 'FAQ Subtitle',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'cta',
            key: 'kicker',
            value: 'Start Getting Paid Today',
            label: 'CTA Kicker',
            type: 'text',
            order: 0,
          },
          {
            group: 'cta',
            key: 'title',
            value:
              'Whether you are a makeup artist, hair stylist, nail tech, lash tech, brow artist, esthetician, massage therapist, spa worker, wellness professional, mobile beautician, salon owner, student entrepreneur, or you do beauty on the side after your 9 to 5…',
            label: 'CTA Title',
            type: 'textarea',
            order: 1,
          },
          {
            group: 'cta',
            key: 'subtitle',
            value:
              'Beautcia holds payment before every appointment. No more losing money to no-shows. Get booked, get paid, and grow your business—all in ONE app. We only charge a platform fee when you get paid. No monthly subscription. No hidden charges.',
            label: 'CTA Subtitle',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'footer',
            key: 'aboutText',
            value:
              'Get paid before your clients even show up. Beautcia holds payment before every appointment so your money is always protected. The digital infrastructure for beauty professionals.',
            label: 'Footer About Text',
            type: 'textarea',
            order: 0,
          },
          {
            group: 'footer',
            key: 'copyrightText',
            value: 'Beautcia',
            label: 'Copyright Text',
            type: 'text',
            order: 1,
          },
        );
      } else if (siteId === 'customer_landing') {
        sectionHeaderSettings.push(
          {
            group: 'hero',
            key: 'eyebrow',
            value: 'Your Beauty, Simplified',
            label: 'Hero Eyebrow',
            type: 'text',
            order: 0,
          },
          {
            group: 'hero',
            key: 'headline',
            value: 'Book Beauty Professionals In Seconds',
            label: 'Hero Headline',
            type: 'text',
            order: 1,
          },
          {
            group: 'hero',
            key: 'lead',
            value:
              "You don't have to guess if your stylist will be free, book them and show up confidently",
            label: 'Hero Lead',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'features',
            key: 'title',
            value: 'Everything You Need For Your Beauty Appointments',
            label: 'Features Title',
            type: 'text',
            order: 0,
          },
          {
            group: 'features',
            key: 'description',
            value:
              "From discovery to booking to payment — we've got you covered",
            label: 'Features Description',
            type: 'textarea',
            order: 1,
          },
          {
            group: 'how_it_works',
            key: 'kicker',
            value: 'How It Works',
            label: 'How It Works Kicker',
            type: 'text',
            order: 0,
          },
          {
            group: 'how_it_works',
            key: 'title',
            value: 'Book Your Beauty Service In 3 Easy Steps',
            label: 'How It Works Title',
            type: 'text',
            order: 1,
          },
          {
            group: 'how_it_works',
            key: 'subtitle',
            value:
              'From download to appointment in minutes — it is that simple',
            label: 'How It Works Subtitle',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'testimonials',
            key: 'kicker',
            value: 'Testimonials',
            label: 'Testimonials Kicker',
            type: 'text',
            order: 0,
          },
          {
            group: 'testimonials',
            key: 'title',
            value: 'Loved by happy customers',
            label: 'Testimonials Title',
            type: 'text',
            order: 1,
          },
          {
            group: 'testimonials',
            key: 'subtitle',
            value:
              'See what our customers are saying about their Beautcia experience',
            label: 'Testimonials Subtitle',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'faq',
            key: 'kicker',
            value: 'FAQ',
            label: 'FAQ Kicker',
            type: 'text',
            order: 0,
          },
          {
            group: 'faq',
            key: 'title',
            value: 'Common Questions From Customers',
            label: 'FAQ Title',
            type: 'text',
            order: 1,
          },
          {
            group: 'faq',
            key: 'subtitle',
            value: 'Everything you need to know about booking with Beautcia',
            label: 'FAQ Subtitle',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'cta',
            key: 'kicker',
            value: 'Ready To Look Your Best?',
            label: 'CTA Kicker',
            type: 'text',
            order: 0,
          },
          {
            group: 'cta',
            key: 'title',
            value:
              'Download Beautcia Today And Book Your Next Beauty Appointment',
            label: 'CTA Title',
            type: 'textarea',
            order: 1,
          },
          {
            group: 'cta',
            key: 'subtitle',
            value:
              'Join thousands of happy customers who trust Beautcia for their beauty needs. It is free, fast, and easy.',
            label: 'CTA Subtitle',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'footer',
            key: 'aboutText',
            value:
              'Your trusted platform for booking beauty services. Connect with verified professionals, book instantly, and look your best.',
            label: 'Footer About Text',
            type: 'textarea',
            order: 0,
          },
          {
            group: 'footer',
            key: 'copyrightText',
            value: 'Beautcia',
            label: 'Copyright Text',
            type: 'text',
            order: 1,
          },
        );
      } else {
        // main_website
        sectionHeaderSettings.push(
          {
            group: 'how_it_works',
            key: 'kicker',
            value: 'How It Works',
            label: 'How It Works Kicker',
            type: 'text',
            order: 0,
          },
          {
            group: 'how_it_works',
            key: 'title',
            value: 'How Beautcia Works',
            label: 'How It Works Title',
            type: 'text',
            order: 1,
          },
          {
            group: 'how_it_works',
            key: 'subtitle',
            value: 'From booking to payment — seamless experience',
            label: 'How It Works Subtitle',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'testimonials',
            key: 'kicker',
            value: 'Testimonials',
            label: 'Testimonials Kicker',
            type: 'text',
            order: 0,
          },
          {
            group: 'testimonials',
            key: 'title',
            value: 'What Our Users Are Saying',
            label: 'Testimonials Title',
            type: 'text',
            order: 1,
          },
          {
            group: 'testimonials',
            key: 'subtitle',
            value: 'Real stories from real beauty professionals and customers',
            label: 'Testimonials Subtitle',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'faq',
            key: 'kicker',
            value: 'FAQ',
            label: 'FAQ Kicker',
            type: 'text',
            order: 0,
          },
          {
            group: 'faq',
            key: 'title',
            value: 'Frequently Asked Questions',
            label: 'FAQ Title',
            type: 'text',
            order: 1,
          },
          {
            group: 'faq',
            key: 'subtitle',
            value: 'Everything you need to know about Beautcia',
            label: 'FAQ Subtitle',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'cta',
            key: 'kicker',
            value: 'Join Us',
            label: 'CTA Kicker',
            type: 'text',
            order: 0,
          },
          {
            group: 'cta',
            key: 'title',
            value: 'Join the Beautcia Movement',
            label: 'CTA Title',
            type: 'text',
            order: 1,
          },
          {
            group: 'cta',
            key: 'subtitle',
            value:
              'Thousands of beauty professionals are growing their business with Beautcia. Are you ready to level up?',
            label: 'CTA Subtitle',
            type: 'textarea',
            order: 2,
          },
          {
            group: 'footer',
            key: 'aboutText',
            value:
              'Your beauty business, simplified. Connect with clients, manage appointments, and grow your business — all from the palm of your hand.',
            label: 'Footer About Text',
            type: 'textarea',
            order: 0,
          },
          {
            group: 'footer',
            key: 'copyrightText',
            value: 'Beautcia',
            label: 'Copyright Text',
            type: 'text',
            order: 1,
          },
        );
      }

      // Developer credit settings (shared across all sites)
      const devCreditSettings = [
        {
          group: 'footer',
          key: 'devCreditName',
          value: 'Black-Box Tech',
          label: 'Developer Credit Name',
          type: 'text',
          order: 10,
        },
        {
          group: 'footer',
          key: 'devCreditUrl',
          value: 'https://blackboxtech.online',
          label: 'Developer Credit Website',
          type: 'url',
          order: 11,
        },
        {
          group: 'footer',
          key: 'devCreditEmail',
          value: 'info@blackboxtech.online',
          label: 'Developer Credit Email',
          type: 'email',
          order: 12,
        },
        {
          group: 'footer',
          key: 'devCreditPhone1',
          value: '+2348050205349',
          label: 'Developer Credit Phone 1',
          type: 'tel',
          order: 13,
        },
        {
          group: 'footer',
          key: 'devCreditPhone2',
          value: '+2349024787192',
          label: 'Developer Credit Phone 2',
          type: 'tel',
          order: 14,
        },
      ];
      // Footer contact + store links (shared across all sites)
      const footerContactSettings = [
        {
          group: 'footer',
          key: 'contactPhone',
          value: '+2348055199229',
          label: 'Contact Phone',
          type: 'tel',
          order: 20,
        },
        {
          group: 'footer',
          key: 'contactEmail',
          value: 'beautciaservices@gmail.com',
          label: 'Contact Email',
          type: 'email',
          order: 21,
        },
        {
          group: 'footer',
          key: 'contactWhatsApp',
          value: '+2348055199229',
          label: 'Contact WhatsApp',
          type: 'tel',
          order: 22,
        },
        {
          group: 'footer',
          key: 'playStoreUrl',
          value:
            'https://play.google.com/store/apps/details?id=com.yeka1.beautcia',
          label: 'Google Play URL',
          type: 'url',
          order: 23,
        },
        {
          group: 'footer',
          key: 'appStoreUrl',
          value: 'https://apps.apple.com/us/app/beautcia/id6754828178',
          label: 'App Store URL',
          type: 'url',
          order: 24,
        },
      ];
      for (const s of [...devCreditSettings, ...footerContactSettings]) {
        await this.databaseService.query(
          `INSERT INTO "SiteSetting" ("siteId", "group", "key", "value", "label", "type", "order", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
           ON CONFLICT ("siteId", "group", "key") DO NOTHING`,
          [siteId, s.group, s.key, s.value, s.label, s.type, s.order],
        );
      }

      for (const s of [...sectionHeaderSettings, ...socialSettings]) {
        await this.databaseService.query(
          `INSERT INTO "SiteSetting" ("siteId", "group", "key", "value", "label", "type", "order", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
           ON CONFLICT ("siteId", "group", "key") DO NOTHING`,
          [siteId, s.group, s.key, s.value, s.label, s.type, s.order],
        );
      }
    }

    this.logger.log(
      'Ensured features + why_beautcia settings, why_images, features_banner, blog posts, FAQs, testimonials, and section headers exist',
    );
  }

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
  async updateSettings(
    siteId: string,
    updates: UpdateSettingDto[],
  ): Promise<any[]> {
    const results: any[] = [];

    for (const setting of updates) {
      const result = await this.databaseService.query(
        `INSERT INTO "SiteSetting" ("siteId", "group", "key", "value", "label", "type", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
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
      `INSERT INTO "ContentItem" ("siteId", section, "order", data, "isActive", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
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
  async seedDefaultContent(
    siteId = 'main_website',
  ): Promise<{ seeded: boolean; message: string }> {
    // Check if settings already exist for this site
    const existingSettings = await this.databaseService.query(
      'SELECT COUNT(*) FROM "SiteSetting" WHERE "siteId" = $1',
      [siteId],
    );
    const settingsCount = parseInt(existingSettings[0]?.count || '0', 10);

    if (settingsCount > 0) {
      // Ensure features header settings exist even for existing databases (only for main_website)
      if (siteId === 'main_website') {
        const featuresSettings = [
          {
            group: 'features',
            key: 'title',
            value: 'Everything You Need in One App',
            label: 'Features Title',
            type: 'text',
            order: 0,
          },
          {
            group: 'features',
            key: 'description',
            value:
              'Build your reputation with verified client reviews and grow your visibility in the beauty community.',
            label: 'Features Description',
            type: 'textarea',
            order: 1,
          },
        ];
        const whySettings = [
          {
            group: 'why_beautcia',
            key: 'title',
            value: 'Booking = Payment. No DMs Required.',
            label: 'Why Beautcia Title',
            type: 'text',
            order: 0,
          },
          {
            group: 'why_beautcia',
            key: 'description',
            value:
              "Get booked even while you're working or sleeping. Track all your appointments and payment history, and run your business better.",
            label: 'Why Beautcia Description',
            type: 'textarea',
            order: 1,
          },
        ];
        for (const s of [...featuresSettings, ...whySettings]) {
          await this.databaseService.query(
            `INSERT INTO "SiteSetting" ("siteId", "group", "key", "value", "label", "type", "order", "createdAt", "updatedAt")
             VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
             ON CONFLICT ("siteId", "group", "key") DO NOTHING`,
            [siteId, s.group, s.key, s.value, s.label, s.type, s.order],
          );
        }
      }

      // Ensure why_beautcia settings exist for customer_landing (force-update to overwrite any stale main_website values)
      if (siteId === 'customer_landing') {
        const customerWhySettings = [
          {
            group: 'why_beautcia',
            key: 'title',
            value: 'Everything You Need in One App',
            label: 'Why Beautcia Title',
            type: 'text',
            order: 0,
          },
          {
            group: 'why_beautcia',
            key: 'description',
            value:
              'Build your reputation with verified client reviews and grow your visibility in the beauty community.',
            label: 'Why Beautcia Description',
            type: 'textarea',
            order: 1,
          },
        ];
        for (const s of customerWhySettings) {
          await this.databaseService.query(
            `INSERT INTO "SiteSetting" ("siteId", "group", "key", "value", "label", "type", "order", "createdAt", "updatedAt")
             VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
             ON CONFLICT ("siteId", "group", "key") DO UPDATE
             SET "value" = $4, "label" = $5, "type" = $6, "updatedAt" = NOW()`,
            [siteId, s.group, s.key, s.value, s.label, s.type, s.order],
          );
        }
      }

      // Also ensure site-specific content items exist
      const existingItems = await this.databaseService.query(
        'SELECT COUNT(*) FROM "ContentItem" WHERE "siteId" = $1',
        [siteId],
      );
      if (parseInt(existingItems[0]?.count || '0', 10) === 0) {
        if (siteId === 'vendor_landing') {
          await this.seedVendorLanding(siteId);
        } else if (siteId === 'customer_landing') {
          await this.seedCustomerLanding(siteId);
        }
      }

      return {
        seeded: true,
        message: 'Content items ensured. Settings already existed.',
      };
    }

    // Seed default site settings (shared across all sites)
    const sharedSettings = [
      // General
      {
        group: 'general',
        key: 'siteName',
        value: 'Beautcia',
        label: 'Site Name',
        type: 'text',
        order: 0,
      },
      {
        group: 'general',
        key: 'siteTagline',
        value: 'Easy way for quality beauty service',
        label: 'Site Tagline',
        type: 'text',
        order: 1,
      },
      {
        group: 'general',
        key: 'siteDescription',
        value:
          'Discover the best beauty services and salons near you. Book appointments with ease and enjoy professional beauty treatments.',
        label: 'Site Description',
        type: 'textarea',
        order: 2,
      },
      {
        group: 'general',
        key: 'supportEmail',
        value: 'support@beautcia.com',
        label: 'Support Email',
        type: 'text',
        order: 3,
      },
      {
        group: 'general',
        key: 'supportPhone',
        value: '+2348055199229',
        label: 'Support Phone',
        type: 'text',
        order: 4,
      },
      {
        group: 'general',
        key: 'supportWhatsApp',
        value: '+2348055199229',
        label: 'Support WhatsApp',
        type: 'text',
        order: 5,
      },
      {
        group: 'general',
        key: 'businessHours',
        value: 'Mon-Fri: 9AM-5PM, Sat: 10AM-2PM',
        label: 'Business Hours',
        type: 'text',
        order: 6,
      },

      // Social
      {
        group: 'social',
        key: 'facebookUrl',
        value: 'https://www.facebook.com/share/1QLqVDix66/',
        label: 'Facebook URL',
        type: 'url',
        order: 0,
      },
      {
        group: 'social',
        key: 'instagramUrl',
        value: 'https://www.instagram.com/beautcia?igsh=bmQwOXI3eTZneWQ3',
        label: 'Instagram URL',
        type: 'url',
        order: 1,
      },
      {
        group: 'social',
        key: 'tiktokUrl',
        value: 'https://www.tiktok.com/@beautcia?_r=1&_t=ZS-93IPyDf3kKP',
        label: 'TikTok URL',
        type: 'url',
        order: 2,
      },
      {
        group: 'social',
        key: 'xUrl',
        value: 'https://x.com/Beautcia1315881',
        label: 'X (Twitter) URL',
        type: 'url',
        order: 3,
      },

      // Footer
      {
        group: 'footer',
        key: 'aboutText',
        value:
          'Beautcia connects you with the best beauty professionals in Nigeria. Book appointments, discover salons, and enjoy premium beauty services.',
        label: 'Footer About Text',
        type: 'textarea',
        order: 0,
      },
      {
        group: 'footer',
        key: 'copyrightText',
        value: '© 2026 Beautcia. All rights reserved.',
        label: 'Copyright Text',
        type: 'text',
        order: 1,
      },

      // CTA
      {
        group: 'cta',
        key: 'headline',
        value: 'Ready to Look and Feel Your Best?',
        label: 'CTA Headline',
        type: 'text',
        order: 0,
      },
      {
        group: 'cta',
        key: 'description',
        value:
          'Download the Beautcia app today and discover a world of beauty at your fingertips.',
        label: 'CTA Description',
        type: 'textarea',
        order: 1,
      },

      // Features header
      {
        group: 'features',
        key: 'title',
        value: 'Everything You Need in One App',
        label: 'Features Title',
        type: 'text',
        order: 0,
      },
      {
        group: 'features',
        key: 'description',
        value:
          'Build your reputation with verified client reviews and grow your visibility in the beauty community.',
        label: 'Features Description',
        type: 'textarea',
        order: 1,
      },

      // Why Beautcia header
      {
        group: 'why_beautcia',
        key: 'title',
        value: 'Booking = Payment. No DMs Required.',
        label: 'Why Beautcia Title',
        type: 'text',
        order: 0,
      },
      {
        group: 'why_beautcia',
        key: 'description',
        value:
          "Get booked even while you're working or sleeping. Track all your appointments and payment history, and run your business better.",
        label: 'Why Beautcia Description',
        type: 'textarea',
        order: 1,
      },

      // Showcase header
      {
        group: 'showcase',
        key: 'title',
        value: 'Beauty Professionals Who Trust Beautcia',
        label: 'Showcase Title',
        type: 'text',
        order: 0,
      },
      {
        group: 'showcase',
        key: 'description',
        value:
          'From content creators to independent artists, see how beauty professionals are growing their business and connecting with clients through Beautcia.',
        label: 'Showcase Description',
        type: 'textarea',
        order: 1,
      },

      // About header
      {
        group: 'about',
        key: 'eyebrow',
        value: 'About Beautcia',
        label: 'About Eyebrow',
        type: 'text',
        order: 0,
      },
      {
        group: 'about',
        key: 'title',
        value: 'About Beautcia',
        label: 'About Title',
        type: 'text',
        order: 1,
      },
      {
        group: 'about',
        key: 'description',
        value:
          "Nigeria's Booking & Payment App for Beauty Professionals and Wellness Experts",
        label: 'About Subtitle',
        type: 'textarea',
        order: 2,
      },
      {
        group: 'about',
        key: 'intro_paragraph',
        value:
          'Beautcia is a booking and payment app built for Nigerian beauty and wellness professionals (MUA, tattoo artist, henna artist, barbers, salon owners, nail techs and lash and brow specialists etc) to help them stop losing income to no-shows and WhatsApp chaos, by letting clients book appointments and pay deposits upfront, automatically.',
        label: 'Intro Paragraph',
        type: 'textarea',
        order: 3,
      },
      {
        group: 'about',
        key: 'story_title',
        value: 'Our Story: Why We Built Beautcia',
        label: 'Story Title',
        type: 'text',
        order: 4,
      },
      {
        group: 'about',
        key: 'story_intro',
        value:
          "Beautcia didn't start as a business plan. It started with a phone.",
        label: 'Story Intro',
        type: 'textarea',
        order: 5,
      },
      {
        group: 'about',
        key: 'story_paragraph1',
        value:
          'Lucky\'s younger sibling is a makeup artist, one of thousands of talented beauty professionals across Nigeria running an entire business through WhatsApp. Watching her, he saw the same thing happen over and over: She will have a fully booked Saturday that fell apart because three clients didn\'t show up. Someone promised a deposit they never sent. Hours spent typing the same responses "Good afternoon, please what time are you free?" to five different chats, none of them reliable.',
        label: 'Story Paragraph 1',
        type: 'textarea',
        order: 6,
      },
      {
        group: 'about',
        key: 'story_paragraph2',
        value:
          "And not just the beauty professionals, he saw the stress of having to find professionals for family members who were visiting from outside the state, and even when they got there the price changed because it was just word of mouth promise and no real structure or evidence to secure the customer's deposit.",
        label: 'Story Paragraph 2',
        type: 'textarea',
        order: 7,
      },
      {
        group: 'about',
        key: 'story_paragraph3',
        value:
          "None of that is a personal failure. It's what happens when a market is forced to run a modern service business on a tool that was never built for booking, payments, or scheduling. WhatsApp, Tiktok and Instagram DM are brilliant for conversation. It was never designed to hold a business together.",
        label: 'Story Paragraph 3',
        type: 'textarea',
        order: 8,
      },
      {
        group: 'about',
        key: 'story_paragraph4',
        value:
          "That gap between the real talent of Nigerian beauty professionals and the informal tools they're stuck using is why Beautcia exists.",
        label: 'Story Paragraph 4',
        type: 'textarea',
        order: 9,
      },
      {
        group: 'about',
        key: 'story_highlight',
        value:
          "We're early. We're not the biggest platform in this space yet, and we won't pretend otherwise. What we are is close to the problem built by people with real relationships inside this industry, not outsiders guessing at what beauty professionals need.",
        label: 'Story Highlight',
        type: 'textarea',
        order: 10,
      },
      {
        group: 'about',
        key: 'who_title',
        value: 'Who Beautcia Is For',
        label: 'Who Title',
        type: 'text',
        order: 11,
      },
      {
        group: 'about',
        key: 'who_description',
        value:
          'Beautcia serves two groups, beauty and wellness professionals who need reliable booking and payment tools, and their clients who want a simple, trustworthy way to book and pay for appointments.',
        label: 'Who Description',
        type: 'textarea',
        order: 12,
      },
      {
        group: 'about',
        key: 'for_pro_title',
        value: 'For beauty professionals',
        label: 'For Professionals Title',
        type: 'text',
        order: 13,
      },
      {
        group: 'about',
        key: 'for_pro_description',
        value:
          "Whether you're a student-preneur doing makeup on the side, a freelance MUA building a name for yourself, or a salon owner managing a full team, Beautcia gives you a booking calendar, deposit collection, and automatic reminders, so your income doesn't depend on people keeping their word in a chat thread.",
        label: 'For Professionals Description',
        type: 'textarea',
        order: 14,
      },
      {
        group: 'about',
        key: 'for_clients_title',
        value: 'For clients',
        label: 'For Clients Title',
        type: 'text',
        order: 15,
      },
      {
        group: 'about',
        key: 'for_clients_description',
        value:
          "Booking a beauty appointment shouldn't mean waiting hours for a WhatsApp reply, or wondering if you've actually secured your slot. With Beautcia, you book, you pay your deposit, you get a reminder, Done. No back-and-forth required.",
        label: 'For Clients Description',
        type: 'textarea',
        order: 16,
      },
      {
        group: 'about',
        key: 'different_title',
        value: 'What Makes Beautcia Different?',
        label: 'Different Title',
        type: 'text',
        order: 17,
      },
      {
        group: 'about',
        key: 'different_paragraph1',
        value:
          'Beautcia is built specifically for the realities of the Nigerian beauty and wellness market, not adapted from a foreign scheduling tool.',
        label: 'Different Paragraph 1',
        type: 'textarea',
        order: 18,
      },
      {
        group: 'about',
        key: 'different_paragraph2',
        value:
          'Most booking software is built for salons in markets where card payments, fixed addresses, and predictable client behavior are the norm. That\'s not the reality most Nigerian beauty professionals work in. Deposits are cultural, not optional. Trust is earned client by client. And the "system" most professionals currently use, memory, screenshots, and WhatsApp Business is held together by sheer discipline.',
        label: 'Different Paragraph 2',
        type: 'textarea',
        order: 19,
      },
      {
        group: 'about',
        key: 'different_paragraph3',
        value: 'We built Beautcia around that reality instead of ignoring it.',
        label: 'Different Paragraph 3',
        type: 'textarea',
        order: 20,
      },
      {
        group: 'about',
        key: 'based_title',
        value: 'Where Is Beautcia Based?',
        label: 'Based Title',
        type: 'text',
        order: 21,
      },
      {
        group: 'about',
        key: 'based_description',
        value:
          'Beautcia is a Nigerian company, built for the Nigerian beauty and wellness market. We are in Port Harcourt, Rivers State, Nigeria.',
        label: 'Based Description',
        type: 'textarea',
        order: 22,
      },
      {
        group: 'about',
        key: 'mission_title',
        value: 'Our Mission',
        label: 'Mission Title',
        type: 'text',
        order: 23,
      },
      {
        group: 'about',
        key: 'mission_description',
        value:
          'To give every Nigerian beauty and wellness professional from the student doing makeup between classes to the salon owner managing a full team the tools to run their business on their own terms, without losing income to unreliable systems.',
        label: 'Mission Description',
        type: 'textarea',
        order: 24,
      },
      {
        group: 'about',
        key: 'vision_title',
        value: 'Our Vision',
        label: 'Vision Title',
        type: 'text',
        order: 25,
      },
      {
        group: 'about',
        key: 'vision_description',
        value:
          'To become the leading booking and payment platform for beauty and wellness professionals across Africa, empowering them to build sustainable businesses.',
        label: 'Vision Description',
        type: 'textarea',
        order: 26,
      },
      {
        group: 'about',
        key: 'closing_text',
        value:
          "Beautcia, built by people who've watched this industry up close, for the professionals who deserve better than a WhatsApp chat as their business system.",
        label: 'Closing Text',
        type: 'textarea',
        order: 27,
      },
    ];

    // Site-specific hero settings
    const heroSettingsBySite: Record<string, typeof sharedSettings> = {
      main_website: [
        {
          group: 'hero',
          key: 'eyebrow',
          value: 'Your Beauty Business, Simplified',
          label: 'Eyebrow Text',
          type: 'text',
          order: 0,
        },
        {
          group: 'hero',
          key: 'headline',
          value: 'Get Paid Before the Customer Even Sits in Your Chair',
          label: 'Hero Headline',
          type: 'text',
          order: 1,
        },
        {
          group: 'hero',
          key: 'lead',
          value:
            "Your clients aren't booking because they can still cancel without consequence. Let's make sure every appointment is secure. Bookings are only confirmed after payment — no DMs required.",
          label: 'Lead Paragraph',
          type: 'textarea',
          order: 2,
        },
        {
          group: 'hero',
          key: 'subtitle',
          value:
            'For MUAs, Nail Techs, Hairstylists, Barbers, Tattoo Artists, Henna Artists, Estheticians, Aestheticians & Wellness Professionals',
          label: 'Subtitle / Audience',
          type: 'textarea',
          order: 3,
        },
      ],
      vendor_landing: [
        {
          group: 'hero',
          key: 'eyebrow',
          value: 'Get Paid Before Your Clients Even Show Up',
          label: 'Eyebrow Text',
          type: 'text',
          order: 0,
        },
        {
          group: 'hero',
          key: 'headline',
          value: 'Stop Losing Money to No-Shows & Cancellations',
          label: 'Hero Headline',
          type: 'text',
          order: 1,
        },
        {
          group: 'hero',
          key: 'lead',
          value:
            'Beautcia holds payment before every appointment so your money is always protected. Get booked, get paid, and let new customers find you— all in ONE app.',
          label: 'Lead Paragraph',
          type: 'textarea',
          order: 2,
        },
        {
          group: 'hero',
          key: 'subtitle',
          value: '',
          label: 'Subtitle / Audience',
          type: 'textarea',
          order: 3,
        },
      ],
      customer_landing: [
        {
          group: 'hero',
          key: 'eyebrow',
          value: 'Your Beauty, Simplified',
          label: 'Eyebrow Text',
          type: 'text',
          order: 0,
        },
        {
          group: 'hero',
          key: 'headline',
          value: 'Book Beauty Professionals In Seconds',
          label: 'Hero Headline',
          type: 'text',
          order: 1,
        },
        {
          group: 'hero',
          key: 'lead',
          value:
            "You don't have to guess if your stylist will be free, book them and show up confidently",
          label: 'Lead Paragraph',
          type: 'textarea',
          order: 2,
        },
        {
          group: 'hero',
          key: 'subtitle',
          value: '',
          label: 'Subtitle / Audience',
          type: 'textarea',
          order: 3,
        },
      ],
    };

    const heroSettings =
      heroSettingsBySite[siteId] || heroSettingsBySite['main_website'];
    const defaultSettings = [...sharedSettings, ...heroSettings];

    for (const s of defaultSettings) {
      await this.databaseService.query(
        `INSERT INTO "SiteSetting" ("siteId", "group", "key", "value", "label", "type", "order", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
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
      return {
        seeded: true,
        message: 'Settings seeded. Content items already exist.',
      };
    }

    // Seed default content items
    const defaultItems = [
      // Hero Features (feature strip at bottom of hero section)
      {
        section: 'hero_features',
        order: 0,
        data: {
          title: 'Easy & Simple',
          description: 'Easy to use, intuitive interface',
          icon: 'easy',
        },
      },
      {
        section: 'hero_features',
        order: 1,
        data: {
          title: 'All App Platform',
          description: 'Available on iOS and Android',
          icon: 'platform',
        },
      },
      {
        section: 'hero_features',
        order: 2,
        data: {
          title: 'Secure payment',
          description: 'Secure data and encrypted payment system',
          icon: 'secure',
        },
      },
      {
        section: 'hero_features',
        order: 3,
        data: {
          title: 'Responsive Design',
          description: 'Designed by beauty pros, for beauty pros.',
          icon: 'responsive',
        },
      },

      // Features (Why Beautcia section cards)
      {
        section: 'features',
        order: 0,
        data: {
          title: 'Find Trusted Professionals',
          description:
            'Browse through verified beauty professionals near you by specialty, reviews, or availability.',
          icon: 'search',
        },
      },
      {
        section: 'features',
        order: 1,
        data: {
          title: 'Seamless Booking Experience',
          description:
            'Check real-time availability, book instantly, and get automatic reminders – no phone calls needed.',
          icon: 'calendar',
        },
      },
      {
        section: 'features',
        order: 2,
        data: {
          title: 'Track Appointments & History',
          description:
            'Keep tabs on all your past and future appointments, preferred services, and notes for a consistent experience.',
          icon: 'history',
        },
      },

      // How It Works (matches actual website flow)
      {
        section: 'how_it_works',
        order: 0,
        data: {
          title: 'Client Books',
          description:
            'Your client finds you on the app and books your service.',
          step: 1,
        },
      },
      {
        section: 'how_it_works',
        order: 1,
        data: {
          title: 'Pays Deposit',
          description: 'Appointment is only confirmed once payment is made.',
          step: 2,
        },
      },
      {
        section: 'how_it_works',
        order: 2,
        data: {
          title: 'Auto-Reminder',
          description: 'Automatic reminders are sent to reduce no-shows.',
          step: 3,
        },
      },
      {
        section: 'how_it_works',
        order: 3,
        data: {
          title: 'You Render Service',
          description: 'Show up, do your thing, and deliver excellence.',
          step: 4,
        },
      },
      {
        section: 'how_it_works',
        order: 4,
        data: {
          title: 'You Get Paid',
          description:
            'Your payment reflects on your dashboard after completion.',
          step: 5,
        },
      },

      // Stats
      {
        section: 'stats',
        order: 0,
        data: { value: '2000', label: 'Users', suffix: '+' },
      },
      {
        section: 'stats',
        order: 1,
        data: { value: '300', label: 'Downloads', suffix: '+' },
      },
      {
        section: 'stats',
        order: 2,
        data: { value: '809', label: '5-Star Rating', suffix: '' },
      },

      // Showcase
      {
        section: 'showcase',
        order: 0,
        data: { imageUrl: '/beautcia1.jpeg', label: 'Artists' },
      },
      {
        section: 'showcase',
        order: 1,
        data: {
          imageUrl:
            'https://res.cloudinary.com/dawrwdnvn/image/upload/v1785246629/henna_q6vowg.jpg',
          label: 'Henna Artistry',
        },
      },
      {
        section: 'showcase',
        order: 2,
        data: {
          imageUrl:
            'https://res.cloudinary.com/dawrwdnvn/image/upload/v1785246630/massage_ijtgea.jpg',
          label: 'Massage Therapy',
        },
      },
      {
        section: 'showcase',
        order: 3,
        data: {
          imageUrl:
            'https://res.cloudinary.com/dawrwdnvn/image/upload/v1785246630/tattoo_s5fnaw.jpg',
          label: 'Tattoo Art',
        },
      },
      {
        section: 'showcase',
        order: 4,
        data: {
          imageUrl:
            'https://res.cloudinary.com/dawrwdnvn/image/upload/v1785246631/facial_zelh1w.jpg',
          label: 'Facial Treatment',
        },
      },
      {
        section: 'showcase',
        order: 5,
        data: {
          imageUrl:
            'https://res.cloudinary.com/dawrwdnvn/image/upload/v1785246631/waxing_fatm7a.jpg',
          label: 'Waxing',
        },
      },
      {
        section: 'showcase',
        order: 6,
        data: {
          imageUrl:
            'https://res.cloudinary.com/dawrwdnvn/image/upload/v1785246631/tinting_dybidh.jpg',
          label: 'Tinting',
        },
      },

      // Why Beautcia images
      {
        section: 'why_images',
        order: 0,
        data: {
          imageUrl:
            'https://res.cloudinary.com/dawrwdnvn/image/upload/v1785246630/shared_mmxzey.jpg',
          alt: 'Beautcia',
          tag: 'Services I shared',
        },
      },
      {
        section: 'why_images',
        order: 1,
        data: {
          imageUrl:
            'https://images.unsplash.com/photo-1455849318743-b2233052fcff?auto=format&fit=crop&w=800&q=80',
          alt: 'Beauty professional using Beautcia',
          tag: '',
        },
      },
      {
        section: 'why_images',
        order: 2,
        data: {
          imageUrl:
            'https://images.unsplash.com/photo-1600948836101-f9ffda59d250?auto=format&fit=crop&w=800&q=80',
          alt: 'Stylist connecting with clients',
          tag: '',
        },
      },

      // Features banner images
      {
        section: 'features_banner',
        order: 0,
        data: {
          imageUrl:
            'https://images.unsplash.com/photo-1600948836101-f9ffda59d250?auto=format&fit=crop&w=800&q=80',
          alt: 'Beauty professional managing bookings',
        },
      },
      {
        section: 'features_banner',
        order: 1,
        data: { imageUrl: '/beautcia2.jpeg', alt: 'Beautcia content creator' },
      },
      {
        section: 'features_banner',
        order: 2,
        data: {
          imageUrl:
            'https://images.unsplash.com/photo-1516975080664-ed2fc6a32937?auto=format&fit=crop&w=800&q=80',
          alt: 'Salon interior with modern equipment',
        },
      },
    ];

    // Seed site-specific content items
    if (siteId === 'vendor_landing') {
      await this.seedVendorLanding(siteId);
    } else if (siteId === 'customer_landing') {
      await this.seedCustomerLanding(siteId);
    } else {
      await this.seedMainWebsiteContent(siteId, defaultItems);
    }

    this.logger.log(
      `Default CMS content seeded successfully for site: ${siteId}`,
    );
    return {
      seeded: true,
      message: `Default content seeded successfully for site: ${siteId}`,
    };
  }

  // ─── Site-Specific Seeders ──────────────────────────────────────────────────

  private async seedMainWebsiteContent(siteId: string, defaultItems: any[]) {
    for (const item of defaultItems) {
      await this.databaseService.query(
        `INSERT INTO "ContentItem" ("siteId", section, "order", data, "isActive", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
        [siteId, item.section, item.order, JSON.stringify(item.data), true],
      );
    }
  }

  private async seedVendorLanding(siteId: string) {
    // Vendor-focused content items
    const vendorItems = [
      // Features — vendor-focused (8 items)
      {
        section: 'features',
        order: 0,
        data: {
          title: 'Get Paid Upfront',
          description:
            'Customers pay before the appointment. No payment, no confirmed booking. Simple.',
          icon: 'credit-card',
        },
      },
      {
        section: 'features',
        order: 1,
        data: {
          title: 'No-Show Protection',
          description:
            "If they don't show up, you still get paid. Payment is held securely by Beautcia.",
          icon: 'shield',
        },
      },
      {
        section: 'features',
        order: 2,
        data: {
          title: 'Instant Payouts',
          description:
            'The moment the service is done, Beautcia sends the money straight to you.',
          icon: 'zap',
        },
      },
      {
        section: 'features',
        order: 3,
        data: {
          title: 'Get Discovered',
          description:
            'New customers can find and book you directly on the app. No marketing needed.',
          icon: 'users',
        },
      },
      {
        section: 'features',
        order: 4,
        data: {
          title: 'Manage Your Business',
          description:
            'Add your services, set your prices, and manage your availability in minutes.',
          icon: 'settings',
        },
      },
      {
        section: 'features',
        order: 5,
        data: {
          title: 'Staff Management',
          description:
            'Add your staff, assign tasks easily, and avoid customer scheduling clashes.',
          icon: 'briefcase',
        },
      },
      {
        section: 'features',
        order: 6,
        data: {
          title: 'Real-time Chat',
          description:
            'Communicate directly with customers for special requests and coordination.',
          icon: 'message',
        },
      },
      {
        section: 'features',
        order: 7,
        data: {
          title: 'Reviews & Ratings',
          description:
            'Build your reputation with authentic reviews from real customers.',
          icon: 'star',
        },
      },

      // How It Works — vendor perspective
      {
        section: 'how_it_works',
        order: 0,
        data: {
          step: 1,
          title: 'Create Your Professional Profile',
          description:
            'Sign up, add your services, set your prices, and upload portfolio photos. It takes less than 5 minutes.',
        },
      },
      {
        section: 'how_it_works',
        order: 1,
        data: {
          step: 2,
          title: 'Get Discovered By Clients',
          description:
            'Nearby customers find you through search. They browse your profile, reviews, and availability.',
        },
      },
      {
        section: 'how_it_works',
        order: 2,
        data: {
          step: 3,
          title: 'Receive Pre-Paid Bookings',
          description:
            'Clients book and pay upfront. You get notified instantly. Show up, deliver your service, and get paid.',
        },
      },
    ];

    for (const item of vendorItems) {
      await this.databaseService.query(
        `INSERT INTO "ContentItem" ("siteId", section, "order", data, "isActive", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
        [siteId, item.section, item.order, JSON.stringify(item.data), true],
      );
    }

    // Seed vendor testimonials
    const vendorTestimonials = [
      {
        name: 'Amara O.',
        role: 'Makeup Artist, Lagos',
        avatar: '',
        rating: 5,
        quote:
          'Before Beautcia I was losing at least two bookings a week. Now my customers pay before I even pick up my kit. I have not had a no-show since I joined.',
      },
      {
        name: 'Chioma E.',
        role: 'Hair Stylist, Abuja',
        avatar: '',
        rating: 5,
        quote:
          'The app changed my business. I get new clients every week now, and the money is always secure. No more arguments over payments.',
      },
      {
        name: 'Fatima B.',
        role: 'Nail Technician, Lagos',
        avatar: '',
        rating: 5,
        quote:
          'I love how easy it is to manage my schedule. Everything is in one place — bookings, payments, messages. My income has increased by 40%.',
      },
      {
        name: 'Ngozi A.',
        role: 'Skincare Specialist, PH',
        avatar: '',
        rating: 5,
        quote:
          'Beautcia helped me go from working in a salon to running my own mobile business. The platform handles everything so I can focus on my craft.',
      },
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
      {
        question: 'How does Beautcia protect me from no-shows?',
        answer:
          'All clients pay upfront when booking. The payment is held securely until the service is completed. This means you are guaranteed payment for every confirmed booking — no more wasted time or products.',
      },
      {
        question: 'How do I get new clients through Beautcia?',
        answer:
          'Your professional profile appears to nearby customers who are searching for your services. They can see your portfolio, reviews, ratings, and availability. It is like having a marketing team working for you 24/7.',
      },
      {
        question: 'When do I receive my payment?',
        answer:
          'Payments are released to your account immediately after the service is marked complete. Depending on your bank, funds appear within 24 hours. No waiting, no chasing.',
      },
      {
        question: 'Can I set my own prices and schedule?',
        answer:
          'Absolutely. You have full control over your pricing, working hours, and availability. Block out time whenever you need it. Your calendar is entirely in your hands.',
      },
      {
        question: 'Is there a fee to join Beautcia?',
        answer:
          'Signing up is completely free. Beautcia earns a small commission on each completed booking. There are no monthly fees, no hidden charges, and no upfront costs.',
      },
      {
        question: 'What if a client wants to cancel?',
        answer:
          'Clients can cancel through the app according to your cancellation policy. If they cancel within the protected window, you still receive your payment. We keep things fair for everyone.',
      },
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
    // Seed customer-specific features settings
    const customerSettings = [
      {
        group: 'features',
        key: 'title',
        value: 'Everything You Need in One App',
        label: 'Features Section Title',
        type: 'text',
      },
      {
        group: 'features',
        key: 'description',
        value:
          'Build your reputation with verified client reviews and grow your visibility in the beauty community.',
        label: 'Features Section Description',
        type: 'textarea',
      },
    ];

    for (const setting of customerSettings) {
      await this.databaseService.query(
        `INSERT INTO "SiteSetting" ("siteId", "group", "key", "value", "label", "type", "order", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, 0, NOW(), NOW())
         ON CONFLICT ("siteId", "group", "key") DO UPDATE
         SET "value" = $4, "label" = $5, "type" = $6, "updatedAt" = NOW()`,
        [
          siteId,
          setting.group,
          setting.key,
          setting.value,
          setting.label,
          setting.type,
        ],
      );
    }

    // Customer-focused content items
    const customerItems = [
      // Hero Features — customer perspective (4 items)
      {
        section: 'hero_features',
        order: 0,
        data: { title: 'Book Instantly', icon: 'sparkles' },
      },
      {
        section: 'hero_features',
        order: 1,
        data: { title: 'Secure Payments', icon: 'credit-card' },
      },
      {
        section: 'hero_features',
        order: 2,
        data: { title: 'Top-Rated Pros', icon: 'star' },
      },
      {
        section: 'hero_features',
        order: 3,
        data: { title: 'Easy Scheduling', icon: 'calendar' },
      },

      // Features — customer perspective (9 items)
      {
        section: 'features',
        order: 0,
        data: {
          title: 'Verified Reviews',
          description:
            'Read real reviews from real customers. Make informed decisions based on verified experiences. Rate your own bookings to help others.',
          icon: 'badge-check',
        },
      },
      {
        section: 'features',
        order: 1,
        data: {
          title: 'Book Confidently',
          description:
            "Even if it's your first appointment, your money is safe and your booking slot is secured!",
          icon: 'shield-check',
        },
      },
      {
        section: 'features',
        order: 2,
        data: {
          title: 'Smart Reminders',
          description:
            'Never miss an appointment again. Get timely reminders before your booking. Reschedule or cancel with ease if plans change.',
          icon: 'bell-ring',
        },
      },
      {
        section: 'features',
        order: 3,
        data: {
          title: 'Transparent Pricing',
          description:
            'See all prices upfront. No hidden fees, no surprises. Compare prices across professionals and choose what fits your budget.',
          icon: 'credit-card',
        },
      },
      {
        section: 'features',
        order: 4,
        data: {
          title: '24/7 Availability',
          description:
            'Book anytime, anywhere. The app is always available so you can schedule your beauty services whenever inspiration strikes.',
          icon: 'clock',
        },
      },
      {
        section: 'features',
        order: 5,
        data: {
          title: 'Save Favorites',
          description:
            'Found a professional you love? Save them to your favorites for quick rebooking. Build your personal beauty team.',
          icon: 'bookmark',
        },
      },
      {
        section: 'features',
        order: 6,
        data: {
          title: 'Discover Top Professionals',
          description:
            'Browse verified beauty professionals in your area. Filter by service, location, rating, and availability to find your perfect match.',
          icon: 'search',
        },
      },
      {
        section: 'features',
        order: 7,
        data: {
          title: 'Book In Seconds',
          description:
            'No more calling around or waiting for callbacks. Book your appointment instantly with just a few taps. Choose your date, time, and service.',
          icon: 'zap',
        },
      },
      {
        section: 'features',
        order: 8,
        data: {
          title: 'Secure Payments',
          description:
            'Pay safely through the app. Your money is protected until your service is complete. No cash needed, no awkward transactions.',
          icon: 'lock',
        },
      },

      // How It Works — customer perspective
      {
        section: 'how_it_works',
        order: 0,
        data: {
          step: 1,
          title: 'Download and Sign Up',
          description:
            'Get the Beautcia app from Google Play or App Store. Create your account in seconds with your email or social login. It is free and takes less than a minute.',
        },
      },
      {
        section: 'how_it_works',
        order: 1,
        data: {
          step: 2,
          title: 'Discover and Book',
          description:
            'Browse beauty professionals near you. Filter by service, rating, price, and availability. See real reviews and photos. Pick your perfect match and book instantly.',
        },
      },
      {
        section: 'how_it_works',
        order: 2,
        data: {
          step: 3,
          title: 'Pay Securely and Enjoy',
          description:
            'Pay safely through the app. Your money is protected until your service is done. Show up, look amazing, and rate your experience. It is that simple.',
        },
      },
    ];

    for (const item of customerItems) {
      await this.databaseService.query(
        `INSERT INTO "ContentItem" ("siteId", section, "order", data, "isActive", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
        [siteId, item.section, item.order, JSON.stringify(item.data), true],
      );
    }

    // Seed customer testimonials
    const customerTestimonials = [
      {
        name: 'Adaeze N.',
        role: 'Customer',
        avatar: '',
        rating: 5,
        quote:
          'I booked a makeup artist for my wedding and she was absolutely amazing! The whole process was so easy — I found her on Beautcia, read her reviews, and booked in under 2 minutes.',
      },
      {
        name: 'Blessing O.',
        role: 'Customer',
        avatar: '',
        rating: 5,
        quote:
          'Finally an app that makes finding good hairstylists so easy. I used to rely on word of mouth, now I can see photos, reviews, and prices before I book. Love it!',
      },
      {
        name: 'Jennifer K.',
        role: 'Customer',
        avatar: '',
        rating: 5,
        quote:
          'The secure payment gives me so much peace of mind. I know my money is safe until the service is done. Had one issue and support resolved it within hours.',
      },
      {
        name: 'Kemi A.',
        role: 'Customer',
        avatar: '',
        rating: 5,
        quote:
          'I have tried other beauty apps but Beautcia is by far the best. The professionals are verified, the prices are fair, and the booking experience is seamless.',
      },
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
      {
        question: 'How do I book a beauty service on Beautcia?',
        answer:
          'Simply download the Beautcia app, create an account, browse beauty professionals in your area, choose your service and preferred time, and book instantly. You can filter by service type, location, rating, and price to find your perfect match.',
      },
      {
        question: 'Is it safe to pay through the app?',
        answer:
          'Absolutely! Beautcia uses secure payment processing. Your money is held safely until your service is completed. This protects both you and the professional. No cash needed, no awkward transactions.',
      },
      {
        question: 'What if I need to cancel or reschedule my appointment?',
        answer:
          'You can easily cancel or reschedule through the app. We recommend giving at least 24 hours notice. Cancellation policies may vary by professional, but we always aim to be fair to both customers and professionals.',
      },
      {
        question: 'How do I know the professionals are verified?',
        answer:
          'All beauty professionals on Beautcia go through a verification process. They must provide valid identification, proof of qualifications, and portfolio photos. We only accept verified professionals onto the platform.',
      },
      {
        question: 'Can I see reviews before booking?',
        answer:
          'Yes! All reviews are from verified customers who have actually booked and received services. You can read detailed reviews, see ratings, and make informed decisions based on real experiences.',
      },
      {
        question: 'What services can I book on Beautcia?',
        answer:
          'Beautcia offers a wide range of beauty services including hair styling, makeup artistry, nail services, skincare treatments, massages, waxing, threading, and more. We are constantly adding new services and professionals.',
      },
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
