-- HON-76 A1: fit check of a brief (nullable: older jobs read back as "no check") and the log of AI calls.
ALTER TABLE "core"."brief_jobs" ADD COLUMN "scope_check" jsonb;
--> statement-breakpoint
CREATE TABLE "core"."ai_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task" text NOT NULL,
	"model" text,
	"ref_id" text,
	"ok" boolean NOT NULL,
	"error" text,
	"prompt_tokens" integer,
	"completion_tokens" integer,
	"latency_ms" integer NOT NULL,
	"accepted" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ai_calls_task_created_idx" ON "core"."ai_calls" USING btree ("task","created_at");
