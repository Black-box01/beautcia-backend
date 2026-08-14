import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CreateBlogDto } from './dto/create-blog.dto';
import { UpdateBlogDto } from './dto/update-blog.dto';

@Injectable()
export class BlogService {
  private readonly logger = new Logger(BlogService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  private generateSlug(title: string): string {
    return title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .substring(0, 100);
  }

  async findAll(siteId = 'main_website', status?: string): Promise<any[]> {
    let query = 'SELECT * FROM "BlogPost" WHERE "siteId" = $1 ORDER BY "createdAt" DESC';
    const params: any[] = [siteId];

    if (status) {
      query = 'SELECT * FROM "BlogPost" WHERE "siteId" = $1 AND status = $2 ORDER BY "createdAt" DESC';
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
    return results[0];
  }

  async findBySlug(slug: string): Promise<any> {
    const results = await this.databaseService.query(
      'SELECT * FROM "BlogPost" WHERE slug = $1',
      [slug],
    );
    if (results.length === 0) {
      throw new NotFoundException('Blog post not found');
    }
    return results[0];
  }

  async create(createBlogDto: CreateBlogDto): Promise<any> {
    let slug = this.generateSlug(createBlogDto.title);
    
    // Check if slug exists and make it unique
    const existing = await this.databaseService.query(
      'SELECT id FROM "BlogPost" WHERE slug = $1',
      [slug],
    );
    if (existing.length > 0) {
      slug = `${slug}-${Date.now()}`;
    }

    const publishedAt = createBlogDto.publishedAt 
      ? new Date(createBlogDto.publishedAt) 
      : (createBlogDto.status === 'published' ? new Date() : null);

    const result = await this.databaseService.query(
      `INSERT INTO "BlogPost" ("siteId", slug, title, summary, content, image, author, status, "publishedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        createBlogDto.siteId || 'main_website',
        slug,
        createBlogDto.title,
        createBlogDto.summary,
        createBlogDto.content,
        createBlogDto.image || null,
        createBlogDto.author || 'Beautcia',
        createBlogDto.status || 'draft',
        publishedAt,
      ],
    );

    return result[0];
  }

  async update(id: string, updateBlogDto: UpdateBlogDto): Promise<any> {
    // Check if blog post exists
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
      // Auto-generate slug from new title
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

      // Set publishedAt if status changed to published
      if (updateBlogDto.status === 'published') {
        updates.push(`"publishedAt" = $${paramIndex++}`);
        params.push(new Date());
      }
    }

    if (updateBlogDto.publishedAt !== undefined) {
      updates.push(`"publishedAt" = $${paramIndex++}`);
      params.push(new Date(updateBlogDto.publishedAt));
    }

    if (updates.length === 0) {
      return this.findOne(id);
    }

    params.push(id);
    const result = await this.databaseService.query(
      `UPDATE "BlogPost" SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
      params,
    );

    return result[0];
  }

  async remove(id: string): Promise<{ deleted: boolean }> {
    await this.findOne(id);
    await this.databaseService.query('DELETE FROM "BlogPost" WHERE id = $1', [id]);
    return { deleted: true };
  }
}
