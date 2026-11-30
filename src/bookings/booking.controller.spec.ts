import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { DatabaseService } from '../database/database.service';
import { BookingController } from './booking.controller';
import { BookingService } from './booking.service';
import { ReschedulingService } from './rescheduling.service';

describe('BookingController recurring routes', () => {
  let app: INestApplication;
  let bookingService: {
    getRecurringRequests: jest.Mock;
    getPendingRecurringRequests: jest.Mock;
    findOne: jest.Mock;
  };

  beforeEach(async () => {
    bookingService = {
      getRecurringRequests: jest.fn().mockResolvedValue([]),
      getPendingRecurringRequests: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue({ id: 'booking_1' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [BookingController],
      providers: [
        { provide: BookingService, useValue: bookingService },
        { provide: DatabaseService, useValue: { query: jest.fn() } },
        { provide: ReschedulingService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const req = context.switchToHttp().getRequest<{
            user?: { userId: string; role: string };
          }>();
          req.user = { userId: 'client_1', role: 'client' };
          return true;
        },
      })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('matches recurring-requests before the booking :id route', async () => {
    await request(app.getHttpServer())
      .get('/bookings/recurring-requests')
      .expect(200)
      .expect([]);

    expect(bookingService.getRecurringRequests).toHaveBeenCalledWith(
      'client_1',
    );
    expect(bookingService.findOne).not.toHaveBeenCalled();
  });

  it('matches recurring-requests/pending before the booking :id route', async () => {
    await request(app.getHttpServer())
      .get('/bookings/recurring-requests/pending')
      .expect(200)
      .expect([]);

    expect(bookingService.getPendingRecurringRequests).toHaveBeenCalledWith(
      'client_1',
    );
    expect(bookingService.findOne).not.toHaveBeenCalled();
  });

  it('still resolves a concrete booking id through the :id route', async () => {
    await request(app.getHttpServer())
      .get('/bookings/booking_1')
      .expect(200)
      .expect({ id: 'booking_1' });

    expect(bookingService.findOne).toHaveBeenCalledWith(
      'booking_1',
      'client_1',
      'client',
    );
  });
});
