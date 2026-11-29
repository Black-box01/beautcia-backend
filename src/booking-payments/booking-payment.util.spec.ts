import {
  allocateUpfrontAmounts,
  calculateAvailableWithdrawal,
  calculateInstallmentSettlement,
  calculatePostServiceRefund,
  calculateUpfrontCancellation,
  normalizeInstallmentPlan,
} from './booking-payment.util';

describe('booking payment utilities', () => {
  it.each([25, 50, 100])('accepts the %s percent plan', (plan) => {
    expect(normalizeInstallmentPlan(plan)).toBe(plan);
  });

  it.each([0, 24, 26, 51, 101, 'invalid'])(
    'rejects invalid plan %s',
    (plan) => {
      expect(() => normalizeInstallmentPlan(plan)).toThrow(RangeError);
    },
  );

  it('allocates each supported plan exactly', () => {
    expect(allocateUpfrontAmounts([1000], 25)).toEqual([250]);
    expect(allocateUpfrontAmounts([1000], 50)).toEqual([500]);
    expect(allocateUpfrontAmounts([1000], 100)).toEqual([1000]);
  });

  it('distributes rounding remainders without losing cents', () => {
    const prices = [0.03, 0.03, 0.03];
    const result = allocateUpfrontAmounts(prices, 50);
    expect(result).toEqual([0.02, 0.02, 0.01]);
    expect(result.reduce((sum, amount) => sum + amount, 0)).toBe(0.05);
  });

  it('credits upfront minus the full fee and records direct money separately', () => {
    const result = calculateInstallmentSettlement(1000, 250, 10, 3);
    expect(result).toEqual({
      platformFeeAmount: 100,
      grossWalletCredit: 150,
      walletCredit: 150,
      debtOffset: 0,
      feeShortfall: 0,
      feeDebtBalance: 0,
      isFreeBooking: false,
    });
  });

  it('preserves the first-three booking waiver', () => {
    const result = calculateInstallmentSettlement(1000, 250, 10, 2);
    expect(result.platformFeeAmount).toBe(0);
    expect(result.walletCredit).toBe(250);
    expect(result.isFreeBooking).toBe(true);
  });

  it('records fee shortfall and offsets it from future credits', () => {
    const shortfall = calculateInstallmentSettlement(1000, 250, 60, 3);
    expect(shortfall.walletCredit).toBe(0);
    expect(shortfall.feeShortfall).toBe(350);
    expect(shortfall.feeDebtBalance).toBe(350);

    const next = calculateInstallmentSettlement(
      1000,
      1000,
      10,
      4,
      shortfall.feeDebtBalance,
    );
    expect(next.grossWalletCredit).toBe(900);
    expect(next.debtOffset).toBe(350);
    expect(next.walletCredit).toBe(550);
    expect(next.feeDebtBalance).toBe(0);
  });

  it('caps a pre-completion cancellation fee at the upfront amount', () => {
    expect(calculateUpfrontCancellation(1000, 250, 60)).toEqual({
      cancellationFee: 250,
      refundAmount: 0,
    });
    expect(calculateUpfrontCancellation(1000, 250, 10)).toEqual({
      cancellationFee: 100,
      refundAmount: 150,
    });
    expect(calculateUpfrontCancellation(1000, 250, 10, true)).toEqual({
      cancellationFee: 0,
      refundAmount: 250,
    });
  });

  it('splits a post-service refund between gateway and business', () => {
    expect(calculatePostServiceRefund(1000, 250, 100, 150)).toEqual({
      approvedRefundAmount: 900,
      gatewayRefundAmount: 250,
      directRefundAmount: 650,
      refundDebtAmount: 100,
    });
  });

  it('calculates direct refund and funding debt when the fee is high', () => {
    expect(calculatePostServiceRefund(100, 25, 25, 0)).toEqual({
      approvedRefundAmount: 75,
      gatewayRefundAmount: 25,
      directRefundAmount: 50,
      refundDebtAmount: 25,
    });
  });

  it('calculates debt-adjusted withdrawable funds', () => {
    expect(calculateAvailableWithdrawal(100, 35)).toBe(65);
    expect(calculateAvailableWithdrawal(20, 35)).toBe(0);
  });
});
