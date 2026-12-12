ALTER TABLE "leads" ADD CONSTRAINT "leads_completed_price_nonnegative" CHECK ("leads"."completed_price_cents" >= 0);
