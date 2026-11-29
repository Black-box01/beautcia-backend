import { IsString, IsOptional, IsDateString } from 'class-validator';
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
  @IsDateString()
  newDate?: string; // New appointment date/time for rescheduling

  @IsOptional()
  @IsString()
  rescheduleReason?: string; // Optional reason for rescheduling
}
