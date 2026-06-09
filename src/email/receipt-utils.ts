/**
 * Generate a unique receipt number for booking payments
 * Format: BTA-YYYYMMDD-XXXXX
 * Example: BTA-20260608-00125
 */
export function generateReceiptNumber(bookingId: string, date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const random = String(Math.floor(Math.random() * 99999)).padStart(5, '0');
  
  return `BTA-${year}${month}${day}-${random}`;
}

/**
 * Generate a transaction ID for payment tracking
 * Format: TXN-XXXXXXXX (first 8 chars of booking ID in uppercase)
 */
export function generateTransactionId(bookingId: string): string {
  return `TXN-${bookingId.slice(0, 8).toUpperCase()}`;
}
