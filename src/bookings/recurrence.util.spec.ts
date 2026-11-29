import { BadRequestException } from '@nestjs/common';
import {
  normalizeCustomRecurrencePattern,
  normalizeRecurrence,
  normalizeRecurrenceInterval,
} from './recurrence.util';

describe('recurrence normalization', () => {
  it.each([
    ['3days', '3days'],
    ['weekly', 'weekly'],
    ['two-weeks', 'two-weeks'],
    ['monthly', 'monthly'],
    ['custom', 'custom'],
    ['daily', '3days'],
    ['biweekly', 'two-weeks'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeRecurrenceInterval(input)).toBe(expected);
  });

  it('rejects unsupported intervals', () => {
    expect(() => normalizeRecurrenceInterval('fortnightly')).toThrow(
      BadRequestException,
    );
  });

  it.each([
    ['every 2 days', 'every 2 days'],
    ['EVERY 3 WEEKS', 'every 3 weeks'],
    ['every 1 month', 'every 1 month'],
  ])('normalizes the fixed custom pattern %s', (input, expected) => {
    expect(normalizeCustomRecurrencePattern(input)).toBe(expected);
  });

  it.each(['2-3 days', 'every 0 days', 'every 2 days or weekly']) (
    'rejects the ambiguous or invalid custom pattern %s',
    (input) => {
      expect(() => normalizeCustomRecurrencePattern(input)).toThrow(
        BadRequestException,
      );
    },
  );

  it('allows an occurrence on the inclusive recurrence end date', () => {
    const appointmentDate = new Date('2026-12-31T10:00:00.000Z');
    const recurrence = normalizeRecurrence({
      isRecurring: true,
      recurrenceInterval: 'monthly',
      recurrenceEndDate: appointmentDate,
      appointmentDate,
    });

    expect(recurrence.recurrenceEndDate).toEqual(appointmentDate);
  });

  it('rejects an end date before the occurrence', () => {
    expect(() =>
      normalizeRecurrence({
        isRecurring: true,
        recurrenceInterval: 'weekly',
        recurrenceEndDate: '2026-12-30T10:00:00.000Z',
        appointmentDate: '2026-12-31T10:00:00.000Z',
      }),
    ).toThrow(BadRequestException);
  });

  it('clears recurrence metadata for a one-off booking', () => {
    expect(
      normalizeRecurrence({
        isRecurring: false,
        recurrenceInterval: 'weekly',
        recurrencePattern: 'every 2 days',
      }),
    ).toEqual({
      isRecurring: false,
      recurrenceInterval: null,
      recurrenceEndDate: null,
      recurrencePattern: null,
    });
  });
});
