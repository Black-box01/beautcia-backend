import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface VerifiedFlutterwaveTransaction {
  transactionId: string;
  reference: string;
  amount: number;
  currency: string;
  status: string;
  customerEmail?: string;
}

interface FlutterwaveTransactionData {
  id?: unknown;
  tx_ref?: unknown;
  amount?: unknown;
  currency?: unknown;
  status?: unknown;
  customer?: {
    email_address?: unknown;
    email?: unknown;
  } | null;
}

interface FlutterwavePayload {
  status?: unknown;
  message?: unknown;
  data?: FlutterwaveTransactionData | null;
}

interface FlutterwaveVerificationResult {
  response: Response;
  payload: FlutterwavePayload | null;
}

@Injectable()
export class FlutterwaveService {
  private readonly logger = new Logger(FlutterwaveService.name);

  constructor(private readonly configService: ConfigService) {}

  async verifyTransaction(
    transactionId: string,
  ): Promise<VerifiedFlutterwaveTransaction> {
    const normalizedTransactionId = String(transactionId ?? '').trim();
    if (!/^\d+$/.test(normalizedTransactionId)) {
      throw new BadRequestException('Invalid Flutterwave transaction ID');
    }

    const secretKey = this.configService
      .get<string>('FLUTTERWAVE_SECRET_KEY')
      ?.trim();
    if (!secretKey) {
      throw new ServiceUnavailableException(
        'FLUTTERWAVE_SECRET_KEY is not configured',
      );
    }

    const baseUrl = (
      this.configService.get<string>('FLUTTERWAVE_BASE_URL') ||
      'https://api.flutterwave.com/v3'
    ).replace(/\/$/, '');
    const primary = await this.requestVerification(
      normalizedTransactionId,
      secretKey,
      baseUrl,
    );
    const primaryTransaction = this.extractTransaction(primary);
    if (primaryTransaction) {
      return primaryTransaction;
    }

    const primaryMessage = this.getProviderMessage(primary);
    const testSecretKey = this.configService
      .get<string>('FLUTTERWAVE_TEST_SECRET_KEY')
      ?.trim();
    const allowTestPayments =
      this.configService
        .get<string>('FLUTTERWAVE_ALLOW_TEST_PAYMENTS')
        ?.trim()
        .toLowerCase() === 'true';

    if (
      allowTestPayments &&
      testSecretKey &&
      testSecretKey !== secretKey &&
      this.isTransactionNotFound(primaryMessage)
    ) {
      this.logger.warn(
        `Primary Flutterwave key could not find transaction ${normalizedTransactionId}; retrying with the configured test key.`,
      );
      const fallback = await this.requestVerification(
        normalizedTransactionId,
        testSecretKey,
        baseUrl,
      );
      const fallbackTransaction = this.extractTransaction(fallback);
      if (fallbackTransaction) {
        return fallbackTransaction;
      }
      throw new BadGatewayException(
        this.formatVerificationError(
          this.getProviderMessage(fallback),
          fallback.response.status,
        ),
      );
    }

    throw new BadGatewayException(
      this.formatVerificationError(primaryMessage, primary.response.status),
    );
  }

  private async requestVerification(
    transactionId: string,
    secretKey: string,
    baseUrl: string,
  ): Promise<FlutterwaveVerificationResult> {
    const response = await fetch(
      `${baseUrl}/transactions/${encodeURIComponent(transactionId)}/verify`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(15_000),
      },
    ).catch((error: unknown) => {
      const message =
        error instanceof Error ? error.message : 'Unknown network error';
      throw new BadGatewayException(
        `Unable to verify Flutterwave transaction: ${message}`,
      );
    });

    const payload = (await response
      .json()
      .catch(() => null)) as FlutterwavePayload | null;
    return { response, payload };
  }

  private extractTransaction({
    response,
    payload,
  }: FlutterwaveVerificationResult): VerifiedFlutterwaveTransaction | null {
    if (!response.ok || payload?.status !== 'success' || !payload?.data) {
      return null;
    }

    const data = payload.data;
    if (
      (typeof data.id !== 'string' && typeof data.id !== 'number') ||
      typeof data.tx_ref !== 'string' ||
      (typeof data.amount !== 'string' && typeof data.amount !== 'number') ||
      typeof data.currency !== 'string' ||
      typeof data.status !== 'string'
    ) {
      return null;
    }

    return {
      transactionId: String(data.id),
      reference: String(data.tx_ref),
      amount: Number(data.amount),
      currency: String(data.currency).toUpperCase(),
      status: String(data.status).toLowerCase(),
      customerEmail:
        typeof data.customer?.email_address === 'string'
          ? data.customer.email_address
          : typeof data.customer?.email === 'string'
            ? data.customer.email
            : undefined,
    };
  }

  private getProviderMessage({
    payload,
  }: FlutterwaveVerificationResult): string | undefined {
    const message = payload?.message;
    return typeof message === 'string' && message.trim()
      ? message.trim()
      : undefined;
  }

  private isTransactionNotFound(message: string | undefined): boolean {
    return /no transaction was found|transaction not found/i.test(
      message || '',
    );
  }

  private formatVerificationError(
    providerMessage: string | undefined,
    status: number,
  ): string {
    const baseMessage = providerMessage
      ? `Flutterwave verification failed (${status}): ${providerMessage}`
      : `Flutterwave verification failed with status ${status}`;

    if (this.isTransactionNotFound(providerMessage)) {
      return `${baseMessage}. Ensure the app's Flutterwave public key and FLUTTERWAVE_SECRET_KEY are from the same Flutterwave account and mode (test or live).`;
    }

    return baseMessage;
  }

  isValidWebhookHash(signature: string | undefined): boolean {
    const expected = this.configService
      .get<string>('FLUTTERWAVE_WEBHOOK_HASH')
      ?.trim();
    if (
      !expected ||
      expected === 'your_real_flutterwave_webhook_hash' ||
      !signature ||
      signature.length !== expected.length
    ) {
      return false;
    }

    let mismatch = 0;
    for (let index = 0; index < expected.length; index += 1) {
      mismatch |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
    }
    return mismatch === 0;
  }
}
