import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CreateTestimonialDto } from './dto/create-testimonial.dto';
import { UpdateTestimonialDto } from './dto/update-testimonial.dto';

@Injectable()
export class TestimonialsService {
  private readonly logger = new Logger(TestimonialsService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  async findAll(siteId = 'main_website', activeOnly = false): Promise<any[]> {
    if (activeOnly) {
      return this.databaseService.query(
        'SELECT * FROM "Testimonial" WHERE "siteId" = $1 AND "isActive" = true ORDER BY "order" ASC, "createdAt" DESC',
        [siteId],
      );
    }
    return this.databaseService.query(
      'SELECT * FROM "Testimonial" WHERE "siteId" = $1 ORDER BY "order" ASC, "createdAt" DESC',
      [siteId],
    );
  }

  async findOne(id: string): Promise<any> {
    const results = await this.databaseService.query(
      'SELECT * FROM "Testimonial" WHERE id = $1',
      [id],
    );
    if (results.length === 0) {
      throw new NotFoundException('Testimonial not found');
    }
    return results[0];
  }

  async create(createTestimonialDto: CreateTestimonialDto): Promise<any> {
    const result = await this.databaseService.query(
      `INSERT INTO "Testimonial" ("siteId", name, role, avatar, rating, quote, "isActive", "order")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        createTestimonialDto.siteId || 'main_website',
        createTestimonialDto.name,
        createTestimonialDto.role,
        createTestimonialDto.avatar || null,
        createTestimonialDto.rating ?? 5,
        createTestimonialDto.quote,
        createTestimonialDto.isActive ?? true,
        createTestimonialDto.order ?? 0,
      ],
    );
    return result[0];
  }

  async update(
    id: string,
    updateTestimonialDto: UpdateTestimonialDto,
  ): Promise<any> {
    await this.findOne(id);

    const updates: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (updateTestimonialDto.name !== undefined) {
      updates.push(`name = $${paramIndex++}`);
      params.push(updateTestimonialDto.name);
    }

    if (updateTestimonialDto.role !== undefined) {
      updates.push(`role = $${paramIndex++}`);
      params.push(updateTestimonialDto.role);
    }

    if (updateTestimonialDto.avatar !== undefined) {
      updates.push(`avatar = $${paramIndex++}`);
      params.push(updateTestimonialDto.avatar);
    }

    if (updateTestimonialDto.rating !== undefined) {
      updates.push(`rating = $${paramIndex++}`);
      params.push(updateTestimonialDto.rating);
    }

    if (updateTestimonialDto.quote !== undefined) {
      updates.push(`quote = $${paramIndex++}`);
      params.push(updateTestimonialDto.quote);
    }

    if (updateTestimonialDto.isActive !== undefined) {
      updates.push(`"isActive" = $${paramIndex++}`);
      params.push(updateTestimonialDto.isActive);
    }

    if (updateTestimonialDto.order !== undefined) {
      updates.push(`"order" = $${paramIndex++}`);
      params.push(updateTestimonialDto.order);
    }

    if (updates.length === 0) {
      return this.findOne(id);
    }

    params.push(id);
    const result = await this.databaseService.query(
      `UPDATE "Testimonial" SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
      params,
    );
    return result[0];
  }

  async remove(id: string): Promise<{ deleted: boolean }> {
    await this.findOne(id);
    await this.databaseService.query(
      'DELETE FROM "Testimonial" WHERE id = $1',
      [id],
    );
    return { deleted: true };
  }
}
