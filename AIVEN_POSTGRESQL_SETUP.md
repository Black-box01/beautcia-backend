# Aiven PostgreSQL Setup Guide

This guide explains how to set up Aiven PostgreSQL for the Beautcia backend application.

## Prerequisites

1. An Aiven account (sign up at https://aiven.io/)
2. Node.js and npm installed
3. PostgreSQL client tools (psql or pgAdmin)

## Setting up Aiven PostgreSQL

### 1. Create an Aiven PostgreSQL Service

1. Log in to your Aiven console
2. Click "Create Service"
3. Select "PostgreSQL" as the service type
4. Choose your cloud provider and region
5. Select an appropriate plan (Startup plans work for development)
6. Give your service a name (e.g., "beautcia-dev")
7. Click "Create Service"

### 2. Configure Connection Settings

Once your service is ready:

1. Go to your service overview page
2. Note the following connection details:
   - Hostname
   - Port
   - Database name (usually "defaultdb")
   - Username (usually "avnadmin")
   - Password

### 3. Update Environment Variables

In your `.env` file, update the DATABASE_URL with your Aiven connection string:

```
DATABASE_URL="postgresql://avnadmin:YOUR_PASSWORD@YOUR_HOSTNAME:YOUR_PORT/defaultdb?sslmode=require"
```

Example:
```
DATABASE_URL="postgresql://avnadmin:mypassword@pg-1234567890.aivencloud.com:12345/defaultdb?sslmode=require"
```

### 4. Test Connection

Test your connection using psql:
```bash
psql "postgresql://avnadmin:YOUR_PASSWORD@YOUR_HOSTNAME:YOUR_PORT/defaultdb?sslmode=require"
```

### 5. Initialize Database Schema

Run the Prisma migration to set up your database schema:
```bash
npm run init-db
```

Or manually:
```bash
npx prisma migrate dev --name init
```

## Connection String Parameters

The connection string includes several important parameters:

- `sslmode=require`: Ensures SSL encryption for the connection
- `schema=public`: Specifies the database schema to use

## Troubleshooting

### Common Issues

1. **Connection refused**: Check that your Aiven service is running and that you're using the correct hostname and port.

2. **Authentication failed**: Verify your username and password are correct.

3. **SSL connection issues**: Ensure `sslmode=require` is included in your connection string.

4. **Firewall issues**: Aiven services are accessible from anywhere by default, but you can configure IP filters in the Aiven console if needed.

### Environment-specific Configuration

For different environments, use environment-specific `.env` files:
- `.env.development` for local development
- `.env.staging` for staging environment
- `.env.production` for production environment

## Security Best Practices

1. Never commit actual database credentials to version control
2. Use environment variables for configuration
3. Rotate passwords regularly through the Aiven console
4. Use the principle of least privilege for database users
5. Enable encryption at rest in Aiven (enabled by default for most plans)

## Backup and Recovery

Aiven automatically backs up your PostgreSQL database. You can:
1. Configure backup retention periods in the Aiven console
2. Perform manual backups when needed
3. Restore from backups through the Aiven service management interface

## Monitoring

Aiven provides built-in monitoring for your PostgreSQL service:
1. View metrics like CPU usage, memory usage, and disk space
2. Set up alerts for critical metrics
3. Access logs for troubleshooting

For more information, refer to the [Aiven PostgreSQL documentation](https://aiven.io/docs/products/postgresql).