import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, like, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import {
  ORDER_SUBJECTS,
  SUBJECTS,
  buildAcceptanceRows,
  cleanReportText,
  detectContactLeak,
  coderTierFor,
  MAX_ORDER_VND,
  estimateOrder,
  milestoneShare,
  normalizeVnPhone,
  orderCapMessage,
  payoutOf,
  releasesOnApproval,
  renderGuide,
  REVISION_NOTE_MIN,
  type AiReportCompletedEvent,
  type AiReportRequestedEvent,
  type DeployRequestedEvent,
  type MilestoneEvent,
  type QaRequestedEvent,
  type QaResultSchema,
  type Sandbox,
  type OrderCreateSchema,
  type OrderDto,
  type RepoHandoverRequestedEvent,
  type OrderEvent,
  type OrderStatus,
  type ChatMessage,
  type ChatFlaggedEvent,
  type ChatPostedEvent,
  type RefundAccount,
} from '@grabcode/contracts/schemas';
import type { z } from 'zod';
import { DB, type Db } from '../db/client';
import { markLatestAiCallAccepted, recordAiCall } from '../ai/aiCalls';
import { requestOfferAid } from '../ai/offerAid';
import { queueScopeFlag } from './assist.service';
import { ledgerTxs, orderMessages, orderRepos, orders, outbox, repoCommits, users } from '../db/schema';
import { balanceOf, postTx } from '../payments/ledger.db';
import { escrowOf, releaseEntries } from '../payments/ledger';
import { dispatchEvent } from '../dispatch/events';
import { freshBrief, isDenied, planTransition, reopenForRevision, reviewMilestone, submitMilestone, type Denied, type HandIn } from './transition';

type UserRow = typeof users.$inferSelect;
type Row = typeof orders.$inferSelect;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const customer = alias(users, 'customer');
const coder = alias(users, 'coder');
const party = (u: { id: string; name: string; avatarUrl: string | null }) => ({ id: u.id, name: u.name, avatarUrl: u.avatarUrl });

const fail = (d: Denied): never => {
  throw d.denied === 403 ? new ForbiddenException({ message: d.message }) : new ConflictException({ message: d.message });
};

/** customer / assigned coder. Coders see unassigned orders only inside their wave offers. */
const canRead = (r: Row, u: UserRow) => r.customerUserId === u.id || r.coderUserId === u.id;

export async function emit(tx: Tx, r: Row, from: OrderStatus | null) {
  const event: OrderEvent = {
    event_id: randomUUID(),
    type: ORDER_SUBJECTS[r.status],
    occurred_at: new Date().toISOString(),
    data: { orderId: r.id, status: r.status, from, customerUserId: r.customerUserId, coderUserId: r.coderUserId },
  };
  await tx.insert(outbox).values({ eventId: event.event_id, subject: event.type, payload: event });
}

/**
 * SYSTEM edge DRAFT -> FUNDED once an admin quoted the price and the escrow holds it in full; dispatch then sends the first wave.
 * A transfer before the quote stays in escrow until the quote. `row` must be locked FOR UPDATE by the caller (same tx as the deposit).
 */
export async function fundIfCovered(tx: Tx, row: Row) {
  if (row.status !== 'DRAFT' || !row.priceQuotedAt || (await balanceOf(tx, escrowOf(row.id))) < row.priceVnd) return;
  const [next] = await tx.update(orders).set({ status: 'FUNDED', fundedAt: sql`now()`, updatedAt: sql`now()` }).where(eq(orders.id, row.id)).returning();
  await emit(tx, next, 'DRAFT');
  await dispatchEvent(tx, SUBJECTS.DISPATCH_REQUESTED, { orderId: row.id, wave: 0, coderUserIds: [] });
  await requestOfferAid(tx, next); // HON-77: offer card + kickoff pack, queued once, never blocks dispatch
}

/**
 * Pays out milestone `index`'s escrow share. Idempotent per milestone (tx id), so ACCEPTED can sweep every
 * milestone and only unpaid ones move. Returns the amount released (0 when already paid or zero-weight).
 */
async function releaseMilestone(tx: Tx, row: Row, index: number): Promise<number> {
  const ms = row.brief.milestones;
  const entries = releaseEntries(row.id, row.priceVnd, row.payoutVnd, ms.map((m) => m.weightPercent), index, row.coderUserId!);
  const amount = -entries[0].amountVnd;
  const txId = `release:${row.id}:${ms[index].id}`;
  const [done] = await tx.select({ id: ledgerTxs.id }).from(ledgerTxs).where(eq(ledgerTxs.id, txId));
  if (done || amount === 0) return 0;
  // Funding required escrow >= price, so this only trips on a corrupted ledger.
  if ((await balanceOf(tx, escrowOf(row.id))) < amount) throw new ConflictException({ message: 'Escrow does not hold this milestone share' });
  await postTx(tx, txId, 'RELEASE', row.id, entries);
  return amount;
}

/** Milestone actions need an assigned coder (transition.ts denies them otherwise). */
const partiesOf = (row: Row) => ({ customerUserId: row.customerUserId, coderUserId: row.coderUserId! });

async function emitMilestone(tx: Tx, type: MilestoneEvent['type'], data: MilestoneEvent['data']) {
  const event: MilestoneEvent = { event_id: randomUUID(), type, occurred_at: new Date().toISOString(), data };
  await tx.insert(outbox).values({ eventId: event.event_id, subject: event.type, payload: event });
}

async function readyRepo(tx: Tx, orderId: string) {
  const [repo] = await tx.select().from(orderRepos).where(eq(orderRepos.orderId, orderId));
  return repo?.status === 'READY' && repo.repoFullName ? { ...repo, repoFullName: repo.repoFullName } : null;
}

async function outboxEvent(tx: Tx, event: QaRequestedEvent | DeployRequestedEvent | AiReportRequestedEvent) {
  await tx.insert(outbox).values({ eventId: event.event_id, subject: event.type, payload: event });
}

/** Queues a sandbox preview of the last submitted commit (default branch when none); null when the repo is not READY. */
export async function requestSandbox(tx: Tx, row: Row): Promise<Sandbox | null> {
  const repo = await readyRepo(tx, row.id);
  if (!repo) return null;
  const commitHash = [...row.brief.milestones].reverse().find((m) => m.commitHash)?.commitHash ?? null;
  await outboxEvent(tx, {
    event_id: randomUUID(),
    type: SUBJECTS.DEPLOY_REQUESTED,
    occurred_at: new Date().toISOString(),
    data: { orderId: row.id, repoFullName: repo.repoFullName, commitHash },
  });
  return { status: 'PENDING', url: null, error: null, expiresAt: null };
}

/** ACCEPTED: repo-worker gives the customer admin on the order repo and drops the coder to read. */
async function requestHandover(tx: Tx, row: Row) {
  const repo = await readyRepo(tx, row.id);
  if (!repo) return;
  const [c] = await tx.select({ githubLogin: users.githubLogin }).from(users).where(eq(users.id, row.customerUserId));
  const event: RepoHandoverRequestedEvent = {
    event_id: randomUUID(),
    type: SUBJECTS.REPO_HANDOVER_REQUESTED,
    occurred_at: new Date().toISOString(),
    data: { orderId: row.id, repoFullName: repo.repoFullName, customerGithubLogin: c?.githubLogin ?? null, coderGithubLogin: repo.collaborator },
  };
  await tx.insert(outbox).values({ eventId: event.event_id, subject: event.type, payload: event });
}

// Raw "orders"."id": the subqueries must bind to the outer orders row.
const paidSql = sql<string>`(select coalesce(sum(e.amount_vnd), 0) from core.ledger_entries e where e.account = 'escrow:' || "orders"."id" and e.amount_vnd > 0)`;
const heldSql = sql<string>`(select coalesce(sum(e.amount_vnd), 0) from core.ledger_entries e where e.account = 'escrow:' || "orders"."id")`;
const refundedSql = sql<string>`(select coalesce(sum(r.amount_vnd), 0) from core.refunds r where r.order_id = "orders"."id")`;

export const chatOf = (r: Pick<Row, 'customerUserId'>, m: typeof orderMessages.$inferSelect, senderName: string): ChatMessage => ({
  id: m.id,
  orderId: m.orderId,
  sender: m.senderUserId === r.customerUserId ? 'CUSTOMER' : 'CODER',
  senderName,
  text: m.body,
  timestamp: m.createdAt.toISOString(),
});

@Injectable()
export class OrdersService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async create(user: UserRow, input: z.output<typeof OrderCreateSchema>): Promise<OrderDto> {
    if (!user.roles.includes('CUSTOMER')) throw new ForbiddenException({ message: 'Missing CUSTOMER role' });
    // HON-73: a retry returns the order its first try made, before any check that only applies to a new order.
    const byKey = input.idempotencyKey ? and(eq(orders.customerUserId, user.id), eq(orders.idempotencyKey, input.idempotencyKey)) : undefined;
    if (byKey) {
      const [prev] = await this.load(byKey);
      if (prev) return prev;
    }
    // P0-5: ops must be able to call / Zalo the customer, so the first order asks for a Vietnamese mobile number.
    const phone = input.phone ?? (user.phone && normalizeVnPhone(user.phone));
    if (!phone) throw new BadRequestException({ message: 'A Vietnamese mobile number is required', issues: [{ path: ['phone'], message: 'Required' }] });
    // "Giá từ" of the menu item; an admin quotes the real price before the customer can pay (Q3).
    const est = estimateOrder(input.menuItem);
    if (est.priceVnd > MAX_ORDER_VND) throw new BadRequestException({ message: orderCapMessage() });
    // The customer only reviewed the plan: progress always starts from scratch, milestone ids come from the server.
    const title = input.brief.title.replace(/^Đặc tả kỹ thuật:\s*/, '');
    const reviewed = freshBrief(input.brief);
    // HON-73: the freelancer's CLAUDE.md is rendered here from the brief fields, never taken from the client, so every
    // customer string lands in the marked customer-data region whatever the request body says.
    const brief = { ...reviewed, claudeMdContent: renderGuide({ title, tier: input.tier, framework: input.framework, prompt: input.prompt, brief: reviewed }) };
    const id = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(orders)
        .values({
          customerUserId: user.id,
          tier: input.tier,
          menuItem: input.menuItem,
          title,
          prompt: input.prompt,
          templateId: input.templateId ?? null,
          framework: input.framework,
          brief,
          priceVnd: est.priceVnd,
          payoutVnd: payoutOf(est.priceVnd),
          etaHours: est.etaHours,
          idempotencyKey: input.idempotencyKey ?? null,
        })
        // HON-73: the unique (customer, key) index decides, so two concurrent retries still make one order.
        .onConflictDoNothing({ target: [orders.customerUserId, orders.idempotencyKey] })
        .returning();
      if (!row) {
        // A concurrent request with the same key committed first (only a non-null key can conflict): hand that order back.
        const [prev] = await tx.select({ id: orders.id }).from(orders).where(byKey);
        return prev.id;
      }
      // Only a new order saves the phone: a retry never changes the profile.
      if (phone !== user.phone) await tx.update(users).set({ phone, updatedAt: sql`now()` }).where(eq(users.id, user.id));
      await emit(tx, row, null);
      return row.id;
    });
    return (await this.load(eq(orders.id, id)))[0];
  }

  /** 404 (not 403) for orders the user may not see, so ids cannot be probed. */
  async get(user: UserRow, id: string): Promise<OrderDto> {
    const [row] = await this.db.select().from(orders).where(eq(orders.id, id));
    if (!row || !canRead(row, user)) throw new NotFoundException({ message: 'Order not found' });
    return (await this.load(eq(orders.id, id)))[0];
  }

  /** Order chat, oldest first. Only the customer and the assigned coder can read or write it. */
  async messages(user: UserRow, id: string): Promise<ChatMessage[]> {
    const row = await this.party(user, id);
    const rows = await this.db
      .select({ m: orderMessages, name: users.name })
      .from(orderMessages)
      .innerJoin(users, eq(users.id, orderMessages.senderUserId))
      .where(eq(orderMessages.orderId, id))
      .orderBy(desc(orderMessages.createdAt))
      .limit(200);
    return rows.reverse().map(({ m, name }) => chatOf(row, m, name));
  }

  /** The insert trigger pushes a `chat` hint to both parties; chat.posted lets notifier push to the other side. */
  async sendMessage(user: UserRow, id: string, text: string): Promise<ChatMessage> {
    const row = await this.party(user, id);
    const other = (u: string | null) => (u && u !== user.id ? u : null);
    const to = { toCustomerUserId: other(row.customerUserId), toCoderUserId: other(row.coderUserId) };
    const m = await this.db.transaction(async (tx) => {
      const [m] = await tx.insert(orderMessages).values({ orderId: id, senderUserId: user.id, body: text }).returning();
      const event: ChatPostedEvent = {
        event_id: randomUUID(),
        type: SUBJECTS.CHAT_POSTED,
        occurred_at: new Date().toISOString(),
        data: { orderId: id, senderName: user.name, ...to, preview: text.slice(0, 120) },
      };
      if (to.toCustomerUserId || to.toCoderUserId) await tx.insert(outbox).values({ eventId: event.event_id, subject: event.type, payload: event });
      // HON-76 C1. A phone number, Zalo or a private transfer only tells an admin (plain code, the message is never blocked).
      const kinds = process.env.CHAT_CONTACT_ALERT === '0' ? [] : detectContactLeak(text);
      if (kinds.length) {
        const flagged: ChatFlaggedEvent = {
          event_id: randomUUID(),
          type: SUBJECTS.CHAT_FLAGGED,
          occurred_at: new Date().toISOString(),
          data: { orderId: id, senderRole: user.id === row.customerUserId ? 'CUSTOMER' : 'CODER', senderName: user.name, kinds },
        };
        await tx.insert(outbox).values({ eventId: flagged.event_id, subject: flagged.type, payload: flagged });
      }
      // A customer message that may ask for more than the spec is checked by the assistant, later and apart from this request.
      if (user.id === row.customerUserId) await queueScopeFlag(tx, row, m.id, text);
      return m;
    });
    return chatOf(row, m, user.name);
  }

  private async party(user: UserRow, id: string) {
    const [row] = await this.db.select().from(orders).where(eq(orders.id, id));
    if (!row || !canRead(row, user)) throw new NotFoundException({ message: 'Order not found' });
    return row;
  }

  /** True when the user is the customer or the assigned coder (used to scope repo access). */
  /** Customer only (the coder never sees where the customer's money goes back to). */
  async refundAccount(user: UserRow, id: string): Promise<RefundAccount | null> {
    const [row] = await this.db.select().from(orders).where(eq(orders.id, id));
    if (!row || row.customerUserId !== user.id) throw new NotFoundException({ message: 'Order not found' });
    return row.refundAccount;
  }

  async setRefundAccount(user: UserRow, id: string, account: RefundAccount): Promise<RefundAccount> {
    const [row] = await this.db
      .update(orders)
      .set({ refundAccount: { ...account, accountNumber: account.accountNumber.replace(/\s+/g, '') } })
      .where(and(eq(orders.id, id), eq(orders.customerUserId, user.id)))
      .returning({ refundAccount: orders.refundAccount });
    if (!row) throw new NotFoundException({ message: 'Order not found' });
    return row.refundAccount!;
  }

  async isParty(userId: string, orderId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.id, orderId), or(eq(orders.customerUserId, userId), eq(orders.coderUserId, userId))));
    return !!row;
  }

  async list(user: UserRow): Promise<OrderDto[]> {
    return this.load(or(eq(orders.customerUserId, user.id), eq(orders.coderUserId, user.id)), 50);
  }

  async transition(user: UserRow, id: string, to: OrderStatus, reason?: string): Promise<OrderDto> {
    // Same rule as OrderTransitionSchema: a revision request must say what to change (the coder reads it).
    if (to === 'IN_PROGRESS' && (reason ?? '').trim().length < REVISION_NOTE_MIN) throw new BadRequestException({ message: `Describe the changes (at least ${REVISION_NOTE_MIN} characters)` });
    await this.db.transaction(async (tx) => {
      // Row lock: concurrent transitions (and offer accepts) on one order serialize here.
      const [row] = await tx.select().from(orders).where(eq(orders.id, id)).for('update');
      if (!row || !canRead(row, user)) throw new NotFoundException({ message: 'Order not found' });
      const plan = planTransition(row, user, to);
      if (isDenied(plan)) fail(plan);
      const { coderUserId } = plan as { coderUserId: string | null };
      // Revision after delivery: the coder resubmits the last milestone with the customer's note.
      const brief = row.status === 'DELIVERED' && to === 'IN_PROGRESS' ? reopenForRevision(row.brief, reason!.trim()) : null;
      if (to === 'ACCEPTED') {
        // Pays every milestone share still held: the last one always (Q2), all of them for orders delivered before S4.
        for (let i = 0; i < row.brief.milestones.length; i++) await releaseMilestone(tx, row, i);
        await requestHandover(tx, row);
      }
      // DELIVERED: deploy-worker builds the last submitted commit (default branch when none) as a preview.
      const sandbox = to === 'DELIVERED' ? await requestSandbox(tx, row) : null;
      const [next] = await tx
        .update(orders)
        .set({
          status: to,
          coderUserId,
          ...(to === 'DISPUTED' ? { disputeReason: reason ?? null } : {}),
          ...(brief ? { brief } : {}),
          ...(sandbox ? { sandbox } : {}),
          updatedAt: sql`now()`,
        })
        .where(eq(orders.id, id))
        .returning();
      await emit(tx, next, row.status);
    });
    return (await this.load(eq(orders.id, id)))[0];
  }

  async submitMilestone(user: UserRow, id: string, milestoneId: string, handIn: HandIn): Promise<OrderDto> {
    const { commitHash, deliveryUrl, note, claims } = handIn;
    await this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(orders).where(eq(orders.id, id)).for('update');
      if (!row || !canRead(row, user)) throw new NotFoundException({ message: 'Order not found' });
      let sha = commitHash;
      if (commitHash) {
        // Must be a pushed commit of this order's repo (webhook timeline); a prefix resolves to the full sha.
        const [c] = await tx
          .select({ sha: repoCommits.sha })
          .from(repoCommits)
          .where(and(eq(repoCommits.orderId, id), like(repoCommits.sha, `${commitHash}%`)))
          .limit(1);
        if (!c) throw new BadRequestException({ message: 'Commit not found in the order repo' });
        sha = c.sha;
      }
      const brief = submitMilestone(row, user, milestoneId, { commitHash: sha, deliveryUrl, note, claims }, new Date().toISOString());
      if (isDenied(brief)) fail(brief);
      // QA Gate on every submit with a repo; the previous result is dropped so the customer never sees a stale one.
      const m = (brief as Row['brief']).milestones.find((x) => x.id === milestoneId)!;
      delete m.qa;
      const repo = await readyRepo(tx, id);
      if (repo) {
        m.qa = { status: 'RUNNING', commitHash: sha, checks: [] };
        await outboxEvent(tx, {
          event_id: randomUUID(),
          type: SUBJECTS.QA_REQUESTED,
          occurred_at: new Date().toISOString(),
          data: { orderId: id, milestoneId, repoFullName: repo.repoFullName, commitHash: sha },
        });
      }
      // HON-76 A4: plain-words version of the acceptance table, only when the coder declared something and the task is on.
      // The table itself is built by code at read time; if the AI never answers, the customer still sees it.
      if (m.claims?.length && m.submittedAt && process.env.AI_ACCEPTANCE_REPORT !== '0') {
        const rows = buildAcceptanceRows((brief as Row['brief']).acceptanceCriteria, m.claims);
        await outboxEvent(tx, {
          event_id: randomUUID(),
          type: SUBJECTS.AI_REPORT_REQUESTED,
          occurred_at: new Date().toISOString(),
          data: {
            orderId: id,
            milestoneId,
            submittedAt: m.submittedAt,
            milestoneTitle: m.title,
            rows: rows.map((r) => ({ criterionId: r.criterionId, text: r.text, verdict: r.verdict, evidence: r.evidence })),
            note: m.note ?? null,
          },
        });
      }
      await tx.update(orders).set({ brief: brief as Row['brief'], updatedAt: sql`now()` }).where(eq(orders.id, id));
      await emitMilestone(tx, SUBJECTS.MILESTONE_SUBMITTED, { ...partiesOf(row), orderId: id, milestoneId, commitHash: sha, note, releasedVnd: 0, payoutVnd: 0 });
    });
    return (await this.load(eq(orders.id, id)))[0];
  }

  /** approve: COMPLETED + release that milestone's escrow share (not the last one: held until ACCEPTED); reject: back to IN_PROGRESS with the note. */
  async reviewMilestone(user: UserRow, id: string, milestoneId: string, approve: boolean, note: string | null): Promise<OrderDto> {
    let hadReport = false;
    await this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(orders).where(eq(orders.id, id)).for('update');
      if (!row || !canRead(row, user)) throw new NotFoundException({ message: 'Order not found' });
      const r = reviewMilestone(row, user, milestoneId, approve, note, new Date().toISOString());
      if (isDenied(r)) fail(r);
      const { brief, index } = r as { brief: Row['brief']; index: number };
      const releasedVnd = approve && releasesOnApproval(index, row.brief.milestones.length) ? await releaseMilestone(tx, row, index) : 0;
      // Same split releaseEntries books: the coder's share of what left escrow.
      const payoutVnd = releasedVnd ? milestoneShare(row.payoutVnd, row.brief.milestones.map((m) => m.weightPercent), index) : 0;
      await tx.update(orders).set({ brief, updatedAt: sql`now()` }).where(eq(orders.id, id));
      // HON-76 A4: the customer read the report (when there was one) and then approved or asked for changes.
      hadReport = !!row.brief.milestones[index].aiReport;
      await emitMilestone(tx, approve ? SUBJECTS.MILESTONE_APPROVED : SUBJECTS.MILESTONE_REJECTED, {
        ...partiesOf(row),
        orderId: id,
        milestoneId,
        commitHash: row.brief.milestones[index].commitHash ?? null,
        note,
        releasedVnd,
        payoutVnd,
      });
    });
    // After the commit: the log row is only a measure, it never holds the order row.
    if (hadReport) await markLatestAiCallAccepted(this.db, 'ACCEPTANCE_REPORT', `${id}:${milestoneId}`, approve);
    return (await this.load(eq(orders.id, id)))[0];
  }

  /** qa.completed: applied only while the milestone still waits on that exact commit (a resubmit makes it stale). */
  async applyQa(orderId: string, milestoneId: string, result: z.infer<typeof QaResultSchema>) {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(orders).where(eq(orders.id, orderId)).for('update');
      const m = row?.brief.milestones.find((x) => x.id === milestoneId);
      if (!m || m.qa?.status !== 'RUNNING' || m.qa.commitHash !== result.commitHash) return;
      m.qa = result;
      await tx.update(orders).set({ brief: row.brief, updatedAt: sql`now()` }).where(eq(orders.id, orderId));
    });
  }

  /**
   * ai.report.completed (HON-76 A4): stored only while the milestone still waits on that same submit; checked again here
   * (a worker is not trusted to have cleaned it). One ai_calls row per applied answer; a redelivery changes nothing.
   */
  async applyAiReport(d: AiReportCompletedEvent['data']) {
    // The log row is written after the transaction commits: logging must never hold the order row or fail the result.
    const logged = await this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(orders).where(eq(orders.id, d.orderId)).for('update');
      const m = row?.brief.milestones.find((x) => x.id === d.milestoneId);
      if (!m || m.status !== 'SUBMITTED' || m.submittedAt !== d.submittedAt || m.aiReport || !m.claims?.length) return null;
      const text = d.ok ? cleanReportText(buildAcceptanceRows(row.brief.acceptanceCriteria, m.claims), d.text) : null;
      if (text) {
        m.aiReport = { ...text, forSubmittedAt: d.submittedAt, model: d.usage?.model ?? null };
        await tx.update(orders).set({ brief: row.brief, updatedAt: sql`now()` }).where(eq(orders.id, d.orderId));
      }
      return { ok: !!text };
    });
    if (logged && d.usage) await recordAiCall(this.db, { usage: d.usage, refId: `${d.orderId}:${d.milestoneId}`, ok: logged.ok, error: logged.ok ? null : (d.error ?? 'Không dùng được kết quả AI') });
  }

  /** deploy.ready / failed / expired. shortcut: last result wins; a stale deploy finishing after a redeploy can overwrite, add a deploy id if that shows up. */
  async applySandbox(orderId: string, sandbox: Sandbox) {
    await this.db.update(orders).set({ sandbox, updatedAt: sql`now()` }).where(eq(orders.id, orderId));
  }

  /** `forCoder`: also fill offerCard (HON-77); every other reader (customer, admin) gets none. */
  async load(where: SQL | undefined, limit = 1, order: 'newest' | 'oldest' = 'newest', forCoder = false): Promise<OrderDto[]> {
    const rows = await this.db
      .select({
        o: orders,
        customer,
        coder,
        coderAccepted: sql<number>`(select count(*)::int from ${orders} x where x.coder_user_id = ${orders.coderUserId} and x.status = 'ACCEPTED')`,
        paid: paidSql,
        held: heldSql,
        refunded: refundedSql,
      })
      .from(orders)
      .innerJoin(customer, eq(customer.id, orders.customerUserId))
      .leftJoin(coder, eq(coder.id, orders.coderUserId))
      .where(where)
      .orderBy(order === 'newest' ? desc(orders.createdAt) : asc(orders.createdAt))
      .limit(limit);
    return rows.map(({ o, customer: c, coder: k, coderAccepted, paid, held, refunded }) => ({
      id: o.id,
      status: o.status,
      tier: o.tier,
      menuItem: o.menuItem as OrderDto['menuItem'],
      title: o.title,
      prompt: o.prompt,
      templateId: o.templateId,
      framework: o.framework,
      brief: o.brief,
      priceVnd: o.priceVnd,
      priceQuotedAt: o.priceQuotedAt?.toISOString() ?? null,
      disputeReason: o.disputeReason,
      sandbox: o.sandbox,
      payoutVnd: o.payoutVnd,
      money: {
        paidVnd: Number(paid),
        heldVnd: Number(held),
        releasedVnd: Number(paid) - Number(held) - Number(refunded),
        refundedVnd: Number(refunded),
      },
      fundedAt: o.fundedAt?.toISOString() ?? null,
      etaHours: o.etaHours,
      offerCard: forCoder ? o.offerCard : null,
      customer: party(c),
      // rating stays null until customer reviews exist (S4), same as /v1/me.
      coder: k && { ...party(k), stats: { tier: k.tierOverride ?? coderTierFor(coderAccepted), completedOrders: coderAccepted, rating: null } },
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
    }));
  }
}
