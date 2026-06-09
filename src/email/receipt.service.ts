import { Injectable, Logger } from '@nestjs/common';
import * as puppeteer from 'puppeteer-core';

@Injectable()
export class ReceiptService {
  private readonly logger = new Logger(ReceiptService.name);

  /**
   * Generate receipt image from HTML
   * Returns PNG buffer or null if generation fails
   */
  async generateReceiptImage(html: string): Promise<Buffer | null> {
    try {
      this.logger.log('Generating receipt image...');
      
      const browser = await puppeteer.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
        ],
      });

      const page = await browser.newPage();
      
      // Set viewport for A4-like dimensions
      await page.setViewport({ width: 1200, height: 1600 });
      
      // Set HTML content
      await page.setContent(html, { 
        waitUntil: 'load',
        timeout: 10000,
      });

      // Wait for fonts to load
      await page.evaluateHandle('document.fonts.ready');
      
      // Additional wait for rendering
      await new Promise(resolve => setTimeout(resolve, 500));

      // Screenshot as PNG
      const imageBuffer = await page.screenshot({
        type: 'png',
        fullPage: true,
        omitBackground: false,
      });

      await browser.close();

      this.logger.log(`Receipt image generated successfully (${imageBuffer.length} bytes)`);
      return Buffer.from(imageBuffer);
    } catch (error) {
      this.logger.error('Failed to generate receipt image:', error.message);
      this.logger.error(error.stack);
      return null;
    }
  }

  /**
   * Generate receipt PDF from HTML
   * Returns PDF buffer or null if generation fails
   */
  async generateReceiptPDF(html: string): Promise<Buffer | null> {
    try {
      this.logger.log('Generating receipt PDF...');
      
      const browser = await puppeteer.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
        ],
      });

      const page = await browser.newPage();
      
      await page.setContent(html, { 
        waitUntil: 'load',
        timeout: 10000,
      });

      await page.evaluateHandle('document.fonts.ready');

      // Generate PDF
      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: {
          top: '20mm',
          right: '20mm',
          bottom: '20mm',
          left: '20mm',
        },
      });

      await browser.close();

      this.logger.log(`Receipt PDF generated successfully (${pdfBuffer.length} bytes)`);
      return Buffer.from(pdfBuffer);
    } catch (error) {
      this.logger.error('Failed to generate receipt PDF:', error.message);
      this.logger.error(error.stack);
      return null;
    }
  }
}
