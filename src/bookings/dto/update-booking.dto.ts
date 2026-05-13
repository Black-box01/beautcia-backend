import { IsString, IsOptional, IsBoolean, IsDateString } from 'class-validator';
import { PartialType } from '@nestjs/mapped-types';
import { CreateBookingDto } from './create-booking.dto';

export class UpdateBookingDto extends PartialType(CreateBookingDto) {
  @IsOptional()
  @IsString()
  status?: 'pending' | 'confirmed' | 'cancelled' | 'completed';

  @IsOptional()
  @IsString()
  reason?: string; // Reason for declining/cancelling

  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean;

  @IsOptional()
  @IsString()
  recurrenceInterval?: string; // daily, weekly, monthly, custom

  @IsOptional()
  @IsDateString()
  recurrenceEndDate?: string; // When to stop recurring

  @IsOptional()
  @IsString()
  recurrencePattern?: string; // For custom patterns like every 2-3 days

  @IsOptional()
  @IsDateString()
  newDate?: string; // New appointment date/time for rescheduling

  @IsOptional()
  @IsString()
  rescheduleReason?: string; // Optional reason for rescheduling
}
