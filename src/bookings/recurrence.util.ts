import { BadRequestException } from '@nestjs/common';

export const RECURRENCE_INTERVALS = [
  '3days',
  'weekly',
  'two-weeks',
  'monthly',
  'custom',
] as const;

export type RecurrenceInterval = (typeof RECURRENCE_INTERVALS)[number];

export interface RecurrenceInput {
  isRecurring?: boolean | null;
  recurrenceInterval?: string | null;
  recurrenceEndDate?: string | Date | null;
  recurrencePattern?: string | null;
  appointmentDate?: string | Date | null;
}

export interface NormalizedRecurrence {
  isRecurring: boolean;
  recurrenceInterval: RecurrenceInterval | null;
  recurrenceEndDate: Date | null;
  recurrencePattern: string | null;
}

const INTERVAL_ALIASES: Record<string, RecurrenceInterval> = {
  daily: '3days',
  biweekly: 'two-weeks',
};

export function normalizeRecurrenceInterval(
  value?: string | null,
): RecurrenceInterval | null {
  const normalized = value?.trim().toLowerCase() || null;
  if (!normalized || normalized === 'none') return null;

  const canonical = INTERVAL_ALIASES[normalized] || normalized;
  if (!RECURRENCE_INTERVALS.includes(canonical as RecurrenceInterval)) {
    throw new BadRequestException(
      'Recurrence frequency must be 3 days, weekly, two weeks, monthly, or custom',
    );
  }
  return canonical as RecurrenceInterval;
}

export function normalizeCustomRecurrencePattern(
  value?: string | null,
): string {
  const normalized = value?.trim().toLowerCase().replace(/\s+/g, ' ') || '';
  const match = normalized.match(
    /^every\s+(\d+)\s+(day|days|week|weeks|month|months)$/,
  );
  if (!match) {
    throw new BadRequestException(
      'Use one fixed custom interval, such as every 2 days, every 3 weeks, or every 1 month',
    );
  }

  const amount = Number(match[1]);
  if (!Number.isSafeInteger(amount) || amount < 1) {
    throw new BadRequestException('Custom recurrence interval must be at least 1');
  }

  const unit = match[2].replace(/s$/, '');
  return `every ${amount} ${unit}${amount === 1 ? '' : 's'}`;
}

export function normalizeRecurrence(
  input: RecurrenceInput,
): NormalizedRecurrence {
  const isRecurring = Boolean(input.isRecurring);
  if (!isRecurring) {
    return {
      isRecurring: false,
      recurrenceInterval: null,
      recurrenceEndDate: null,
      recurrencePattern: null,
    };
  }

  const recurrenceInterval = normalizeRecurrenceInterval(
    input.recurrenceInterval,
  );
  if (!recurrenceInterval) {
    throw new BadRequestException('Choose a recurrence frequency');
  }

  let recurrenceEndDate: Date | null = null;
  if (input.recurrenceEndDate) {
    recurrenceEndDate =
      input.recurrenceEndDate instanceof Date
        ? new Date(input.recurrenceEndDate)
        : new Date(input.recurrenceEndDate);
    if (!Number.isFinite(recurrenceEndDate.getTime())) {
      throw new BadRequestException('Recurrence end date is invalid');
    }

    const appointmentDate = input.appointmentDate
      ? new Date(input.appointmentDate)
      : null;
    if (
      appointmentDate &&
      Number.isFinite(appointmentDate.getTime()) &&
      recurrenceEndDate.getTime() < appointmentDate.getTime()
    ) {
      throw new BadRequestException(
        'Recurrence end date must be on or after the first appointment',
      );
    }
  }

  return {
    isRecurring: true,
    recurrenceInterval,
    recurrenceEndDate,
    recurrencePattern:
      recurrenceInterval === 'custom'
        ? normalizeCustomRecurrencePattern(input.recurrencePattern)
        : null,
  };
}
