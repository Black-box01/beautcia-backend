<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

# Beautcia Backend

This is the backend for the Beautcia application, built with NestJS and Prisma.

## Recent Changes

- Added balance field to Business model (2025-11-05)
- Implemented Google and Apple OAuth authentication (2025-11-06)

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project Setup

This is the backend API for the Beautcia beauty service booking application. Follow these steps to set up the project:

1. Install dependencies
   ```bash
   npm install
   ```

2. Configure environment variables
   The project supports different environments:
   - For local development with SQLite: `npm run setup-env development`
   - For production with Aiven PostgreSQL: `npm run setup-env production`
   - For deployment with Neon PostgreSQL: `npm run setup-neon`
   
   This will create a `.env.local` file with the appropriate configuration:
   ```bash
   # For Aiven PostgreSQL
   npm run setup-env production
   # Edit .env.local with your actual values
   
   # For Neon PostgreSQL
   npm run setup-neon
   # Edit .env.local with your Neon connection string
   ```

3. Initialize the database
   ```bash
   npm run init-db
   ```

4. Verify the setup
   ```bash
   npm run setup
   npm run verify-schema
   ```

## Running the Application

```bash
# Development mode
npm run start:dev

# Production mode
npm run start:prod
```

The server will start on port 3001 by default.

## Project Structure

- `src/`: Main source code organized by feature modules
- `prisma/`: Database schema and migrations
- `scripts/`: Helper scripts for development
- `docs/`: Documentation files

## Available Scripts

- `npm run setup`: Verify environment configuration
- `npm run setup-env`: Set up environment for development or production
- `npm run setup-neon`: Set up environment for Neon PostgreSQL deployment
- `npm run init-db`: Initialize the database
- `npm run verify-schema`: Verify Prisma schema
- `npm run start:dev`: Start development server
- `npm run build`: Build for production
- `npm run test`: Run tests

For more detailed information about the project structure and development workflow, see [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md).

## Test

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Deployment with Neon PostgreSQL

This project is configured to work with Neon PostgreSQL, a serverless PostgreSQL platform.

### Setup Instructions

1. Create a Neon account at [neon.tech](https://neon.tech)
2. Create a new project and get your connection string
3. Run the Neon setup script:
   ```bash
   npm run setup-neon
   ```
4. Update the DATABASE_URL in `.env.local` with your Neon connection string
5. Generate the Prisma client:
   ```bash
   npx prisma generate
   ```
6. Run database migrations:
   ```bash
   npx prisma migrate deploy
   ```

### One-Step Deployment

For a streamlined deployment process, use the new deploy script:
   ```bash
   npm run deploy-neon
   ```

For detailed instructions, see [NEON_DEPLOYMENT_GUIDE.md](NEON_DEPLOYMENT_GUIDE.md) and [NEON_POSTGRESQL_SETUP.md](NEON_POSTGRESQL_SETUP.md).

## OAuth Authentication

This project now supports Google and Apple OAuth authentication for both clients and business users.

### Setup Instructions

1. Configure OAuth provider credentials in your environment variables:
   ```env
   # Google OAuth Configuration
   GOOGLE_CLIENT_ID=your_google_client_id
   GOOGLE_CLIENT_SECRET=your_google_client_secret
   GOOGLE_CALLBACK_URL=http://localhost:3000/auth/google/callback

   # Apple OAuth Configuration
   APPLE_CLIENT_ID=your_apple_client_id
   APPLE_TEAM_ID=your_apple_team_id
   APPLE_KEY_ID=your_apple_key_id
   APPLE_PRIVATE_KEY=your_apple_private_key
   APPLE_CALLBACK_URL=http://localhost:3000/auth/apple/callback

   # Frontend URL (for OAuth redirects)
   FRONTEND_URL=http://localhost:8081
   ```

2. Install OAuth dependencies:
   ```bash
   npm install passport passport-google-oauth20 passport-apple
   ```

3. Generate the Prisma client:
   ```bash
   npx prisma generate
   ```

4. Run database migrations:
   ```bash
   npx prisma migrate deploy
   ```

For detailed implementation information, see [OAUTH_IMPLEMENTATION.md](OAUTH_IMPLEMENTATION.md).

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Byterover Integration

This project is configured to work with Byterover, a knowledge management tool that helps store and retrieve information about your codebase.

### Configuration

Byterover is configured through the `.qoder/byterover.config.json` file, which defines:
- Project structure patterns
- Knowledge storage contexts
- Knowledge retrieval keywords

### Running the Demo

To see Byterover in action, run:

```bash
$ npm run byterover:demo
```

### Using Byterover

When working with this project in Qoder IDE:
1. Use `byterover-store-knowledge` to store important code patterns and decisions
2. Use `byterover-retrieve-knowledge` to retrieve relevant information when coding

This helps maintain institutional knowledge and makes it easier for new developers to understand the codebase.

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).