import { Injectable } from '@nestjs/common';
import { DatabaseService } from './database/database.service';

@Injectable()
export class AppService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getHello(): Promise<string> {
    try {
      const result = await this.databaseService.query('SELECT 1 as connected');
      return result[0].connected === 1
        ? 'Hello World! Database connected.'
        : 'Hello World! Database disconnected.';
    } catch (error) {
      return `Hello World! Database error: ${error.message}`;
    }
  }
}
