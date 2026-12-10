ALTER TABLE "core"."orders" ADD COLUMN "offer_card" jsonb;--> statement-breakpoint
ALTER TABLE "core"."orders" ADD COLUMN "kickoff" jsonb;--> statement-breakpoint
ALTER TABLE "core"."orders" ADD COLUMN "offer_aid_call_id" uuid;