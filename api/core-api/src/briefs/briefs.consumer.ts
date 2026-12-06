import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { AckPolicy, connect, type ConsumerMessages, type NatsConnection } from 'nats';
import {
  BriefFailedEventSchema,
  BriefGeneratedEventSchema,
  BriefPreviewSchema,
  BriefScopeCheckSchema,
  BriefProgressEventSchema,
  STREAM_NAME,
  STREAM_SUBJECTS,
  SUBJECTS,
} from '@grabcode/contracts/schemas';
import { BriefsService } from './briefs.service';

const DURABLE = 'core-api-brief-results';

/**
 * A malformed preview must cost only the sketch, never the brief: without this, the event would fail to parse and be
 * redelivered until max_deliver, leaving the job PENDING (the brief is how a customer gets to pay).
 */
export function withoutBadPreview(body: unknown): unknown {
  const data = (body as { data?: Record<string, unknown> } | null)?.data;
  if (!data || typeof data !== 'object' || data.preview == null || BriefPreviewSchema.safeParse(data.preview).success) return body;
  return { ...(body as object), data: { ...data, preview: null } };
}

/**
 * Same for the fit check (HON-76 A1): a malformed one costs only the check, never the brief.
 */
export function withoutBadScopeCheck(body: unknown): unknown {
  const data = (body as { data?: Record<string, unknown> } | null)?.data;
  if (!data || typeof data !== 'object' || data.scopeCheck == null || BriefScopeCheckSchema.safeParse(data.scopeCheck).success) return body;
  return { ...(body as object), data: { ...data, scopeCheck: null } };
}

/** Applies brief-worker results (brief.generated / brief.failed) back to Postgres. */
@Injectable()
export class BriefResultsConsumer implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(BriefResultsConsumer.name);
  private nc?: NatsConnection;
  private messages?: ConsumerMessages;

  constructor(@Inject(BriefsService) private readonly briefs: BriefsService) {}

  async onApplicationBootstrap() {
    this.nc = await connect({ servers: process.env.NATS_URL ?? 'nats://127.0.0.1:4223' });
    const jsm = await this.nc.jetstreamManager();
    await jsm.streams
      .add({ name: STREAM_NAME, subjects: STREAM_SUBJECTS })
      .catch(() => jsm.streams.update(STREAM_NAME, { subjects: STREAM_SUBJECTS }));
    const cfg = {
      durable_name: DURABLE,
      ack_policy: AckPolicy.Explicit,
      filter_subjects: [SUBJECTS.BRIEF_GENERATED, SUBJECTS.BRIEF_FAILED, SUBJECTS.BRIEF_PROGRESS],
      max_deliver: 10,
    };
    // The durable already exists on running systems with the older filter (HON-69 added brief.progress): update it
    // in place instead of failing to start.
    await jsm.consumers.add(STREAM_NAME, cfg).catch(() => jsm.consumers.update(STREAM_NAME, DURABLE, { filter_subjects: cfg.filter_subjects, max_deliver: cfg.max_deliver }));
    const consumer = await this.nc.jetstream().consumers.get(STREAM_NAME, DURABLE);
    this.messages = await consumer.consume();
    void this.loop();
  }

  private async loop() {
    for await (const m of this.messages!) {
      try {
        const body = m.json<unknown>();
        if (m.subject === SUBJECTS.BRIEF_GENERATED) {
          const e = BriefGeneratedEventSchema.parse(withoutBadScopeCheck(withoutBadPreview(body)));
          await this.briefs.markReady(e.data.jobId, e.data.brief, e.data);
        } else if (m.subject === SUBJECTS.BRIEF_PROGRESS) {
          const e = BriefProgressEventSchema.parse(body);
          await this.briefs.markStage(e.data.jobId, e.data.stage);
        } else {
          const e = BriefFailedEventSchema.parse(body);
          await this.briefs.markFailed(e.data.jobId, e.data.error, e.data.usage);
        }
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
