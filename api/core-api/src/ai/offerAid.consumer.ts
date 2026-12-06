import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { AckPolicy, connect, type ConsumerMessages, type NatsConnection } from 'nats';
import { OfferAidFailedEventSchema, OfferAidGeneratedEventSchema, KickoffPackSchema, OfferCardSchema, STREAM_NAME, STREAM_SUBJECTS, SUBJECTS } from '@grabcode/contracts/schemas';
import { DB, type Db } from '../db/client';
import { applyOfferAid, logOfferAidFailure } from './offerAid';

const DURABLE = 'core-api-offer-aid-results';

/** A malformed part costs only itself: without this the whole event would fail to parse and be redelivered for nothing. */
export function withoutBadParts(body: unknown): unknown {
  const data = (body as { data?: Record<string, unknown> } | null)?.data;
  if (!data || typeof data !== 'object') return body;
  const card = data.card == null || OfferCardSchema.safeParse(data.card).success ? data.card : null;
  const kickoff = data.kickoff == null || KickoffPackSchema.safeParse(data.kickoff).success ? data.kickoff : null;
  return { ...(body as object), data: { ...data, card, kickoff } };
}

/** Applies offer.aid.generated / offer.aid.failed from the worker back to Postgres. */
@Injectable()
export class OfferAidResultsConsumer implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(OfferAidResultsConsumer.name);
  private nc?: NatsConnection;
  private messages?: ConsumerMessages;

  constructor(@Inject(DB) private readonly db: Db) {}

  async onApplicationBootstrap() {
    this.nc = await connect({ servers: process.env.NATS_URL ?? 'nats://127.0.0.1:4223' });
    const jsm = await this.nc.jetstreamManager();
    await jsm.streams.add({ name: STREAM_NAME, subjects: STREAM_SUBJECTS }).catch(() => jsm.streams.update(STREAM_NAME, { subjects: STREAM_SUBJECTS }));
    await jsm.consumers.add(STREAM_NAME, {
      durable_name: DURABLE,
      ack_policy: AckPolicy.Explicit,
      filter_subjects: [SUBJECTS.OFFER_AID_GENERATED, SUBJECTS.OFFER_AID_FAILED],
      max_deliver: 10,
    });
    this.messages = await (await this.nc.jetstream().consumers.get(STREAM_NAME, DURABLE)).consume();
    void this.loop();
  }

  private async loop() {
    for await (const m of this.messages!) {
      try {
        const body = m.json<unknown>();
        if (m.subject === SUBJECTS.OFFER_AID_GENERATED) await applyOfferAid(this.db, OfferAidGeneratedEventSchema.parse(withoutBadParts(body)).data);
        else await logOfferAidFailure(this.db, OfferAidFailedEventSchema.parse(body).data);
        m.ack();
      } catch (err) {
        this.log.error(`Failed to apply ${m.subject}: ${String(err)}`);
        m.nak(2 ** Math.min(m.info.deliveryCount, 6) * 500);
      }
    }
  }

  async onApplicationShutdown() {
    await this.messages?.close();
    await this.nc?.drain();
  }
}
