import {
  calculateCancellation,
  calculateCommission,
  calculateSettlement,
  getBookingServicePrice,
  getEffectivePlatformFeeRate,
  normalizeCompanyProfitPercentage,
  roundMoney,
} from './commission.util';

describe('commission utilities', () => {
  it('validates and normalizes percentages to two decimal places', () => {
    expect(normalizeCompanyProfitPercentage('12.50')).toBe(12.5);
    expect(normalizeCompanyProfitPercentage(0)).toBe(0);
    expect(normalizeCompanyProfitPercentage(100)).toBe(100);
    expect(() => normalizeCompanyProfitPercentage(-1)).toThrow();
    expect(() => normalizeCompanyProfitPercentage(101)).toThrow();
    expect(() => normalizeCompanyProfitPercentage(12.345)).toThrow();
    expect(() => normalizeCompanyProfitPercentage(Number.NaN)).toThrow();
  });

  it('rounds the fee before calculating the business payout', () => {
    expect(calculateCommission(100.05, 10)).toBe(10.01);
    expect(calculateSettlement(100.05, 10, 3)).toEqual({
      platformFeeAmount: 10.01,
      businessPaymentAmount: 90.04,
      isFreeBooking: false,
    });
    expect(roundMoney(90.044)).toBe(90.04);
  });

  it('keeps the first three completed paid bookings commission-free', () => {
    expect(calculateSettlement(250, 17.5, 2)).toEqual({
      platformFeeAmount: 0,
      businessPaymentAmount: 250,
      isFreeBooking: true,
    });
    expect(calculateSettlement(250, 17.5, 3)).toEqual({
      platformFeeAmount: 43.75,
      businessPaymentAmount: 206.25,
      isFreeBooking: false,
    });
  });

  it('uses the snapshotted rate for cancellations without the payout waiver', () => {
    expect(getEffectivePlatformFeeRate(12.5, 20)).toBe(12.5);
    expect(getEffectivePlatformFeeRate(null, 20)).toBe(20);
    expect(calculateCancellation(80, 12.5)).toEqual({
      cancellationFee: 10,
      refundAmount: 70,
    });
  });

  it('uses stored location-specific booking prices', () => {
    expect(
      getBookingServicePrice({
        servicePrice: 100,
        serviceHomeServicePrice: 150,
        serviceOnSitePrice: 120,
        notes: 'Location preference: home',
      }),
    ).toBe(150);
    expect(
      getBookingServicePrice({
        servicePrice: 100,
        serviceOnSitePrice: 120,
        notes: 'Office service',
      }),
    ).toBe(120);
    expect(() => getBookingServicePrice({})).toThrow();
  });
});
