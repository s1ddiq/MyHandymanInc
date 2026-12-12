ALTER TABLE "leads" ADD COLUMN "contractor_charge_cents" integer;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_contractor_charge_cents_nonnegative" CHECK ("leads"."contractor_charge_cents" >= 0);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "total_price_cents" integer;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_total_price_cents_nonnegative" CHECK ("leads"."total_price_cents" >= 0);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "stripe_fees_cents" integer;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_stripe_fees_cents_nonnegative" CHECK ("leads"."stripe_fees_cents" >= 0);
