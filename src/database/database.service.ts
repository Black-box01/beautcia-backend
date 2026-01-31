import { neon, neonConfig } from '@neondatabase/serverless';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';

@Injectable()
export class DatabaseService {
    private readonly sql: any;
    private readonly pool: Pool | null;
    private readonly isNeon: boolean;
    private readonly isPostgres: boolean;
    private readonly logger = new Logger(DatabaseService.name);

    constructor(private configService: ConfigService) {
        const databaseUrl = this.configService.get('DATABASE_URL');
        this.logger.log(`Database URL configured: ${!!databaseUrl}`);
        this.logger.log(`Database URL value: ${databaseUrl?.substring(0, 50)}...`);
        
        // Check if we're using Neon (PostgreSQL) or standard PostgreSQL
        this.isNeon = databaseUrl?.includes('neon');
        this.isPostgres = databaseUrl?.includes('postgres') || databaseUrl?.includes('postgresql');
        
        this.logger.log(`Using Neon database: ${this.isNeon}`);
        this.logger.log(`Using Postgres database: ${this.isPostgres}`);
        
        if (this.isNeon && databaseUrl) {
            // Configure neon for better transaction support
            neonConfig.fetchConnectionCache = true;
            try {
                this.sql = neon(databaseUrl);
                this.pool = null;
                this.logger.log('Neon database connection initialized successfully');
            } catch (error) {
                this.logger.error('Failed to initialize Neon database connection', error);
                throw error;
            }
        } else if (this.isPostgres && databaseUrl) {
            // Standard Postgres connection
            try {
                this.pool = new Pool({
                    connectionString: databaseUrl,
                });
                this.sql = null;
                this.logger.log('Postgres database pool initialized successfully');
            } catch (error) {
                this.logger.error('Failed to initialize Postgres database pool', error);
                throw error;
            }
        } else {
            // For SQLite, we'll use a different approach
            this.sql = null;
            this.pool = null;
            this.logger.warn('SQLite database support not fully implemented');
        }
    }
    
    async getData() {
        if (this.isNeon) {
            const data = await this.sql`SELECT 1`;
            return data;
        } else if (this.isPostgres && this.pool) {
            const result = await this.pool.query('SELECT 1');
            return result.rows;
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
            } else if (this.isPostgres && this.pool) {
                // Convert $1, $2 syntax to Postgres format if needed (pg supports it natively)
                const result = await this.pool.query(query, params);
                this.logger.log(`Query executed successfully, rows returned: ${result.rowCount}`);
                return result.rows;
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