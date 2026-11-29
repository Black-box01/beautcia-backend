export interface ReceiptData {
  receiptNumber: string;
  date: string;
  time: string;
  clientName: string;
  clientEmail: string;
  businessName: string;
  businessAddress: string;
  serviceName: string;
  appointmentDate: string;
  appointmentTime: string;
  location: string;
  serviceAmount: number;
  bookingFee: number;
  discount: number;
  totalPaid: number;
  paymentMethod: string;
  paymentStatus: string;
  transactionId: string;
  paymentDate: string;
}

export function generateReceiptHTML(data: ReceiptData): string {
  const logoUrl =
    process.env.RECEIPT_LOGO_URL ||
    'https://beautcia-backend.vercel.app/logo.png';

  const formatCurrency = (amount: number): string => {
    return `₦${amount.toLocaleString('en-NG')}`;
  };

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Beautcia Receipt</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');
    
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    
    body {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      background-color: #F9F2F5;
      padding: 40px 20px;
      color: #1A1A1A;
    }
    
    .receipt-card {
      max-width: 800px;
      margin: 0 auto;
      background: #FFFFFF;
      border-radius: 20px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05);
      padding: 40px;
    }
    
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 30px;
    }
    
    .brand-section {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    
    .logo {
      width: 60px;
      height: 60px;
    }
    
    .brand-name {
      font-size: 36px;
      font-weight: 700;
      color: #FF3B8D;
      letter-spacing: 2px;
      line-height: 1;
    }
    
    .tagline {
      font-size: 14px;
      color: #666;
      margin-top: 4px;
    }
    
    .receipt-title-section {
      text-align: right;
    }
    
    .receipt-title {
      font-size: 42px;
      font-weight: 800;
      color: #000;
      line-height: 1;
    }
    
    .receipt-subtitle {
      font-size: 14px;
      color: #777;
      margin-top: 8px;
    }
    
    .meta-card {
      background: #FFF7FA;
      border: 1px solid #F6D8E5;
      border-radius: 12px;
      padding: 20px;
      display: flex;
      justify-content: space-between;
      margin-bottom: 30px;
    }
    
    .meta-item {
      flex: 1;
      text-align: center;
    }
    
    .meta-item:not(:last-child) {
      border-right: 1px solid #F6D8E5;
    }
    
    .meta-icon {
      color: #FF3B8D;
      font-size: 24px;
      margin-bottom: 8px;
    }
    
    .meta-label {
      font-size: 12px;
      color: #999;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: 4px;
    }
    
    .meta-value {
      font-size: 16px;
      font-weight: 600;
      color: #1A1A1A;
    }
    
    .billing-section {
      display: flex;
      gap: 30px;
      margin-bottom: 30px;
    }
    
    .billing-column {
      flex: 1;
      padding: 20px;
      background: #FAFAFA;
      border-radius: 12px;
    }
    
    .billing-column:not(:last-child) {
      border-right: 1px solid #EEE;
    }
    
    .billing-title {
      font-size: 12px;
      color: #FF3B8D;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-bottom: 16px;
    }
    
    .billing-icon {
      font-size: 20px;
      margin-bottom: 8px;
    }
    
    .billing-name {
      font-size: 18px;
      font-weight: 600;
      color: #1A1A1A;
      margin-bottom: 4px;
    }
    
    .billing-role {
      font-size: 13px;
      color: #666;
      margin-bottom: 8px;
    }
    
    .billing-detail {
      font-size: 13px;
      color: #888;
    }
    
    .details-card {
      border: 1px solid #EEE;
      border-radius: 14px;
      padding: 24px;
      margin-bottom: 24px;
    }
    
    .details-header {
      color: #FF3B8D;
      font-weight: 700;
      font-size: 16px;
      margin-bottom: 20px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    
    .detail-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 0;
      border-bottom: 1px dashed #EEE;
    }
    
    .detail-row:last-child {
      border-bottom: none;
    }
    
    .detail-label {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 14px;
      color: #666;
    }
    
    .detail-icon {
      color: #FF3B8D;
      font-size: 18px;
    }
    
    .detail-value {
      font-size: 14px;
      font-weight: 600;
      color: #1A1A1A;
    }
    
    .payment-summary {
      border: 1px solid #EEE;
      border-radius: 14px;
      padding: 24px;
      margin-bottom: 24px;
    }
    
    .payment-header {
      font-weight: 700;
      font-size: 16px;
      margin-bottom: 20px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    
    .payment-row {
      display: flex;
      justify-content: space-between;
      padding: 10px 0;
      font-size: 14px;
    }
    
    .payment-label {
      color: #666;
    }
    
    .payment-value {
      font-weight: 600;
      color: #1A1A1A;
    }
    
    .payment-divider {
      border-top: 2px solid #F5D0DE;
      margin: 16px 0;
    }
    
    .total-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 16px 0;
    }
    
    .total-label {
      font-size: 16px;
      font-weight: 700;
      color: #1A1A1A;
    }
    
    .total-value {
      font-size: 32px;
      font-weight: 700;
      color: #FF3B8D;
    }
    
    .transaction-bar {
      background: #FFF7FA;
      border-radius: 12px;
      padding: 20px;
      display: flex;
      justify-content: space-between;
      margin-bottom: 30px;
    }
    
    .transaction-item {
      flex: 1;
      text-align: center;
    }
    
    .transaction-item:not(:last-child) {
      border-right: 1px solid #F6D8E5;
    }
    
    .transaction-label {
      font-size: 11px;
      color: #999;
      text-transform: uppercase;
      margin-bottom: 6px;
    }
    
    .transaction-value {
      font-size: 13px;
      font-weight: 600;
      color: #1A1A1A;
    }
    
    .status-paid {
      color: #22C55E;
      font-weight: 700;
    }
    
    .thank-you-section {
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 24px 0;
      margin-bottom: 24px;
    }
    
    .heart-icon {
      width: 48px;
      height: 48px;
      background: #FFF7FA;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 24px;
    }
    
    .thank-you-text {
      flex: 1;
    }
    
    .thank-you-title {
      font-size: 16px;
      font-weight: 600;
      color: #1A1A1A;
      margin-bottom: 4px;
    }
    
    .thank-you-subtitle {
      font-size: 14px;
      color: #666;
    }
    
    .signature {
      font-size: 14px;
      color: #FF6CA8;
      font-style: italic;
      text-align: right;
    }
    
    .footer-bar {
      background: #FF3B8D;
      color: white;
      padding: 16px 24px;
      border-radius: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;
      font-size: 13px;
    }
    
    .footer-social {
      font-weight: 600;
    }
    
    .footer-email, .footer-website {
      opacity: 0.9;
    }
    
    .disclaimer {
      text-align: center;
      font-size: 12px;
      color: #888;
      padding: 16px 0;
    }
  </style>
</head>
<body>
  <div class="receipt-card">
    <!-- Header -->
    <div class="header">
      <div class="brand-section">
        <img src="${logoUrl}" alt="Beautcia Logo" class="logo" />
        <div>
          <div class="brand-name">BEAUTCIA</div>
          <div class="tagline">Book. Pay. Glow.</div>
        </div>
      </div>
      <div class="receipt-title-section">
        <div class="receipt-title">RECEIPT</div>
        <div class="receipt-subtitle">Thank you for choosing Beautcia.</div>
      </div>
    </div>

    <!-- Receipt Metadata -->
    <div class="meta-card">
      <div class="meta-item">
        <div class="meta-icon">🧾</div>
        <div class="meta-label">Receipt No</div>
        <div class="meta-value">${data.receiptNumber}</div>
      </div>
      <div class="meta-item">
        <div class="meta-icon">📅</div>
        <div class="meta-label">Date</div>
        <div class="meta-value">${data.date}</div>
      </div>
      <div class="meta-item">
        <div class="meta-icon">🕒</div>
        <div class="meta-label">Time</div>
        <div class="meta-value">${data.time}</div>
      </div>
    </div>

    <!-- Billing Section -->
    <div class="billing-section">
      <div class="billing-column">
        <div class="billing-title">Billed To</div>
        <div class="billing-icon">👤</div>
        <div class="billing-name">${data.clientName}</div>
        <div class="billing-role">Client</div>
        <div class="billing-detail">${data.clientEmail}</div>
      </div>
      <div class="billing-column">
        <div class="billing-title">Service Provider</div>
        <div class="billing-icon">🏪</div>
        <div class="billing-name">${data.businessName}</div>
        <div class="billing-role">Beauty Professional</div>
        <div class="billing-detail">${data.businessAddress}</div>
      </div>
    </div>

    <!-- Service & Appointment Details -->
    <div class="details-card">
      <div class="details-header">Service & Appointment Details</div>
      <div class="detail-row">
        <div class="detail-label">
          <span class="detail-icon">💇</span>
          Service
        </div>
        <div class="detail-value">${data.serviceName}</div>
      </div>
      <div class="detail-row">
        <div class="detail-label">
          <span class="detail-icon">📅</span>
          Appointment Date
        </div>
        <div class="detail-value">${data.appointmentDate}</div>
      </div>
      <div class="detail-row">
        <div class="detail-label">
          <span class="detail-icon">🕒</span>
          Appointment Time
        </div>
        <div class="detail-value">${data.appointmentTime}</div>
      </div>
      <div class="detail-row">
        <div class="detail-label">
          <span class="detail-icon">📍</span>
          Location
        </div>
        <div class="detail-value">${data.location}</div>
      </div>
    </div>

    <!-- Payment Summary -->
    <div class="payment-summary">
      <div class="payment-header">Payment Summary</div>
      <div class="payment-row">
        <div class="payment-label">Service Amount</div>
        <div class="payment-value">${formatCurrency(data.serviceAmount)}</div>
      </div>
      <div class="payment-row">
        <div class="payment-label">Booking Fee</div>
        <div class="payment-value">${formatCurrency(data.bookingFee)}</div>
      </div>
      <div class="payment-row">
        <div class="payment-label">Discount</div>
        <div class="payment-value">${formatCurrency(data.discount)}</div>
      </div>
      <div class="payment-divider"></div>
      <div class="total-row">
        <div class="total-label">Total Paid</div>
        <div class="total-value">${formatCurrency(data.totalPaid)}</div>
      </div>
    </div>

    <!-- Transaction Information -->
    <div class="transaction-bar">
      <div class="transaction-item">
        <div class="transaction-label">Payment Method</div>
        <div class="transaction-value">${data.paymentMethod}</div>
      </div>
      <div class="transaction-item">
        <div class="transaction-label">Status</div>
        <div class="transaction-value status-paid">${data.paymentStatus}</div>
      </div>
      <div class="transaction-item">
        <div class="transaction-label">Transaction ID</div>
        <div class="transaction-value">${data.transactionId}</div>
      </div>
      <div class="transaction-item">
        <div class="transaction-label">Payment Date</div>
        <div class="transaction-value">${data.paymentDate}</div>
      </div>
    </div>

    <!-- Thank You Section -->
    <div class="thank-you-section">
      <div class="heart-icon">❤️</div>
      <div class="thank-you-text">
        <div class="thank-you-title">Thank you for using Beautcia.</div>
        <div class="thank-you-subtitle">We look forward to serving you again!</div>
      </div>
    </div>
    <div class="signature">Team Beautcia</div>

    <!-- Footer Bar -->
    <div class="footer-bar">
      <div class="footer-social">Instagram  Facebook  TikTok @beautcia.app</div>
      <div class="footer-email">support@beautcia.com</div>
      <div class="footer-website">www.beautcia.com</div>
    </div>

    <!-- Disclaimer -->
    <div class="disclaimer">
      This is an electronically generated receipt and does not require a signature.
    </div>
  </div>
</body>
</html>
  `;
}
