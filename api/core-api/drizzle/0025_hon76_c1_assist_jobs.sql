CREATE TABLE "core"."ai_assist_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" text NOT NULL,
	"user_id" uuid,
	"kind" text NOT NULL,
	"ref_message_id" uuid,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"result" jsonb,
	"input" text,
	"ai_call_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core"."ai_assist_jobs" ADD CONSTRAINT "ai_assist_jobs_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "core"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."ai_assist_jobs" ADD CONSTRAINT "ai_assist_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "core"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_assist_jobs_order_idx" ON "core"."ai_assist_jobs" USING btree ("order_id","created_at");