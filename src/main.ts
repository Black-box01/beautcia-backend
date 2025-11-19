import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

// Vercel serverless function handler
export default async function handler(req: any, res: any) {
  const app = await NestFactory.create(AppModule);
  // Enable CORS so the Expo app (running on a different origin/device) can reach this API
  app.enableCors({
    origin: true,
    credentials: true,
  });

  // Enable shutdown hooks for scheduled tasks
  app.enableShutdownHooks();

  // Get the NestJS application instance
  const nestApp = app.getHttpAdapter().getInstance();
  
  // Handle the request
  nestApp(req, res);
}

// Traditional server bootstrap for local development
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Enable CORS so the Expo app (running on a different origin/device) can reach this API
  app.enableCors({
    origin: true,
    credentials: true,
  });

  // Enable shutdown hooks for scheduled tasks
  app.enableShutdownHooks();

  const port = process.env.PORT ?? 3001;
  // Bind to 0.0.0.0 so devices on the same LAN can reach the server (required for Expo Go on a physical device)
  const host = process.env.HOST ?? '0.0.0.0';
  await app.listen(port, host as any);
  console.log(`Server listening on http://${host}:${port}`);
}

// Only bootstrap the server if not running on Vercel
if (!process.env.VERCEL) {
  bootstrap();
}