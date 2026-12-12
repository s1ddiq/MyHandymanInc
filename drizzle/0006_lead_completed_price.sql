ALTER TABLE "leads" ADD COLUMN "completed_price_cents" integer;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_completed_price_nonnegative" CHECK ("leads"."completed_price_cents" >= 0);
