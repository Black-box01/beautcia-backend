import { Injectable } from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class CloudinaryService {
  constructor() {}

  async uploadImage(file: any) {
    // Mock implementation for local storage
    // In a production environment, you would store the file and return its URL
    return {
      url: `http://localhost:3001/images/${file.originalname}`,
      public_id: file.originalname,
    };
  }

  async deleteImage(publicId: string) {
    // Mock implementation
    return { result: 'ok' };
  }
}