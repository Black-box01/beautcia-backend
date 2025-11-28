import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ExpressAdapter } from '@nestjs/platform-express';
import express from 'express';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// Create a cached instance of the NestJS app for Vercel
let cachedApp: any = null;

async function getOrCreateApp() {
  if (!cachedApp) {
    try {
      const expressApp = express();
      const app = await NestFactory.create(
        AppModule,
        new ExpressAdapter(expressApp),
      );
      
      // Enable CORS so the Expo app (running on a different origin/device) can reach this API
      app.enableCors({
        origin: true,
        credentials: true,
      });

      // Enable shutdown hooks for scheduled tasks
      app.enableShutdownHooks();
      
      await app.init();
      cachedApp = expressApp;
      console.log('NestJS app initialized successfully');
    } catch (error) {
      console.error('Error initializing NestJS app:', error);
      throw error;
    }
  }
  return cachedApp;
}

// Vercel serverless function handler
export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    console.log('Received request:', req.method, req.url);
    const app = await getOrCreateApp();
    app(req, res);
  } catch (error) {
    console.error('Error in Vercel handler:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
}