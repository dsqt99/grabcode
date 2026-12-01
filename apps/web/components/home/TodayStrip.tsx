'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toViewOrder, type Order } from '@grabcode/contracts';
import { useAuth } from '@grabcode/auth-ui';
import { listOrders, ordersApiEnabled } from '../../lib/api';
import { customerTodo, statusInput, statusView } from '../../lib/orderStatus';

interface Today {
  order: Order;
  /** What the customer has to do now; null = the order is moving without them. */
  todo: string | null;
  label: string;
  /** Other orders that are still open. */
  others: number;
}

const OPEN = new Set(['DRAFT', 'FUNDED', 'DISPATCHED', 'IN_PROGRESS', 'DELIVERED', 'DISPUTED']);

/**
 * The home page knows a returning customer (HON-67 home): the first thing they see is where their own order stands
 * and what they have to do next, taken from their real orders. Nothing is shown to visitors, to customers without an
 * open order, or when the list cannot be loaded.
 */
export default function TodayStrip() {
  const { status, me } = useAuth();
  const [today, setToday] = useState<Today | null>(null);

  useEffect(() => {
    if (!ordersApiEnabled || status !== 'authed' || !me) return setToday(null);
    let live = true;
    listOrders().then(
      (all) => {
        if (!live) return;
        // scope=mine also returns orders the user works on as a coder.
        const mine = all
          .filter((o) => o.customer.id === me.id && OPEN.has(o.status))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .map((o) => {
            const order = toViewOrder(o);
            const input = statusInput(order);
            return { order, todo: customerTodo(input), label: statusView(input).label };
          });
        // An order waiting for the customer comes first; otherwise the one that moved last.
        const pick = mine.find((x) => x.todo) ?? mine[0];
        setToday(pick ? { ...pick, others: mine.length - 1 } : null);
      },
      () => live && setToday(null),
    );
    return () => {
      live = false;
    };
  }, [status, me]);

  if (!today || !me) return null;
  const { order, todo, label, others } = today;
  return (
    <aside aria-label="Đơn của bạn" className="home-rise mb-6 flex flex-col gap-3 rounded-2xl bg-white/8 p-4 ring-1 ring-inset ring-white/15 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm text-stone-300">Chào {me.name}, đơn của bạn:</p>
        <p className="mt-0.5 font-display font-bold text-white">
          <span className="tabular-nums">{order.id}</span> · <span className="break-words">{order.title}</span>
        </p>
        <p className={`mt-1 flex items-center gap-1.5 text-sm font-semibold ${todo ? 'text-amber-300' : 'text-brand-200'}`}>
          <span className="material-symbols-outlined text-[18px]!" aria-hidden>{todo ? 'notification_important' : 'progress_activity'}</span>
          {todo ?? label}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Link href={`/order/${order.id}`} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white px-4 font-display text-sm font-semibold text-brand-900 hover:bg-brand-50">
          Mở đơn
          <span className="material-symbols-outlined text-[18px]!" aria-hidden>arrow_forward</span>
        </Link>
        {others > 0 && (
          <Link href="/orders" className="inline-flex min-h-[44px] items-center px-2 text-sm font-semibold text-brand-200 underline underline-offset-2 hover:text-white">
            và {others} đơn khác
          </Link>
        )}
      </div>
    </aside>
  );
}
