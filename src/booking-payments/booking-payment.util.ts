import {
  calculateCommission,
  roundMoney,
} from '../platform-settings/commission.util';

export const INSTALLMENT_PLANS = [25, 50, 100] as const;
export type InstallmentPlan = (typeof INSTALLMENT_PLANS)[number];

export interface InstallmentSettlement {
  platformFeeAmount: number;
  grossWalletCredit: number;
  walletCredit: number;
  debtOffset: number;
  feeShortfall: number;
  feeDebtBalance: number;
  isFreeBooking: boolean;
}

export interface UpfrontCancellation {
  cancellationFee: number;
  refundAmount: number;
}

export interface PostServiceRefund {
  approvedRefundAmount: number;
  gatewayRefundAmount: number;
  directRefundAmount: number;
  refundDebtAmount: number;
}

export function normalizeInstallmentPlan(value: unknown): InstallmentPlan {
  const plan = Number(value);
  if (!INSTALLMENT_PLANS.includes(plan as InstallmentPlan)) {
    throw new RangeError('Payment plan must be 25, 50, or 100');
  }
  return plan as InstallmentPlan;
}

/**
 * Allocate one checkout-level upfront target without losing or creating cents.
 * Each booking is floored to a cent, then remaining cents go to the largest
 * fractional remainders. The input order is the stable tie-breaker.
 */
export function allocateUpfrontAmounts(
  prices: number[],
  planPercentage: unknown,
): number[] {
  const plan = normalizeInstallmentPlan(planPercentage);
  const priceCents = prices.map((price) => Math.round(roundMoney(price) * 100));

  if (priceCents.some((cents) => !Number.isSafeInteger(cents) || cents < 0)) {
    throw new RangeError('Booking prices must be finite non-negative amounts');
  }

  const totalCents = priceCents.reduce((sum, cents) => sum + cents, 0);
  const targetCents = Math.round((totalCents * plan) / 100);
  const allocations = priceCents.map((cents) => {
    const exact = (cents * plan) / 100;
    return {
      cents: Math.floor(exact),
      remainder: exact - Math.floor(exact),
    };
  });
  const allocatedCents = allocations.reduce(
    (sum, allocation) => sum + allocation.cents,
    0,
  );
  let remainingCents = targetCents - allocatedCents;

  const remainderOrder = allocations
    .map((allocation, index) => ({ ...allocation, index }))
    .sort(
      (left, right) =>
        right.remainder - left.remainder || left.index - right.index,
    );

  for (const allocation of remainderOrder) {
    if (remainingCents <= 0) break;
    allocations[allocation.index].cents += 1;
    remainingCents -= 1;
  }

  if (remainingCents !== 0) {
    throw new RangeError('Unable to allocate checkout upfront amount exactly');
  }

  return allocations.map((allocation) => allocation.cents / 100);
}

export function calculateInstallmentSettlement(
  totalAmount: number,
  upfrontAmount: number,
  platformFeeRate: number,
  completedPaidBookingCount: number,
  existingFeeDebt = 0,
): InstallmentSettlement {
  const total = roundMoney(totalAmount);
  const upfront = roundMoney(upfrontAmount);
  const debtBefore = roundMoney(existingFeeDebt);

  if (upfront > total) {
    throw new RangeError('Upfront amount cannot exceed the booking total');
  }

  const isFreeBooking = completedPaidBookingCount < 3;
  const platformFeeAmount = isFreeBooking
    ? 0
    : calculateCommission(total, platformFeeRate);
  const grossWalletCredit = roundMoney(
    Math.max(upfront - platformFeeAmount, 0),
  );
  const debtOffset = roundMoney(Math.min(grossWalletCredit, debtBefore));
  const walletCredit = roundMoney(grossWalletCredit - debtOffset);
  const feeShortfall = roundMoney(Math.max(platformFeeAmount - upfront, 0));
  const feeDebtBalance = roundMoney(debtBefore - debtOffset + feeShortfall);

  return {
    platformFeeAmount,
    grossWalletCredit,
    walletCredit,
    debtOffset,
    feeShortfall,
    feeDebtBalance,
    isFreeBooking,
  };
}

export function calculateUpfrontCancellation(
  totalAmount: number,
  upfrontAmount: number,
  platformFeeRate: number,
  feeWaived = false,
): UpfrontCancellation {
  const total = roundMoney(totalAmount);
  const upfront = roundMoney(upfrontAmount);
  if (upfront > total) {
    throw new RangeError('Upfront amount cannot exceed the booking total');
  }

  const fullFee = calculateCommission(total, platformFeeRate);
  const cancellationFee = feeWaived
    ? 0
    : roundMoney(Math.min(fullFee, upfront));
  return {
    cancellationFee,
    refundAmount: roundMoney(upfront - cancellationFee),
  };
}

export function calculatePostServiceRefund(
  totalAmount: number,
  upfrontAmount: number,
  platformFeeAmount: number,
  actualWalletReversal: number,
): PostServiceRefund {
  const total = roundMoney(totalAmount);
  const upfront = roundMoney(upfrontAmount);
  const fee = roundMoney(platformFeeAmount);
  const reversal = roundMoney(actualWalletReversal);
  if (upfront > total || fee > total || reversal > total) {
    throw new RangeError('Refund inputs exceed the booking total');
  }

  const approvedRefundAmount = roundMoney(total - fee);
  const gatewayRefundAmount = roundMoney(
    Math.min(upfront, approvedRefundAmount),
  );
  const directRefundAmount = roundMoney(
    approvedRefundAmount - gatewayRefundAmount,
  );
  const refundDebtAmount = roundMoney(
    Math.max(gatewayRefundAmount - reversal, 0),
  );

  return {
    approvedRefundAmount,
    gatewayRefundAmount,
    directRefundAmount,
    refundDebtAmount,
  };
}

export function calculateAvailableWithdrawal(
  walletBalance: number,
  feeDebtBalance: number,
): number {
  return roundMoney(
    Math.max(roundMoney(walletBalance) - roundMoney(feeDebtBalance), 0),
  );
}
