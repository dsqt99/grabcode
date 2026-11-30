-- HON-69: the AI's pack proposal + reason, follow-up questions, the customer's answers, and the step the AI is on.
-- All nullable: briefs made before this migration read back as "no proposal, no questions, no stage".
ALTER TABLE "core"."brief_jobs" ADD COLUMN "recommended_item" text;--> statement-breakpoint
ALTER TABLE "core"."brief_jobs" ADD COLUMN "recommend_reason" text;--> statement-breakpoint
ALTER TABLE "core"."brief_jobs" ADD COLUMN "questions" jsonb;--> statement-breakpoint
ALTER TABLE "core"."brief_jobs" ADD COLUMN "answers" jsonb;--> statement-breakpoint
ALTER TABLE "core"."brief_jobs" ADD COLUMN "stage" text;
