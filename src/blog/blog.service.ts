import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CreateBlogDto } from './dto/create-blog.dto';
import { UpdateBlogDto } from './dto/update-blog.dto';
import { BlogWebhookService } from './blog-webhook.service';

@Injectable()
export class BlogService {
  private readonly logger = new Logger(BlogService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly webhookService: BlogWebhookService,
  ) {}

  private generateSlug(title: string): string {
    return title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .substring(0, 100);
  }

  async findAll(siteId = 'main_website', status?: string): Promise<any[]> {
    let query =
      'SELECT * FROM "BlogPost" WHERE "siteId" = $1 ORDER BY "createdAt" DESC';
    const params: any[] = [siteId];

    if (status) {
      query =
        'SELECT * FROM "BlogPost" WHERE "siteId" = $1 AND status = $2 ORDER BY "createdAt" DESC';
      params.push(status);
    }

    return this.databaseService.query(query, params);
  }

  async findOne(id: string): Promise<any> {
    const results = await this.databaseService.query(
      'SELECT * FROM "BlogPost" WHERE id = $1',
      [id],
    );
    if (results.length === 0) {
      throw new NotFoundException('Blog post not found');
    }

    const post = results[0];

    // Fetch blocks
    const blocks = await this.databaseService.query(
      'SELECT * FROM "BlogContentBlock" WHERE "postId" = $1 ORDER BY "order" ASC',
      [id],
    );

    // Fetch SEO meta
    const seoMeta = await this.databaseService.query(
      'SELECT * FROM "BlogSeoMeta" WHERE "postId" = $1',
      [id],
    );

    // Fetch design
    const design = await this.databaseService.query(
      'SELECT * FROM "BlogDesign" WHERE "postId" = $1',
      [id],
    );

    // Fetch categories
    const categories = await this.databaseService.query(
      `SELECT c.* FROM "BlogCategory" c
       JOIN "BlogPostCategory" bpc ON c.id = bpc."categoryId"
       WHERE bpc."postId" = $1`,
      [id],
    );

    // Fetch tags
    const tags = await this.databaseService.query(
      `SELECT t.* FROM "BlogTag" t
       JOIN "BlogPostTag" bpt ON t.id = bpt."tagId"
       WHERE bpt."postId" = $1`,
      [id],
    );

    return {
      ...post,
      blocks: blocks || [],
      seoMeta: seoMeta[0] || null,
      design: design[0] || null,
      categories: categories || [],
      tags: tags || [],
    };
  }

  async findBySlug(slug: string): Promise<any> {
    const results = await this.databaseService.query(
      'SELECT * FROM "BlogPost" WHERE slug = $1',
      [slug],
    );
    if (results.length === 0) {
      throw new NotFoundException('Blog post not found');
    }

    const post = results[0];

    const blocks = await this.databaseService.query(
      'SELECT * FROM "BlogContentBlock" WHERE "postId" = $1 ORDER BY "order" ASC',
      [post.id],
    );

    const seoMeta = await this.databaseService.query(
      'SELECT * FROM "BlogSeoMeta" WHERE "postId" = $1',
      [post.id],
    );

    const design = await this.databaseService.query(
      'SELECT * FROM "BlogDesign" WHERE "postId" = $1',
      [post.id],
    );

    const categories = await this.databaseService.query(
      `SELECT c.* FROM "BlogCategory" c
       JOIN "BlogPostCategory" bpc ON c.id = bpc."categoryId"
       WHERE bpc."postId" = $1`,
      [post.id],
    );

    const tags = await this.databaseService.query(
      `SELECT t.* FROM "BlogTag" t
       JOIN "BlogPostTag" bpt ON t.id = bpt."tagId"
       WHERE bpt."postId" = $1`,
      [post.id],
    );

    return {
      ...post,
      blocks: blocks || [],
      seoMeta: seoMeta[0] || null,
      design: design[0] || null,
      categories: categories || [],
      tags: tags || [],
    };
  }

  async create(createBlogDto: CreateBlogDto): Promise<any> {
    let slug = this.generateSlug(createBlogDto.title);

    const existing = await this.databaseService.query(
      'SELECT id FROM "BlogPost" WHERE slug = $1',
      [slug],
    );
    if (existing.length > 0) {
      slug = `${slug}-${Date.now()}`;
    }

    const publishedAt = createBlogDto.publishedAt
      ? new Date(createBlogDto.publishedAt)
      : createBlogDto.status === 'published'
        ? new Date()
        : null;

    const result = await this.databaseService.query(
      `INSERT INTO "BlogPost" ("siteId", slug, title, summary, content, image, author, status, "publishedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        createBlogDto.siteId || 'main_website',
        slug,
        createBlogDto.title,
        createBlogDto.summary,
        createBlogDto.content || '',
        createBlogDto.image || null,
        createBlogDto.author || 'Beautcia',
        createBlogDto.status || 'draft',
        publishedAt,
      ],
    );

    const post = result[0];

    // Create blocks
    if (createBlogDto.blocks && createBlogDto.blocks.length > 0) {
      for (let i = 0; i < createBlogDto.blocks.length; i++) {
        const block = createBlogDto.blocks[i];
        await this.databaseService.query(
          `INSERT INTO "BlogContentBlock" ("postId", type, "order", content, meta)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            post.id,
            block.type,
            i,
            JSON.stringify(block.content || {}),
            JSON.stringify(block.meta || {}),
          ],
        );
      }
    }

    // Create SEO meta
    if (createBlogDto.seoMeta) {
      await this.databaseService.query(
        `INSERT INTO "BlogSeoMeta" ("postId", "metaTitle", "metaDescription", "ogTitle", "ogDescription", "ogImage", "twitterCard", "canonicalUrl", "noIndex", "noFollow", "schemaType", "customJsonLd")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          post.id,
          createBlogDto.seoMeta.metaTitle || null,
          createBlogDto.seoMeta.metaDescription || null,
          createBlogDto.seoMeta.ogTitle || null,
          createBlogDto.seoMeta.ogDescription || null,
          createBlogDto.seoMeta.ogImage || null,
          createBlogDto.seoMeta.twitterCard || 'summary_large_image',
          createBlogDto.seoMeta.canonicalUrl || null,
          createBlogDto.seoMeta.noIndex || false,
          createBlogDto.seoMeta.noFollow || false,
          createBlogDto.seoMeta.schemaType || 'BlogPosting',
          createBlogDto.seoMeta.customJsonLd
            ? JSON.stringify(createBlogDto.seoMeta.customJsonLd)
            : null,
        ],
      );
    }

    // Create design
    if (createBlogDto.design) {
      await this.databaseService.query(
        `INSERT INTO "BlogDesign" ("postId", template, "fontFamily", "fontSize", "colorScheme", "columnCount", "customCss")
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          post.id,
          createBlogDto.design.template || 'single-column',
          createBlogDto.design.fontFamily || null,
          createBlogDto.design.fontSize || null,
          createBlogDto.design.colorScheme || null,
          createBlogDto.design.columnCount || 1,
          createBlogDto.design.customCss || null,
        ],
      );
    }

    // Create categories
    if (createBlogDto.categories && createBlogDto.categories.length > 0) {
      for (const catName of createBlogDto.categories) {
        let cat = await this.databaseService.query(
          'SELECT id FROM "BlogCategory" WHERE name = $1 AND "siteId" = $2',
          [catName, createBlogDto.siteId || 'main_website'],
        );
        if (cat.length === 0) {
          const catSlug = this.generateSlug(catName);
          const catResult = await this.databaseService.query(
            `INSERT INTO "BlogCategory" (name, slug, "siteId") VALUES ($1, $2, $3) RETURNING id`,
            [catName, catSlug, createBlogDto.siteId || 'main_website'],
          );
          cat = catResult;
        }
        await this.databaseService.query(
          `INSERT INTO "BlogPostCategory" ("postId", "categoryId") VALUES ($1, $2)`,
          [post.id, cat[0].id],
        );
      }
    }

    // Create tags
    if (createBlogDto.tags && createBlogDto.tags.length > 0) {
      for (const tagName of createBlogDto.tags) {
        let tag = await this.databaseService.query(
          'SELECT id FROM "BlogTag" WHERE name = $1 AND "siteId" = $2',
          [tagName, createBlogDto.siteId || 'main_website'],
        );
        if (tag.length === 0) {
          const tagSlug = this.generateSlug(tagName);
          const tagResult = await this.databaseService.query(
            `INSERT INTO "BlogTag" (name, slug, "siteId") VALUES ($1, $2, $3) RETURNING id`,
            [tagName, tagSlug, createBlogDto.siteId || 'main_website'],
          );
          tag = tagResult;
        }
        await this.databaseService.query(
          `INSERT INTO "BlogPostTag" ("postId", "tagId") VALUES ($1, $2)`,
          [post.id, tag[0].id],
        );
      }
    }

    return this.findOne(post.id);
  }

  async update(id: string, updateBlogDto: UpdateBlogDto): Promise<any> {
    await this.findOne(id);

    const updates: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (updateBlogDto.title !== undefined) {
      updates.push(`title = $${paramIndex++}`);
      params.push(updateBlogDto.title);
    }

    if (updateBlogDto.slug !== undefined) {
      updates.push(`slug = $${paramIndex++}`);
      params.push(updateBlogDto.slug);
    } else if (updateBlogDto.title !== undefined) {
      const slug = this.generateSlug(updateBlogDto.title);
      updates.push(`slug = $${paramIndex++}`);
      params.push(slug);
    }

    if (updateBlogDto.summary !== undefined) {
      updates.push(`summary = $${paramIndex++}`);
      params.push(updateBlogDto.summary);
    }

    if (updateBlogDto.content !== undefined) {
      updates.push(`content = $${paramIndex++}`);
      params.push(updateBlogDto.content);
    }

    if (updateBlogDto.image !== undefined) {
      updates.push(`image = $${paramIndex++}`);
      params.push(updateBlogDto.image);
    }

    if (updateBlogDto.author !== undefined) {
      updates.push(`author = $${paramIndex++}`);
      params.push(updateBlogDto.author);
    }

    if (updateBlogDto.status !== undefined) {
      updates.push(`status = $${paramIndex++}`);
      params.push(updateBlogDto.status);

      if (updateBlogDto.status === 'published') {
        updates.push(`"publishedAt" = $${paramIndex++}`);
        params.push(new Date());
      }
    }

    if (updateBlogDto.publishedAt !== undefined) {
      updates.push(`"publishedAt" = $${paramIndex++}`);
      params.push(new Date(updateBlogDto.publishedAt));
    }

    if (updates.length > 0) {
      params.push(id);
      await this.databaseService.query(
        `UPDATE "BlogPost" SET ${updates.join(', ')} WHERE id = $${paramIndex}`,
        params,
      );
    }

    // Update blocks
    if (updateBlogDto.blocks !== undefined) {
      await this.databaseService.query(
        'DELETE FROM "BlogContentBlock" WHERE "postId" = $1',
        [id],
      );
      for (let i = 0; i < updateBlogDto.blocks.length; i++) {
        const block = updateBlogDto.blocks[i];
        await this.databaseService.query(
          `INSERT INTO "BlogContentBlock" ("postId", type, "order", content, meta)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            id,
            block.type,
            i,
            JSON.stringify(block.content || {}),
            JSON.stringify(block.meta || {}),
          ],
        );
      }
    }

    // Update SEO meta
    if (updateBlogDto.seoMeta !== undefined) {
      const existingSeo = await this.databaseService.query(
        'SELECT id FROM "BlogSeoMeta" WHERE "postId" = $1',
        [id],
      );
      if (existingSeo.length > 0) {
        await this.databaseService.query(
          `UPDATE "BlogSeoMeta" SET "metaTitle" = $2, "metaDescription" = $3, "ogTitle" = $4, "ogDescription" = $5, "ogImage" = $6, "twitterCard" = $7, "canonicalUrl" = $8, "noIndex" = $9, "noFollow" = $10, "schemaType" = $11, "customJsonLd" = $12 WHERE "postId" = $1`,
          [
            id,
            updateBlogDto.seoMeta.metaTitle || null,
            updateBlogDto.seoMeta.metaDescription || null,
            updateBlogDto.seoMeta.ogTitle || null,
            updateBlogDto.seoMeta.ogDescription || null,
            updateBlogDto.seoMeta.ogImage || null,
            updateBlogDto.seoMeta.twitterCard || 'summary_large_image',
            updateBlogDto.seoMeta.canonicalUrl || null,
            updateBlogDto.seoMeta.noIndex || false,
            updateBlogDto.seoMeta.noFollow || false,
            updateBlogDto.seoMeta.schemaType || 'BlogPosting',
            updateBlogDto.seoMeta.customJsonLd
              ? JSON.stringify(updateBlogDto.seoMeta.customJsonLd)
              : null,
          ],
        );
      } else {
        await this.databaseService.query(
          `INSERT INTO "BlogSeoMeta" ("postId", "metaTitle", "metaDescription", "ogTitle", "ogDescription", "ogImage", "twitterCard", "canonicalUrl", "noIndex", "noFollow", "schemaType", "customJsonLd")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            id,
            updateBlogDto.seoMeta.metaTitle || null,
            updateBlogDto.seoMeta.metaDescription || null,
            updateBlogDto.seoMeta.ogTitle || null,
            updateBlogDto.seoMeta.ogDescription || null,
            updateBlogDto.seoMeta.ogImage || null,
            updateBlogDto.seoMeta.twitterCard || 'summary_large_image',
            updateBlogDto.seoMeta.canonicalUrl || null,
            updateBlogDto.seoMeta.noIndex || false,
            updateBlogDto.seoMeta.noFollow || false,
            updateBlogDto.seoMeta.schemaType || 'BlogPosting',
            updateBlogDto.seoMeta.customJsonLd
              ? JSON.stringify(updateBlogDto.seoMeta.customJsonLd)
              : null,
          ],
        );
      }
    }

    // Update design
    if (updateBlogDto.design !== undefined) {
      const existingDesign = await this.databaseService.query(
        'SELECT id FROM "BlogDesign" WHERE "postId" = $1',
        [id],
      );
      if (existingDesign.length > 0) {
        await this.databaseService.query(
          `UPDATE "BlogDesign" SET template = $2, "fontFamily" = $3, "fontSize" = $4, "colorScheme" = $5, "columnCount" = $6, "customCss" = $7 WHERE "postId" = $1`,
          [
            id,
            updateBlogDto.design.template || 'single-column',
            updateBlogDto.design.fontFamily || null,
            updateBlogDto.design.fontSize || null,
            updateBlogDto.design.colorScheme || null,
            updateBlogDto.design.columnCount || 1,
            updateBlogDto.design.customCss || null,
          ],
        );
      } else {
        await this.databaseService.query(
          `INSERT INTO "BlogDesign" ("postId", template, "fontFamily", "fontSize", "colorScheme", "columnCount", "customCss")
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            id,
            updateBlogDto.design.template || 'single-column',
            updateBlogDto.design.fontFamily || null,
            updateBlogDto.design.fontSize || null,
            updateBlogDto.design.colorScheme || null,
            updateBlogDto.design.columnCount || 1,
            updateBlogDto.design.customCss || null,
          ],
        );
      }
    }

    // Update categories
    if (updateBlogDto.categories !== undefined) {
      await this.databaseService.query(
        'DELETE FROM "BlogPostCategory" WHERE "postId" = $1',
        [id],
      );
      const siteId = 'main_website';
      for (const catName of updateBlogDto.categories) {
        let cat = await this.databaseService.query(
          'SELECT id FROM "BlogCategory" WHERE name = $1 AND "siteId" = $2',
          [catName, siteId],
        );
        if (cat.length === 0) {
          const catSlug = this.generateSlug(catName);
          const catResult = await this.databaseService.query(
            `INSERT INTO "BlogCategory" (name, slug, "siteId") VALUES ($1, $2, $3) RETURNING id`,
            [catName, catSlug, siteId],
          );
          cat = catResult;
        }
        await this.databaseService.query(
          `INSERT INTO "BlogPostCategory" ("postId", "categoryId") VALUES ($1, $2)`,
          [id, cat[0].id],
        );
      }
    }

    // Update tags
    if (updateBlogDto.tags !== undefined) {
      await this.databaseService.query(
        'DELETE FROM "BlogPostTag" WHERE "postId" = $1',
        [id],
      );
      const siteId = 'main_website';
      for (const tagName of updateBlogDto.tags) {
        let tag = await this.databaseService.query(
          'SELECT id FROM "BlogTag" WHERE name = $1 AND "siteId" = $2',
          [tagName, siteId],
        );
        if (tag.length === 0) {
          const tagSlug = this.generateSlug(tagName);
          const tagResult = await this.databaseService.query(
            `INSERT INTO "BlogTag" (name, slug, "siteId") VALUES ($1, $2, $3) RETURNING id`,
            [tagName, tagSlug, siteId],
          );
          tag = tagResult;
        }
        await this.databaseService.query(
          `INSERT INTO "BlogPostTag" ("postId", "tagId") VALUES ($1, $2)`,
          [id, tag[0].id],
        );
      }
    }

    return this.findOne(id);
  }

  async remove(id: string): Promise<{ deleted: boolean }> {
    await this.findOne(id);
    await this.databaseService.query('DELETE FROM "BlogPost" WHERE id = $1', [
      id,
    ]);
    return { deleted: true };
  }

  async publish(id: string): Promise<any> {
    const post = await this.findOne(id);

    await this.databaseService.query(
      `UPDATE "BlogPost" SET status = $1, "publishedAt" = $2, "updatedAt" = $2 WHERE id = $3`,
      ['published', new Date(), id],
    );

    const publishedPost = await this.findOne(id);

    // Fire publish webhook so the social team can schedule cross-posts
    await this.webhookService.firePublishWebhook({
      postId: publishedPost.id,
      slug: publishedPost.slug,
      title: publishedPost.title,
      siteId: publishedPost.siteId,
      publishedAt: publishedPost.publishedAt
        ? new Date(publishedPost.publishedAt).toISOString()
        : new Date().toISOString(),
      url: `${process.env.NEXT_PUBLIC_SITE_URL || ''}/blog/${publishedPost.slug}`,
    });

    return publishedPost;
  }
}
