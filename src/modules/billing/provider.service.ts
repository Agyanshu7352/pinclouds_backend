import crypto from 'crypto';
import { prisma } from '../../config/database';
import { BillingOwnerType, SubscriptionStatus, WebhookStatus } from '@prisma/client';
import { subscriptionService } from './subscription.service';
import { AppError } from '../../middleware/errorHandler';

export interface CheckoutSessionInput {
  ownerType: BillingOwnerType;
  ownerId: string;
  email: string;
  planCode: string;
  amountInMinorUnits: number;
  currency: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSessionResult {
  sessionId: string;
  url: string;
  provider: string;
}

export interface StandardWebhookPayload {
  id: string;
  type: string;
  data: any;
}

export interface PaymentProvider {
  readonly name: string;
  createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult>;
  verifyWebhookSignature(rawBody: string | Buffer, signature: string, secret?: string): boolean;
  parseWebhookPayload(payload: any): StandardWebhookPayload;
}

/**
 * Mock Payment Gateway Provider (Simulates Razorpay / Stripe for Dev & Staging)
 */
export class MockPaymentProvider implements PaymentProvider {
  public readonly name = 'MOCK_GATEWAY';
  private webhookSecret = process.env.BILLING_WEBHOOK_SECRET;

  async createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult> {
    const sessionId = `cs_mock_${crypto.randomUUID()}`;
    const url = `${process.env.MOCK_CHECKOUT_URL}/pay/${sessionId}?plan=${input.planCode}&owner=${input.ownerId}`;
    return {
      sessionId,
      url,
      provider: this.name,
    };
  }

  verifyWebhookSignature(rawBody: string | Buffer, signature: string, secret?: string): boolean {
    if (!signature) return false;

    try {
      const hmacKey = secret || this.webhookSecret;
      if (!hmacKey || hmacKey.length < 32) return false;
      const bodyStr = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf-8');
      const expected = crypto.createHmac('sha256', hmacKey).update(bodyStr).digest('hex');
      return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
    } catch {
      return false;
    }
  }

  parseWebhookPayload(payload: any): StandardWebhookPayload {
    return {
      id: payload.id || `evt_${crypto.randomUUID()}`,
      type: payload.type || payload.event || 'unknown',
      data: payload.data || payload,
    };
  }
}

/**
 * Webhook Processor with Durable Idempotency Ledger (Deliverable O & Failure Scenario 1, 2)
 */
export class WebhookProcessorService {
  private providers: Map<string, PaymentProvider> = new Map();

  constructor() {
    const mock = new MockPaymentProvider();
    this.registerProvider('MOCK_STRIPE', mock);
    this.registerProvider('MOCK_RAZORPAY', mock);
    this.registerProvider('MOCK_GATEWAY', mock);
  }

  registerProvider(name: string, provider: PaymentProvider) {
    this.providers.set(name.toUpperCase(), provider);
  }

  getProvider(name: string): PaymentProvider {
    const provider = this.providers.get(name.toUpperCase());
    if (!provider) {
      throw new AppError(400, `Unsupported payment provider: ${name}`, 'INVALID_PROVIDER');
    }
    return provider;
  }

  async processWebhook(
    providerName: string,
    rawBody: string | Buffer,
    signature: string,
    payload: any
  ): Promise<{ status: string; eventId: string; duplicate?: boolean }> {
    const provider = this.getProvider(providerName);

    // 1. Verify HMAC Signature
    const isValid = provider.verifyWebhookSignature(rawBody, signature);
    if (!isValid) {
      throw new AppError(401, 'Webhook HMAC signature verification failed', 'INVALID_WEBHOOK_SIGNATURE');
    }

    // 2. Parse Standard Event
    const event = provider.parseWebhookPayload(payload);
    const externalEventId = event.id;

    // 3. Idempotency Check in DB Ledger (Failure Scenario 1)
    const existing = await prisma.webhookEvent.findUnique({
      where: {
        provider_externalEventId: {
          provider: providerName.toUpperCase(),
          externalEventId,
        },
      },
    });

    if (existing) {
      if (existing.status === WebhookStatus.PROCESSED) {
        return { status: 'ALREADY_PROCESSED', eventId: externalEventId, duplicate: true };
      }
      if (existing.status === WebhookStatus.PENDING) {
        return { status: 'CURRENTLY_PROCESSING', eventId: externalEventId, duplicate: true };
      }
    }

    // 4. Record Pending Webhook Entry
    const webhookRecord = await prisma.webhookEvent.upsert({
      where: {
        provider_externalEventId: {
          provider: providerName.toUpperCase(),
          externalEventId,
        },
      },
      create: {
        provider: providerName.toUpperCase(),
        externalEventId,
        eventType: event.type,
        payload: payload,
        status: WebhookStatus.PENDING,
      },
      update: {
        eventType: event.type,
        payload: payload,
        status: WebhookStatus.PENDING,
      },
    });

    try {
      // 5. Route Event by Type
      await this.handleWebhookEvent(event);

      // 6. Mark PROCESSED
      await prisma.webhookEvent.update({
        where: { id: webhookRecord.id },
        data: {
          status: WebhookStatus.PROCESSED,
          processedAt: new Date(),
        },
      });

      return { status: 'PROCESSED', eventId: externalEventId };
    } catch (err: any) {
      // Mark FAILED
      await prisma.webhookEvent.update({
        where: { id: webhookRecord.id },
        data: {
          status: WebhookStatus.FAILED,
          processingError: err?.message || String(err),
        },
      });
      throw err;
    }
  }

  private async handleWebhookEvent(event: StandardWebhookPayload): Promise<void> {
    const { type, data } = event;

    switch (type) {
      case 'checkout.session.completed':
      case 'payment.succeeded': {
        const externalSubId = data.subscriptionId || data.externalSubId;
        const ownerType: BillingOwnerType = data.ownerType || BillingOwnerType.ORGANIZATION;
        const ownerId: string = data.ownerId || data.organizationId || data.userId;
        const planCode: string = data.planCode || 'PRO';

        if (ownerId) {
          await subscriptionService.createSubscription({
            ownerType,
            ownerId,
            planCode,
            externalSubId,
            metadata: data,
          });
        }
        break;
      }

      case 'invoice.payment_failed':
      case 'payment.failed': {
        const externalSubId = data.subscriptionId || data.externalSubId;
        if (externalSubId) {
          const sub = await prisma.subscription.findUnique({
            where: { externalSubId },
          });
          if (sub) {
            await subscriptionService.transitionStatus(sub.id, SubscriptionStatus.PAST_DUE, {
              lastPaymentFailure: new Date().toISOString(),
              failureReason: data.reason || 'INSUFFICIENT_FUNDS',
            });
          }
        }
        break;
      }

      case 'customer.subscription.deleted':
      case 'subscription.cancelled': {
        const externalSubId = data.subscriptionId || data.externalSubId;
        if (externalSubId) {
          const sub = await prisma.subscription.findUnique({
            where: { externalSubId },
          });
          if (sub) {
            await subscriptionService.transitionStatus(sub.id, SubscriptionStatus.CANCELLED, {
              cancelledAt: new Date().toISOString(),
              cancellationSource: 'WEBHOOK',
            });
          }
        }
        break;
      }

      default:
        // Ignore unhandled event types gracefully
        break;
    }
  }
}

export const webhookProcessorService = new WebhookProcessorService();

