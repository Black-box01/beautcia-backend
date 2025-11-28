import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ExpressAdapter } from '@nestjs/platform-express';
import express from 'express';

export default async function handler(req: any, res: any) {
  // Simple test response
  if (req.url === '/test') {
    return res.status(200).json({ message: 'Vercel deployment is working!' });
  }
  
  // For all other routes, initialize the full app
  try {
    const expressApp = express();
    const app = await NestFactory.create(
      AppModule,
      new ExpressAdapter(expressApp),
    );
    
    // Enable CORS
    app.enableCors({
      origin: true,
      credentials: true,
    });

    await app.init();
    
    // Handle the request
    expressApp(req, res);
  } catch (error) {
    console.error('Error in Vercel handler:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}