-- HON-67 home (HON-74): content of the clickable sketch the AI writes with the brief. Nullable: older jobs read back as "no preview".
ALTER TABLE "core"."brief_jobs" ADD COLUMN "preview" jsonb;
