ALTER TABLE "signing_requests" DROP CONSTRAINT "signing_requests_token_unique";--> statement-breakpoint
ALTER TABLE "signing_requests" ALTER COLUMN "lead_id" SET DATA TYPE integer;--> statement-breakpoint
ALTER TABLE "signing_requests" ALTER COLUMN "lead_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "access_codes" ADD COLUMN "signing_request_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "completed_price_cents" integer;--> statement-breakpoint
ALTER TABLE "signing_requests" ADD COLUMN "token_number" integer NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "signing_requests_token_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "signing_requests" ADD COLUMN "signature_box" jsonb;--> statement-breakpoint
ALTER TABLE "signing_requests" ADD COLUMN "signed_pdf_path" text;--> statement-breakpoint
ALTER TABLE "access_codes" ADD CONSTRAINT "access_codes_signing_request_id_signing_requests_id_fk" FOREIGN KEY ("signing_request_id") REFERENCES "public"."signing_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_requests" DROP COLUMN "token";--> statement-breakpoint
ALTER TABLE "signing_requests" ADD CONSTRAINT "signing_requests_token_number_unique" UNIQUE("token_number");