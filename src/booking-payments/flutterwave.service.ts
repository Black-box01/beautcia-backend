import {
  BadGatewayException,
  Injectable,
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

@Injectable()
export class FlutterwaveService {
  constructor(private readonly configService: ConfigService) {}

  async verifyTransaction(
    transactionId: string,
  ): Promise<VerifiedFlutterwaveTransaction> {
    const secretKey = this.configService.get<string>('FLUTTERWAVE_SECRET_KEY');
    if (!secretKey) {
      throw new ServiceUnavailableException(
        'FLUTTERWAVE_SECRET_KEY is not configured',
      );
    }

    const baseUrl =
      this.configService.get<string>('FLUTTERWAVE_BASE_URL') ||
      'https://api.flutterwave.com/v3';
    const response = await fetch(
      `${baseUrl}/transactions/${encodeURIComponent(transactionId)}/verify`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
      },
    ).catch((error) => {
      throw new BadGatewayException(
        `Unable to verify Flutterwave transaction: ${error.message}`,
      );
    });

    if (!response.ok) {
      throw new BadGatewayException(
        `Flutterwave verification failed with status ${response.status}`,
      );
    }

    const payload: any = await response.json();
    if (payload?.status !== 'success' || !payload?.data) {
      throw new BadGatewayException(
        payload?.message || 'Flutterwave verification was unsuccessful',
      );
    }

    const data = payload.data;
    return {
      transactionId: String(data.id),
      reference: String(data.tx_ref),
      amount: Number(data.amount),
      currency: String(data.currency).toUpperCase(),
      status: String(data.status).toLowerCase(),
      customerEmail: data.customer?.email_address,
    };
  }

  isValidWebhookHash(signature: string | undefined): boolean {
    const expected = this.configService.get<string>('FLUTTERWAVE_WEBHOOK_HASH');
    if (!expected || !signature || signature.length !== expected.length) {
      return false;
    }

    let mismatch = 0;
    for (let index = 0; index < expected.length; index += 1) {
      mismatch |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
    }
    return mismatch === 0;
  }
}
