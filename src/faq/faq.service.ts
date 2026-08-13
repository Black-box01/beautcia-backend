import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CreateFaqDto } from './dto/create-faq.dto';
import { UpdateFaqDto } from './dto/update-faq.dto';

@Injectable()
export class FaqService {
  private readonly logger = new Logger(FaqService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  async findAll(): Promise<any[]> {
    return this.databaseService.query(
      'SELECT * FROM "FAQ" ORDER BY "order" ASC, "createdAt" ASC',
    );
  }

  async findOne(id: string): Promise<any> {
    const results = await this.databaseService.query(
      'SELECT * FROM "FAQ" WHERE id = $1',
      [id],
    );
    if (results.length === 0) {
      throw new NotFoundException('FAQ not found');
    }
    return results[0];
  }

  async create(createFaqDto: CreateFaqDto): Promise<any> {
    const result = await this.databaseService.query(
      `INSERT INTO "FAQ" (question, answer, "order", "isActive")
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [
        createFaqDto.question,
        createFaqDto.answer,
        createFaqDto.order ?? 0,
        createFaqDto.isActive ?? true,
      ],
    );
    return result[0];
  }

  async update(id: string, updateFaqDto: UpdateFaqDto): Promise<any> {
    await this.findOne(id);

    const updates: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (updateFaqDto.question !== undefined) {
      updates.push(`question = $${paramIndex++}`);
      params.push(updateFaqDto.question);
    }

    if (updateFaqDto.answer !== undefined) {
      updates.push(`answer = $${paramIndex++}`);
      params.push(updateFaqDto.answer);
    }

    if (updateFaqDto.order !== undefined) {
      updates.push(`"order" = $${paramIndex++}`);
      params.push(updateFaqDto.order);
    }

    if (updateFaqDto.isActive !== undefined) {
      updates.push(`"isActive" = $${paramIndex++}`);
      params.push(updateFaqDto.isActive);
    }

    if (updates.length === 0) {
      return this.findOne(id);
    }

    params.push(id);
    const result = await this.databaseService.query(
      `UPDATE "FAQ" SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
      params,
    );
    return result[0];
  }

  async remove(id: string): Promise<{ deleted: boolean }> {
    await this.findOne(id);
    await this.databaseService.query('DELETE FROM "FAQ" WHERE id = $1', [id]);
    return { deleted: true };
  }
}
