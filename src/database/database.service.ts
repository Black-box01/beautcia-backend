import { neon, neonConfig } from '@neondatabase/serverless';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class DatabaseService {
    private readonly sql: any;
    private readonly isNeon: boolean;
    private readonly logger = new Logger(DatabaseService.name);

    constructor(private configService: ConfigService) {
        const databaseUrl = this.configService.get('DATABASE_URL');
        this.logger.log(`Database URL configured: ${!!databaseUrl}`);
        this.logger.log(`Database URL value: ${databaseUrl?.substring(0, 50)}...`);
        
        // Check if we're using Neon (PostgreSQL) or SQLite
        this.isNeon = databaseUrl?.includes('neon') || databaseUrl?.includes('postgresql');
        this.logger.log(`Using Neon database: ${this.isNeon}`);
        
        if (this.isNeon && databaseUrl) {
            // Configure neon for better transaction support
            neonConfig.fetchConnectionCache = true;
            try {
                this.sql = neon(databaseUrl);
                this.logger.log('Neon database connection initialized successfully');
            } catch (error) {
                this.logger.error('Failed to initialize Neon database connection', error);
                throw error;
            }
        } else {
            // For SQLite, we'll use a different approach
            this.sql = null;
            this.logger.warn('SQLite database support not fully implemented');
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
        this.logger.log(`Executing database query: ${query.substring(0, 100)}...`);
        this.logger.log(`With parameters: ${JSON.stringify(params)}`);
        try {
            if (this.isNeon) {
                const result = await this.sql(query, params);
                this.logger.log(`Query executed successfully, rows returned: ${result.length}`);
                return result;
            } else {
                // For SQLite, we would need to implement a different approach
                // For now, let's throw an error indicating SQLite is not fully implemented
                throw new Error('SQLite database support not fully implemented');
            }
        } catch (error) {
            this.logger.error('Database query error:', error);
            this.logger.error('Error details:', {
                message: error.message,
                stack: error.stack,
                name: error.name
            });
            throw error;
        }
    }
    
    // Transaction support for Neon
    async beginTransaction(): Promise<void> {
        if (this.isNeon) {
            await this.query('BEGIN');
        } else {
            throw new Error('Transactions not supported for SQLite');
        }
    }
    
    async commitTransaction(): Promise<void> {
        if (this.isNeon) {
            await this.query('COMMIT');
        } else {
            throw new Error('Transactions not supported for SQLite');
        }
    }
    
    async rollbackTransaction(): Promise<void> {
        if (this.isNeon) {
            await this.query('ROLLBACK');
        } else {
            throw new Error('Transactions not supported for SQLite');
        }
    }
}