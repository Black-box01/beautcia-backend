import { BadRequestException } from '@nestjs/common';
import { BookingService } from './booking.service';

describe('BookingService recurring lifecycle', () => {
  let service: BookingService;
  let databaseService: { query: jest.Mock };
  let bookingRefundService: { getCancellationQuote: jest.Mock };

  beforeEach(() => {
    databaseService = { query: jest.fn() };
    bookingRefundService = { getCancellationQuote: jest.fn() };
    service = new BookingService(
      databaseService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      bookingRefundService as any,
    );
  });

  it('lists recurring roots and generated occurrences for the client', async () => {
    const rows = [
      { id: 'root:booking_root', seriesId: 'booking_root', isRoot: true },
      { id: 'request:request_1', seriesId: 'booking_root', isRoot: false },
    ];
    databaseService.query.mockResolvedValue(rows);

    await expect(service.getRecurringRequests('client_1')).resolves.toEqual(rows);

    const query = databaseService.query.mock.calls[0][0];
    expect(query).toContain('WITH recurring_series AS');
    expect(query).toContain("'root:' || series.id AS id");
    expect(query).toContain("'request:' || request.id AS id");
    expect(query).toContain('b."clientId" = $1');
    expect(query).toContain('b."recurringRequestId" IS NULL');
    expect(query).toContain('LEFT JOIN LATERAL');
    expect(databaseService.query.mock.calls[0][1]).toEqual(['client_1']);
  });

  it('cancels a recurring series from its root booking id', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        {
          id: 'booking_root',
          clientId: 'client_1',
          isRecurring: true,
          recurringRequestId: null,
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ seriesStopped: true, requestId: null }]);

    await expect(
      service.cancelRecurringSeries('client_1', 'booking_root'),
    ).resolves.toEqual({
      success: true,
      action: 'cancel_series',
      cancelledBookingIds: [],
    });

    expect(databaseService.query.mock.calls[1][1]).toEqual(['booking_root']);
    expect(databaseService.query.mock.calls[2][1]).toEqual(['booking_root', []]);
    expect(databaseService.query).toHaveBeenCalledTimes(3);
  });

  it('rejects series cancellation for another client', async () => {
    databaseService.query.mockResolvedValueOnce([
      {
        id: 'booking_root',
        clientId: 'client_2',
        isRecurring: true,
        recurringRequestId: null,
      },
    ]);

    await expect(
      service.cancelRecurringSeries('client_1', 'booking_root'),
    ).rejects.toThrow('Unauthorized');
    expect(databaseService.query).toHaveBeenCalledTimes(1);
  });

  it('marks a paid recurring request confirmed when its booking is approved', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        {
          id: 'booking_1',
          clientId: 'client_1',
          checkoutClientId: 'client_1',
          checkoutStatus: 'paid',
          requestStatus: 'paid',
          status: 'pending',
          paymentStatus: 'held_in_escrow',
          recurringRequestId: 'request_1',
        },
      ])
      .mockResolvedValueOnce([{ id: 'booking_1' }]);
    jest.spyOn(service, 'findOne').mockResolvedValue({ id: 'booking_1' } as any);

    await service.approveRecurringRequest('client_1', 'request_1', 'checkout_1');

    const approval = databaseService.query.mock.calls[1][0];
    expect(approval).toContain('request_confirmed AS');
    expect(approval).toContain("SET status = 'confirmed'");
    expect(approval).toContain("AND status = 'paid'");
  });

  it('keeps repeated approval idempotent', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        {
          id: 'booking_1',
          clientId: 'client_1',
          checkoutClientId: 'client_1',
          checkoutStatus: 'paid',
          requestStatus: 'confirmed',
          status: 'confirmed',
        },
      ])
      .mockResolvedValueOnce([]);
    jest.spyOn(service, 'findOne').mockResolvedValue({ id: 'booking_1' } as any);

    await expect(
      service.approveRecurringRequest('client_1', 'request_1', 'checkout_1'),
    ).resolves.toMatchObject({ id: 'booking_1' });

    expect(databaseService.query.mock.calls[1][0]).toContain(
      "WHERE id = $1 AND status = 'paid'",
    );
  });

  it('treats a concurrent approval that already committed as idempotent', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        {
          id: 'booking_1',
          clientId: 'client_1',
          checkoutClientId: 'client_1',
          checkoutStatus: 'paid',
          requestStatus: 'paid',
          status: 'pending',
          paymentStatus: 'held_in_escrow',
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { bookingStatus: 'confirmed', requestStatus: 'confirmed' },
      ]);
    jest.spyOn(service, 'findOne').mockResolvedValue({ id: 'booking_1' } as any);

    await expect(
      service.approveRecurringRequest('client_1', 'request_1', 'checkout_1'),
    ).resolves.toMatchObject({ id: 'booking_1' });
    expect(databaseService.query.mock.calls[2][0]).toContain(
      'SELECT b.status AS "bookingStatus", r.status AS "requestStatus"',
    );
  });

  it('makes skip idempotent', async () => {
    databaseService.query.mockResolvedValue([
      {
        id: 'request_1',
        clientId: 'client_1',
        status: 'skipped',
        originalBookingId: 'booking_root',
      },
    ]);

    await expect(
      service.actionRecurringRequest('client_1', 'request_1', 'skip'),
    ).resolves.toEqual({ success: true, action: 'skip' });
    expect(databaseService.query).toHaveBeenCalledTimes(1);
  });

  it('uses the existing cancellation flow for paid future occurrences', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        {
          id: 'request_1',
          clientId: 'client_1',
          status: 'pending',
          originalBookingId: 'booking_root',
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'booking_future',
          requestId: 'request_paid',
          date: '2030-02-01T10:00:00.000Z',
          status: 'confirmed',
        },
      ])
      .mockResolvedValueOnce([
        {
          seriesStopped: true,
          requestId: 'request_paid',
          status: 'paid',
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'booking_future',
          requestId: 'request_paid',
          date: '2030-02-01T10:00:00.000Z',
          status: 'confirmed',
        },
      ])
      .mockResolvedValueOnce([]);
    bookingRefundService.getCancellationQuote.mockResolvedValue({ eligible: true });
    const cancelBooking = jest
      .spyOn(service, 'cancelBooking')
      .mockResolvedValue({ success: true } as any);

    const result = await service.actionRecurringRequest(
      'client_1',
      'request_1',
      'cancel_series',
    );

    expect(result).toEqual({
      success: true,
      action: 'cancel_series',
      cancelledBookingIds: ['booking_future'],
    });
    expect(databaseService.query.mock.calls[2][0]).toContain(
      '"recurrenceEndDate" = NOW()',
    );
    expect(databaseService.query.mock.calls[2][0]).toContain(
      'unexpected.id <> ALL($2::text[])',
    );
    expect(databaseService.query.mock.calls[2][1]).toEqual([
      'booking_root',
      ['request_paid'],
    ]);
    expect(databaseService.query.mock.calls[2][0]).toContain(
      "AND r.status = 'pending'",
    );
    expect(databaseService.query.mock.calls[3][0]).toContain(
      'WHERE r.id = ANY($1::text[])',
    );
    expect(cancelBooking).toHaveBeenCalledWith(
      'booking_future',
      'client_1',
      'client',
    );
    expect(databaseService.query.mock.calls[4][0]).toContain(
      "AND status IN ('paid', 'confirmed')",
    );
  });

  it('does not let historical paid occurrences block series cancellation', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        {
          id: 'request_1',
          clientId: 'client_1',
          status: 'pending',
          originalBookingId: 'booking_root',
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ seriesStopped: true, requestId: null }]);
    const cancelBooking = jest.spyOn(service, 'cancelBooking');

    await expect(
      service.actionRecurringRequest('client_1', 'request_1', 'cancel_series'),
    ).resolves.toEqual({
      success: true,
      action: 'cancel_series',
      cancelledBookingIds: [],
    });

    const stopStatement = databaseService.query.mock.calls[2][0];
    expect(stopStatement).toContain("r.status = 'pending'");
    expect(stopStatement).toContain("r.status IN ('paid', 'confirmed')");
    expect(stopStatement).toContain('b."recurringRequestId" = r.id');
    expect(stopStatement).toContain('AND b.date > NOW()');
    expect(stopStatement).toContain(
      "AND b.status NOT IN ('cancelled', 'rejected', 'expired', 'refunded', 'completed')",
    );
    expect(databaseService.query).toHaveBeenCalledTimes(3);
    expect(cancelBooking).not.toHaveBeenCalled();
  });

  it('does not stop the series when payment races past the cancellation preflight', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        {
          id: 'request_1',
          clientId: 'client_1',
          status: 'pending',
          originalBookingId: 'booking_root',
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ seriesStopped: false, requestId: null }]);
    const cancelBooking = jest.spyOn(service, 'cancelBooking');

    await expect(
      service.actionRecurringRequest('client_1', 'request_1', 'cancel_series'),
    ).rejects.toThrow('state changed during cancellation');
    expect(databaseService.query).toHaveBeenCalledTimes(3);
    expect(databaseService.query.mock.calls[2][1]).toEqual(['booking_root', []]);
    expect(cancelBooking).not.toHaveBeenCalled();
  });

  it('does not change the series when a paid occurrence cannot be cancelled', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        {
          id: 'request_1',
          clientId: 'client_1',
          status: 'pending',
          originalBookingId: 'booking_root',
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'booking_future',
          requestId: 'request_paid',
          date: '2030-02-01T10:00:00.000Z',
          status: 'confirmed',
        },
      ]);
    bookingRefundService.getCancellationQuote.mockResolvedValue({
      eligible: false,
      reason: 'Inside the non-refundable window',
    });
    const cancelBooking = jest.spyOn(service, 'cancelBooking');

    await expect(
      service.actionRecurringRequest('client_1', 'request_1', 'cancel_series'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(databaseService.query).toHaveBeenCalledTimes(2);
    expect(cancelBooking).not.toHaveBeenCalled();
  });
});

describe('BookingService appointment start enforcement', () => {
  let service: BookingService;
  let databaseService: { query: jest.Mock };
  let notificationService: { sendPushNotificationToUser: jest.Mock };

  const makeBooking = (overrides: Record<string, unknown> = {}) => ({
    id: 'booking_1',
    clientId: 'client_1',
    businessId: 'business_1',
    businessOwnerId: 'owner_1',
    staffId: null,
    serviceId: 'service_1',
    status: 'confirmed',
    paymentStatus: 'held_in_escrow',
    paymentChannel: 'legacy',
    checkoutId: null,
    appointmentCode: '123456',
    codeVerifiedAt: null,
    appointmentStartedAt: null,
    date: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    ...overrides,
  });

  beforeEach(() => {
    databaseService = { query: jest.fn() };
    notificationService = { sendPushNotificationToUser: jest.fn() };
    service = new BookingService(
      databaseService as any,
      {} as any,
      notificationService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
  });

  it('rejects a malformed booking code before querying the database', async () => {
    await expect(
      service.verifyAppointmentCode('booking_1', '12x456', 'owner_1'),
    ).rejects.toThrow('Appointment code must be 6 digits');
    expect(databaseService.query).not.toHaveBeenCalled();
  });

  it('rejects an invalid booking code without starting the appointment', async () => {
    databaseService.query
      .mockResolvedValueOnce([makeBooking()])
      .mockResolvedValueOnce([{ ownerId: 'owner_1' }]);

    await expect(
      service.verifyAppointmentCode('booking_1', '654321', 'owner_1'),
    ).rejects.toThrow('Invalid appointment code');
    expect(databaseService.query).toHaveBeenCalledTimes(2);
    expect(notificationService.sendPushNotificationToUser).not.toHaveBeenCalled();
  });

  it('allows only the business owner to verify the booking code', async () => {
    databaseService.query
      .mockResolvedValueOnce([makeBooking()])
      .mockResolvedValueOnce([{ ownerId: 'owner_1' }]);

    await expect(
      service.verifyAppointmentCode('booking_1', '123456', 'client_1'),
    ).rejects.toThrow('Only the business can verify this code');
    expect(databaseService.query).toHaveBeenCalledTimes(2);
  });

  it.each([
    'pending',
    'cancelled',
    'completed',
    'rejected',
    'expired',
    'awaiting_payment',
    'no-show',
  ])('does not start a booking with status %s', async (status) => {
    databaseService.query
      .mockResolvedValueOnce([makeBooking({ status })])
      .mockResolvedValueOnce([{ ownerId: 'owner_1' }]);

    await expect(
      service.verifyAppointmentCode('booking_1', '123456', 'owner_1'),
    ).rejects.toThrow('Only confirmed appointments can be started');
    expect(databaseService.query).toHaveBeenCalledTimes(2);
  });

  it('does not start a booking whose payment is not verified', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        makeBooking({ paymentStatus: 'awaiting_payment' }),
      ])
      .mockResolvedValueOnce([{ ownerId: 'owner_1' }]);

    await expect(
      service.verifyAppointmentCode('booking_1', '123456', 'owner_1'),
    ).rejects.toThrow('Appointment payment must be verified before starting');
    expect(databaseService.query).toHaveBeenCalledTimes(2);
  });

  it('does not start an appointment twice', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        makeBooking({ codeVerifiedAt: new Date().toISOString() }),
      ])
      .mockResolvedValueOnce([{ ownerId: 'owner_1' }]);

    await expect(
      service.verifyAppointmentCode('booking_1', '123456', 'owner_1'),
    ).rejects.toThrow('Appointment has already been started');
    expect(databaseService.query).toHaveBeenCalledTimes(2);
  });

  it('does not allow verification more than one hour before the appointment', async () => {
    databaseService.query
      .mockResolvedValueOnce([
        makeBooking({
          date: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        }),
      ])
      .mockResolvedValueOnce([{ ownerId: 'owner_1' }]);

    await expect(
      service.verifyAppointmentCode('booking_1', '123456', 'owner_1'),
    ).rejects.toThrow('Too early to start this appointment');
    expect(databaseService.query).toHaveBeenCalledTimes(2);
  });

  it('starts a confirmed appointment only after an atomic code verification', async () => {
    const booking = makeBooking();
    const startedAt = new Date().toISOString();
    databaseService.query
      .mockResolvedValueOnce([booking])
      .mockResolvedValueOnce([{ ownerId: 'owner_1' }])
      .mockResolvedValueOnce([
        {
          ...booking,
          status: 'in-progress',
          codeVerifiedAt: startedAt,
          appointmentStartedAt: startedAt,
        },
      ]);

    await expect(
      service.verifyAppointmentCode('booking_1', '123456', 'owner_1'),
    ).resolves.toEqual({
      success: true,
      message: 'Appointment started successfully',
      startedAt,
    });

    const mutation = databaseService.query.mock.calls[2];
    expect(mutation[0]).toContain("AND status = 'confirmed'");
    expect(mutation[0]).toContain('AND "appointmentCode" = $10');
    expect(mutation[0]).toContain('AND "codeVerifiedAt" IS NULL');
    expect(mutation[0]).toContain('AND "appointmentStartedAt" IS NULL');
    expect(mutation[0]).toContain("date <= NOW() + INTERVAL '1 hour'");
    expect(mutation[0]).toContain('AND "businessId" = $11');
    expect(mutation[0]).toContain('WHERE id = $11 AND "ownerId" = $12');
    expect(mutation[1].slice(-3)).toEqual([
      '123456',
      'business_1',
      'owner_1',
    ]);
    expect(notificationService.sendPushNotificationToUser).toHaveBeenCalledWith(
      'client_1',
      'Appointment Started',
      expect.any(String),
    );
  });

  it('does not notify the client when a concurrent start wins the race', async () => {
    databaseService.query
      .mockResolvedValueOnce([makeBooking()])
      .mockResolvedValueOnce([{ ownerId: 'owner_1' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          status: 'in-progress',
          codeVerifiedAt: new Date().toISOString(),
          appointmentStartedAt: new Date().toISOString(),
        },
      ]);

    await expect(
      service.verifyAppointmentCode('booking_1', '123456', 'owner_1'),
    ).rejects.toThrow('Appointment has already been started');
    expect(notificationService.sendPushNotificationToUser).not.toHaveBeenCalled();
  });

  it('rejects a generic booking update that tries to start without a code', async () => {
    databaseService.query.mockResolvedValueOnce([makeBooking()]);

    await expect(
      service.update(
        'booking_1',
        'owner_1',
        { status: 'in-progress' } as any,
        'business',
      ),
    ).rejects.toThrow(
      'Appointments can only be started by verifying the client booking code',
    );
    expect(databaseService.query).toHaveBeenCalledTimes(1);
  });

  it('does not let an admin bypass booking-code verification', async () => {
    databaseService.query.mockResolvedValueOnce([makeBooking()]);

    await expect(
      service.update(
        'booking_1',
        'admin_1',
        { status: 'in-progress' } as any,
        'admin',
      ),
    ).rejects.toThrow(
      'Appointments can only be started by verifying the client booking code',
    );
    expect(databaseService.query).toHaveBeenCalledTimes(1);
  });

  it('rejects a generic status update that tries to start without a code', async () => {
    databaseService.query.mockResolvedValueOnce([makeBooking()]);

    await expect(
      service.updateStatus(
        'booking_1',
        'owner_1',
        'in-progress',
        undefined,
        'business',
      ),
    ).rejects.toThrow(
      'Appointments can only be started by verifying the client booking code',
    );
    expect(databaseService.query).toHaveBeenCalledTimes(1);
  });

  it('keeps the appointment code in client detail responses', async () => {
    databaseService.query
      .mockResolvedValueOnce([makeBooking()])
      .mockResolvedValueOnce([{ id: 'client_1' }])
      .mockResolvedValueOnce([{ id: 'service_1' }])
      .mockResolvedValueOnce([{ id: 'business_1' }]);

    const result = await service.findOne('booking_1', 'client_1', 'client');

    expect(result.appointmentCode).toBe('123456');
  });

  it('removes the appointment code from vendor detail responses', async () => {
    databaseService.query
      .mockResolvedValueOnce([makeBooking()])
      .mockResolvedValueOnce([{ id: 'client_1' }])
      .mockResolvedValueOnce([{ id: 'service_1' }])
      .mockResolvedValueOnce([{ id: 'business_1' }]);

    const result = await service.findOne('booking_1', 'owner_1', 'business');

    expect(result).not.toHaveProperty('appointmentCode');
  });

  it('removes appointment codes from vendor booking lists', async () => {
    databaseService.query
      .mockResolvedValueOnce([makeBooking()])
      .mockResolvedValueOnce([{ id: 'business_1' }])
      .mockResolvedValueOnce([]);

    const result = await service.findAllForBusiness('business_1');

    expect(result[0]).not.toHaveProperty('appointmentCode');
  });

  it('never includes the booking code in the vendor notification', async () => {
    databaseService.query.mockResolvedValueOnce([{ ownerId: 'owner_1' }]);

    await (service as any).sendAppointmentCodeNotifications(
      makeBooking(),
    );

    const vendorNotification = notificationService.sendPushNotificationToUser.mock
      .calls.find(([userId]) => userId === 'owner_1');
    const clientNotification = notificationService.sendPushNotificationToUser.mock
      .calls.find(([userId]) => userId === 'client_1');
    expect(vendorNotification?.[2]).not.toContain('123456');
    expect(clientNotification?.[2]).toContain('123456');
  });
});
