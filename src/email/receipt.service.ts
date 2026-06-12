import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class ReceiptService {
  private readonly logger = new Logger(ReceiptService.name);

  /**
   * Generate receipt image from HTML
   * For Vercel serverless: Always returns null
   * The beautiful HTML email receipt is sent directly
   */
  async generateReceiptImage(html: string): Promise<Buffer | null> {
    this.logger.log('Using HTML email receipt (Vercel-compatible)');
    return null;
  }

  /**
   * Generate receipt PDF from HTML
   * Not implemented for Vercel serverless
   */
  async generateReceiptPDF(html: string): Promise<Buffer | null> {
    this.logger.log('PDF generation not available in Vercel serverless');
    return null;
  }
}
