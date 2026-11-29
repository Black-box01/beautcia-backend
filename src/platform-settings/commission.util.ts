export const DEFAULT_COMPANY_PROFIT_PERCENTAGE = 10;

export function normalizeCompanyProfitPercentage(value: unknown): number {
  const percentage =
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value;

  if (
    typeof percentage !== 'number' ||
    !Number.isFinite(percentage) ||
    percentage < 0 ||
    percentage > 100
  ) {
    throw new RangeError('Company profit percentage must be between 0 and 100');
  }

  const normalized = Math.round((percentage + Number.EPSILON) * 100) / 100;
  if (Math.abs(percentage - normalized) > 1e-9) {
    throw new RangeError(
      'Company profit percentage can have at most 2 decimal places',
    );
  }

  return normalized;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError('Money amount must be a finite non-negative number');
  }
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateCommission(
  servicePrice: number,
  platformFeeRate: number,
): number {
  const price = roundMoney(servicePrice);
  const rate = normalizeCompanyProfitPercentage(platformFeeRate);
  return roundMoney((price * rate) / 100);
}

export function calculateSettlement(
  servicePrice: number,
  platformFeeRate: number,
  completedPaidBookingCount: number,
): {
  platformFeeAmount: number;
  businessPaymentAmount: number;
  isFreeBooking: boolean;
} {
  const price = roundMoney(servicePrice);
  const isFreeBooking = completedPaidBookingCount < 3;
  const platformFeeAmount = isFreeBooking
    ? 0
    : calculateCommission(price, platformFeeRate);

  return {
    platformFeeAmount,
    businessPaymentAmount: roundMoney(price - platformFeeAmount),
    isFreeBooking,
  };
}

export function calculateCancellation(
  servicePrice: number,
  platformFeeRate: number,
): { cancellationFee: number; refundAmount: number } {
  const price = roundMoney(servicePrice);
  const cancellationFee = calculateCommission(price, platformFeeRate);
  return {
    cancellationFee,
    refundAmount: roundMoney(price - cancellationFee),
  };
}

export function getEffectivePlatformFeeRate(
  bookingRate: unknown,
  configuredRate: number,
): number {
  return normalizeCompanyProfitPercentage(
    bookingRate === null || bookingRate === undefined
      ? configuredRate
      : bookingRate,
  );
}

export function getBookingSettlementPrice(booking: {
  paymentChannel?: unknown;
  servicePrice?: unknown;
  serviceHomeServicePrice?: unknown;
  serviceOnSitePrice?: unknown;
  notes?: string | null;
}): number {
  if (booking.paymentChannel === 'flutterwave') {
    if (booking.servicePrice === null || booking.servicePrice === undefined) {
      throw new RangeError('Booking has no stored service price');
    }
    return roundMoney(Number(booking.servicePrice));
  }
  return getBookingServicePrice(booking);
}

export function getBookingServicePrice(booking: {
  servicePrice?: unknown;
  serviceHomeServicePrice?: unknown;
  serviceOnSitePrice?: unknown;
  notes?: string | null;
}): number {
  const notes = (booking.notes || '').toLowerCase();
  const homePrice = booking.serviceHomeServicePrice;
  const onSitePrice = booking.serviceOnSitePrice;

  if (
    (notes.includes('home') || notes.includes('location preference: home')) &&
    homePrice !== null &&
    homePrice !== undefined
  ) {
    return roundMoney(Number(homePrice));
  }

  if (
    (notes.includes('on-site') ||
      notes.includes('onsite') ||
      notes.includes('office') ||
      notes.includes('location preference: office')) &&
    onSitePrice !== null &&
    onSitePrice !== undefined
  ) {
    return roundMoney(Number(onSitePrice));
  }

  if (booking.servicePrice === null || booking.servicePrice === undefined) {
    throw new RangeError('Booking has no stored service price');
  }
  return roundMoney(Number(booking.servicePrice));
}
