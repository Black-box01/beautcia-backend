import { neon } from '@neondatabase/serverless';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class DatabaseService {
    private readonly sql: any;
    private readonly isNeon: boolean;

    constructor(private configService: ConfigService) {
        const databaseUrl = this.configService.get('DATABASE_URL');
        // Check if we're using Neon (PostgreSQL) or SQLite
        this.isNeon = databaseUrl?.includes('neon') || databaseUrl?.includes('postgresql');
        
        if (this.isNeon && databaseUrl) {
            this.sql = neon(databaseUrl);
        } else {
            // For SQLite, we'll use a different approach
            this.sql = null;
        }
    }
    
    async getData() {
        if (this.isNeon) {
            const data = await this.sql`SELECT 1`;
            return data;
        } else {
            // For SQLite, return a simple object
            return [{ '1': 1 }];
        }
    }
    
    // Generic query method
    async query(query: string, params: any[] = []): Promise<any[]> {
        console.log('Executing database query:', query);
        console.log('With parameters:', params);
        try {
            if (this.isNeon) {
                const result = await this.sql(query, params);
                console.log('Query result:', result);
                return result;
            } else {
                // For SQLite, we would need to implement a different approach
                // For now, let's throw an error indicating SQLite is not fully implemented
                throw new Error('SQLite database support not fully implemented');
            }
        } catch (error) {
            console.error('Database query error:', error);
            console.error('Error details:', {
                message: error.message,
                stack: error.stack,
                name: error.name
            });
            throw error;
        }
    }
}