-- HON-73: client key of POST /v1/orders, unique per customer so a retry after a lost response returns the same order.
-- Nullable: old orders and clients that send no key; NULLs never conflict in a unique index.
ALTER TABLE "core"."orders" ADD COLUMN "idempotency_key" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_customer_idempotency_key_idx" ON "core"."orders" USING btree ("customer_user_id","idempotency_key");