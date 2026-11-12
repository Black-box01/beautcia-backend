import { Injectable } from '@nestjs/common';
import {
  v2 as cloudinary,
  UploadApiResponse,
  DeleteApiResponse,
} from 'cloudinary';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as https from 'https';
import { promisify } from 'util';

@Injectable()
export class CloudinaryService {
  constructor(private configService: ConfigService) {
    cloudinary.config({
      cloud_name: this.configService.get('CLOUDINARY_CLOUD_NAME'),
      api_key: this.configService.get('CLOUDINARY_API_KEY'),
      api_secret: this.configService.get('CLOUDINARY_API_SECRET'),
    });
  }

  async uploadImage(
    file: any,
    resourceType: 'image' | 'video' | 'raw' = 'image',
  ): Promise<{ url: string; public_id: string }> {
    return new Promise((resolve, reject) => {
      try {
        // Check if file is null or undefined
        if (!file) {
          reject(new Error('No file provided for upload'));
          return;
        }

        // Check if file is a string URL (existing image)
        if (typeof file === 'string' && file.startsWith('http')) {
          // Return the existing URL directly
          resolve({
            url: file,
            public_id: '',
          });
        }
        // Check if file is a string URI (mobile app URI)
        else if (
          typeof file === 'string' &&
          (file.startsWith('file://') || file.startsWith('/'))
        ) {
          // For URI uploads, we need to download the file first and then upload it
          this.downloadAndUploadFromUri(file, resourceType)
            .then(resolve)
            .catch(reject);
        }
        // Check if file has buffer property (multipart upload)
        else if (file.buffer) {
          cloudinary.uploader
            .upload_stream(
              { folder: 'beautcia', resource_type: resourceType },
              (error, result) => {
                if (error) {
                  reject(error);
                } else if (result) {
                  resolve({
                    url: result.secure_url,
                    public_id: result.public_id,
                  });
                } else {
                  reject(new Error('Upload failed'));
                }
              },
            )
            .end(file.buffer);
        }
        // Check if file has path property (local file upload)
        else if (file.path) {
          cloudinary.uploader.upload(
            file.path,
            { folder: 'beautcia', resource_type: resourceType },
            (error, result) => {
              if (error) {
                reject(error);
              } else if (result) {
                resolve({
                  url: result.secure_url,
                  public_id: result.public_id,
                });
              } else {
                reject(new Error('Upload failed'));
              }
            },
          );
        }
        // Check if file has uri property (mobile app URI upload)
        else if (file.uri) {
          // For URI uploads, we need to download the file first and then upload it
          this.downloadAndUploadFromUri(file.uri, resourceType)
            .then(resolve)
            .catch(reject);
        }
        // Unsupported file format
        else {
          reject(
            new Error(
              'Unsupported file format. File must be a URL string, have buffer, path, or uri property.',
            ),
          );
        }
      } catch (error) {
        console.log('Error in uploadImage:', error);
        reject(error);
      }
    });
  }

  private async downloadAndUploadFromUri(
    uri: string,
    resourceType: 'image' | 'video' | 'raw' = 'image',
  ): Promise<{ url: string; public_id: string }> {
    return new Promise((resolve, reject) => {
      const options = { folder: 'beautcia', resource_type: resourceType };
      // Handle different URI types
      if (uri.startsWith('file://')) {
        // Local file URI - remove file:// prefix and upload directly
        const filePath = uri.substring(7); // Remove 'file://' prefix
        cloudinary.uploader.upload(filePath, options, (error, result) => {
          if (error) {
            reject(error);
          } else if (result) {
            resolve({
              url: result.secure_url,
              public_id: result.public_id,
            });
          } else {
            reject(new Error('Upload failed'));
          }
        });
      } else if (uri.startsWith('http')) {
        // Remote URL - download first then upload
        this.downloadUriAsBuffer(uri)
          .then((buffer) => {
            cloudinary.uploader
              .upload_stream(options, (error, result) => {
                if (error) {
                  reject(error);
                } else if (result) {
                  resolve({
                    url: result.secure_url,
                    public_id: result.public_id,
                  });
                } else {
                  reject(new Error('Upload failed'));
                }
              })
              .end(buffer);
          })
          .catch(reject);
      } else {
        // Assume it's a local file path
        cloudinary.uploader.upload(uri, options, (error, result) => {
          if (error) {
            reject(error);
          } else if (result) {
            resolve({
              url: result.secure_url,
              public_id: result.public_id,
            });
          } else {
            reject(new Error('Upload failed'));
          }
        });
      }
    });
  }

  private async downloadUriAsBuffer(uri: string): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      https
        .get(uri, (response) => {
          const chunks: any[] = [];
          response.on('data', (chunk) => {
            chunks.push(chunk);
          });
          response.on('end', () => {
            resolve(Buffer.concat(chunks));
          });
        })
        .on('error', (error) => {
          reject(error);
        });
    });
  }

  async deleteImage(publicId: string) {
    return new Promise((resolve, reject) => {
      cloudinary.uploader.destroy(publicId, (error, result) => {
        if (error) {
          reject(error);
        } else {
          resolve(result);
        }
      });
    });
  }
}
