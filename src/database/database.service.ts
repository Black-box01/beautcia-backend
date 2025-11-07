import { neon } from '@neondatabase/serverless';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class DatabaseService {
    private readonly sql: any;

    constructor(private configService: ConfigService) {
        const databaseUrl = this.configService.get('DATABASE_URL');
        this.sql = neon(databaseUrl);
    }
    
    async getData() {
        const data = await this.sql`SELECT 1`;
        return data;
    }
    
    // Generic query method
    async query(query: string, params: any[] = []) {
        return await this.sql(query, params);
    }
}