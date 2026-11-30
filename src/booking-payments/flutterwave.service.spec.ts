import {
  BadGatewayException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FlutterwaveService } from './flutterwave.service';

function jsonResponse(status: number, payload: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(payload),
  } as unknown as Response;
}

function createService(values: Record<string, string | undefined>) {
  const configService = new ConfigService(values);
  return {
    configService,
    service: new FlutterwaveService(configService),
  };
}

describe('FlutterwaveService', () => {
  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('trims the secret key and verifies the transaction', async () => {
    const { service } = createService({
      FLUTTERWAVE_SECRET_KEY: '  live-secret  ',
      FLUTTERWAVE_BASE_URL: 'https://flutterwave.test/v3/',
    });
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        status: 'success',
        data: {
          id: 123,
          tx_ref: 'beautcia_ref',
          amount: 250,
          currency: 'NGN',
          status: 'successful',
          customer: { email_address: 'client@example.com' },
        },
      }),
    );

    await expect(service.verifyTransaction(' 123 ')).resolves.toEqual({
      transactionId: '123',
      reference: 'beautcia_ref',
      amount: 250,
      currency: 'NGN',
      status: 'successful',
      customerEmail: 'client@example.com',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://flutterwave.test/v3/transactions/123/verify');
    expect(options.method).toBe('GET');
    expect(options.headers).toMatchObject({
      Authorization: 'Bearer live-secret',
    });
  });

  it('rejects an invalid transaction id before calling Flutterwave', async () => {
    const { service } = createService({
      FLUTTERWAVE_SECRET_KEY: 'live-secret',
    });

    await expect(
      service.verifyTransaction('not-a-transaction'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requires a configured secret key', async () => {
    const { service } = createService({});

    await expect(service.verifyTransaction('123')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('surfaces the provider message and key-mode guidance', async () => {
    const { service } = createService({
      FLUTTERWAVE_SECRET_KEY: 'live-secret',
    });
    fetchMock.mockResolvedValue(
      jsonResponse(400, {
        status: 'error',
        message: 'No transaction was found for this id',
      }),
    );

    await expect(service.verifyTransaction('123')).rejects.toThrow(
      /No transaction was found for this id.*same Flutterwave account.*test or live/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries with the test secret only when test payments are explicitly allowed', async () => {
    const { service } = createService({
      FLUTTERWAVE_SECRET_KEY: 'live-secret',
      FLUTTERWAVE_TEST_SECRET_KEY: 'test-secret',
      FLUTTERWAVE_ALLOW_TEST_PAYMENTS: 'true',
    });
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(400, {
          status: 'error',
          message: 'No transaction was found for this id',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          status: 'success',
          data: {
            id: 123,
            tx_ref: 'beautcia_ref',
            amount: 250,
            currency: 'NGN',
            status: 'successful',
          },
        }),
      );

    await expect(service.verifyTransaction('123')).resolves.toMatchObject({
      transactionId: '123',
      status: 'successful',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, fallbackOptions] = fetchMock.mock.calls[1] as [
      string,
      RequestInit,
    ];
    expect(fallbackOptions.headers).toMatchObject({
      Authorization: 'Bearer test-secret',
    });
  });

  it('does not retry with a test secret when test payments are not allowed', async () => {
    const { service } = createService({
      FLUTTERWAVE_SECRET_KEY: 'live-secret',
      FLUTTERWAVE_TEST_SECRET_KEY: 'test-secret',
      FLUTTERWAVE_ALLOW_TEST_PAYMENTS: 'false',
    });
    fetchMock.mockResolvedValue(
      jsonResponse(400, {
        status: 'error',
        message: 'No transaction was found for this id',
      }),
    );

    await expect(service.verifyTransaction('123')).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('trims the webhook hash and rejects placeholder values', () => {
    const { service } = createService({
      FLUTTERWAVE_WEBHOOK_HASH: '  webhook-secret  ',
    });

    expect(service.isValidWebhookHash('webhook-secret')).toBe(true);
    expect(service.isValidWebhookHash('wrong-secret')).toBe(false);

    const placeholder = createService({
      FLUTTERWAVE_WEBHOOK_HASH: 'your_real_flutterwave_webhook_hash',
    });
    expect(
      placeholder.service.isValidWebhookHash(
        'your_real_flutterwave_webhook_hash',
      ),
    ).toBe(false);
  });
});
