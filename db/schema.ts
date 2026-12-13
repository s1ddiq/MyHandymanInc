import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

// Coordinates are normalized from 0 to 1 relative to the PDF page.
type SignatureBox = {
  page: number; // zero-based page index
  x: number;
  y: number;
  width: number;
  height: number;
};

export const technicians = pgTable("technicians", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
});

export const leads = pgTable(
  "leads",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    description: text("description").notNull(),
    notes: text("notes"),
    appointment: text("appointment"),
    job_details: text("job_details"),
    location: text("location"),
    customer_notes: text("customer_notes"),
    service: text("service").notNull(),
    customer_timeframe: text("customer_timeframe"),
    status: text("status").notNull().default("Potential"),
    technicianId: integer("technician_id").references(() => technicians.id, {
      onDelete: "set null",
    }),
    // Null means that no amount has been recorded for this job.
    completedPriceCents: integer("completed_price_cents"),
    contractorChargeCents: integer("contractor_charge_cents"),
    totalPriceCents: integer("total_price_cents"),
    stripeFeesCents: integer("stripe_fees_cents"),
    created_at: timestamp("created_at").defaultNow().notNull(),
    updated_at: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    check("leads_contractor_charge_cents_nonnegative", sql`${table.contractorChargeCents} >= 0`),
    check("leads_total_price_cents_nonnegative", sql`${table.totalPriceCents} >= 0`),
    check("leads_stripe_fees_cents_nonnegative", sql`${table.stripeFeesCents} >= 0`),
    check(
      "leads_completed_price_nonnegative",
      sql`${table.completedPriceCents} >= 0`,
    ),
  ],
);

export const accessCodes = pgTable("access_codes", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 255 }).notNull().unique(),

  signingRequestId: uuid("signing_request_id").references(
    () => signingRequests.id,
    { onDelete: "cascade" },
  ),

  isActive: boolean("is_active").notNull().default(true),
  usedAt: timestamp("used_at"),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const chatMessages = pgTable("chat_messages", {
  id: uuid("id").defaultRandom().primaryKey(),

  // Clerk user ID
  senderId: text("sender_id").notNull(),

  content: text("content"),

  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const chatAttachments = pgTable("chat_attachments", {
  id: uuid("id").defaultRandom().primaryKey(),

  messageId: uuid("message_id")
    .notNull()
    .references(() => chatMessages.id, {
      onDelete: "cascade",
    }),

  fileName: text("file_name").notNull(),
  filePath: text("file_path").notNull(),
  fileType: text("file_type"),
  fileSize: bigint("file_size", { mode: "number" }),

  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const chatMessageReads = pgTable("chat_message_reads", {
  id: uuid("id").defaultRandom().primaryKey(),

  messageId: uuid("message_id")
    .notNull()
    .references(() => chatMessages.id, {
      onDelete: "cascade",
    }),

  // Clerk user ID
  userId: text("user_id").notNull(),

  readAt: timestamp("read_at").defaultNow().notNull(),
});

// schema.ts — add this
export const signingRequests = pgTable("signing_requests", {
  id: uuid("id").defaultRandom().primaryKey(),
  tokenNumber: integer("token_number")
    .generatedAlwaysAsIdentity()
    .notNull()
    .unique(),

  leadId: integer("lead_id").references(() => leads.id, {
    onDelete: "set null",
  }),

  pdfPath: text("pdf_path").notNull(),
  pdfFileName: text("pdf_file_name"),
  signatureBox: jsonb("signature_box").$type<SignatureBox>(),
  signedPdfPath: text("signed_pdf_path"),
  signerName: text("signer_name"),
  signerEmail: text("signer_email"),
  status: text("status").notNull().default("pending"),
  signatureData: text("signature_data"),
  signedIp: text("signed_ip"),
  signedUserAgent: text("signed_user_agent"),
  sourceDomain: text("source_domain"),
  expiresAt: timestamp("expires_at").notNull(),
  signedAt: timestamp("signed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
