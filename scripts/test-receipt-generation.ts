/**
 * Test script for receipt generation
 * Run: npx ts-node scripts/test-receipt-generation.ts
 */
import { ReceiptService } from '../src/email/receipt.service';
import { generateReceiptHTML, ReceiptData } from '../src/email/receipt-template';
import * as fs from 'fs';
import * as path from 'path';

async function test() {
  console.log('🧪 Testing receipt generation...\n');

  const receiptService = new ReceiptService();

  const testData: ReceiptData = {
    receiptNumber: 'BTA-20260608-00125',
    date: '08 June 2026',
    time: '01:58 PM',
    clientName: 'Chimaobi Lucky',
    clientEmail: 'chimaobilucky@gmail.com',
    businessName: 'Global Beauty',
    businessAddress: 'Port Harcourt, Rivers State',
    serviceName: 'Home Service Makeup',
    appointmentDate: '08 June 2026',
    appointmentTime: '01:58 PM',
    location: 'Port Harcourt, Rivers State',
    serviceAmount: 25000,
    bookingFee: 0,
    discount: 0,
    totalPaid: 25000,
    paymentMethod: 'Wallet Payment',
    paymentStatus: 'Paid',
    transactionId: 'TXN-87452691',
    paymentDate: '08 June 2026',
  };

  try {
    // Generate HTML
    console.log('📝 Generating receipt HTML...');
    const html = generateReceiptHTML(testData);
    console.log(`✅ HTML generated (${html.length} characters)\n`);

    // Generate image
    console.log('🖼️  Generating receipt image...');
    const imageBuffer = await receiptService.generateReceiptImage(html);

    if (imageBuffer) {
      // Save to file
      const outputPath = path.join(__dirname, '..', 'test-receipt.png');
      fs.writeFileSync(outputPath, imageBuffer);
      
      console.log(`✅ Image generated successfully!`);
      console.log(`📦 Size: ${(imageBuffer.length / 1024).toFixed(2)} KB`);
      console.log(`💾 Saved to: ${outputPath}\n`);
      console.log('✨ Test completed successfully!');
    } else {
      console.error('❌ Image generation failed (returned null)');
      console.log('💡 This is expected if puppeteer-core is not installed yet');
      console.log('💡 Run: npm install puppeteer-core');
    }
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error(error.stack);
  }
}

test().catch(console.error);
