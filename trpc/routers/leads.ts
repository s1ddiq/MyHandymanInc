import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  createTRPCRouter,
  adminProcedure,
  staffProcedure,
  salesRepProcedure,
} from "../init";
import { createLeadSchema } from "@/lib/validators/lead";
import { db } from "@/db";
import { leads, technicians } from "@/db/schema";
import { desc, eq, getTableColumns, ne } from "drizzle-orm";
import { getCurrentRole } from "@/lib/utils/roles";

// Keep admin-only fields out of the general lead responses used by sales reps.
const {
  completedPriceCents,
  contractorChargeCents,
  totalPriceCents,
  stripeFeesCents,
  technicianId,
  ...leadColumns
} = getTableColumns(leads);

const completedPriceInput = z
  .string()
  .trim()
  .regex(
    /^(?:[0-9]{1,8}(?:\.[0-9]{1,2})?)?$/,
    "Enter a dollar amount with up to two decimals.",
  )
  .transform((value) => {
    if (!value) return null;
    // Parse the two parts independently to avoid floating-point rounding.
    const [dollars, cents = ""] = value.split(".");
    return Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
  })
  .pipe(
    z.number().int().max(2_147_483_647, "The amount is too large.").nullable(),
  );

// Quote CSV cells and neutralize spreadsheet formulas in customer-entered text.
function csvCell(value: string | number | Date | null) {
  if (value === null) return "";
  if (typeof value === "number") return String(value);

  let text = value instanceof Date ? value.toISOString() : value;
  if (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(text)) {
    text = "'" + text;
  }

  return '"' + text.replaceAll('"', '""') + '"';
}

const recordId = z.number().int().positive().max(2_147_483_647);

export const leadsRouter = createTRPCRouter({
  getTechnicianJobs: adminProcedure.query(async () => {
    const [roster, jobs] = await Promise.all([
      db.select().from(technicians).orderBy(technicians.name, technicians.id),
      db
        .select({
          id: leads.id,
          name: leads.name,
          service: leads.service,
          status: leads.status,
          technicianId,
        })
        .from(leads)
        .orderBy(desc(leads.created_at), desc(leads.id)),
    ]);

    return { roster, jobs };
  }),

  createTechnician: adminProcedure
    .input(z.object({ name: z.string().trim().min(1).max(100) }))
    .mutation(async ({ input }) => {
      const [technician] = await db.insert(technicians).values(input).returning();
      return technician;
    }),

  assignTechnician: adminProcedure
    .input(z.object({ leadId: recordId, technicianId: recordId.nullable() }))
    .mutation(async ({ input }) => {
      if (input.technicianId !== null) {
        const [technician] = await db
          .select({ id: technicians.id })
          .from(technicians)
          .where(eq(technicians.id, input.technicianId));

        if (!technician) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Technician not found." });
        }
      }

      const [job] = await db
        .update(leads)
        .set({ technicianId: input.technicianId, updated_at: new Date() })
        .where(eq(leads.id, input.leadId))
        .returning({ id: leads.id, technicianId });

      if (!job) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Lead not found." });
      }

      return job;
    }),

  exportCustomers: adminProcedure.mutation(async () => {
    const customers = await db
      .select({ lead: getTableColumns(leads), technicianName: technicians.name })
      .from(leads)
      .leftJoin(technicians, eq(technicians.id, technicianId))
      .orderBy(leads.id);
    const columns = getTableColumns(leads);
    const keys = Object.keys(columns) as (keyof typeof columns)[];
    const header = keys.map((key) =>
      key === "completedPriceCents" ? "customer_charge_cents" : columns[key].name,
    );

    return [
      [...header, "technician_name"].map(csvCell).join(","),
      ...customers.map(({ lead, technicianName }) =>
        [...keys.map((key) => csvCell(lead[key])), csvCell(technicianName)].join(","),
      ),
    ].join("\r\n");
  }),

  getRevenue: adminProcedure.query(async () =>
    db
      .select({
        id: leads.id,
        name: leads.name,
        service: leads.service,
        status: leads.status,
        customerChargeCents: completedPriceCents,
        contractorChargeCents,
        totalPriceCents,
        stripeFeesCents,
      })
      .from(leads)
      .orderBy(desc(leads.created_at), desc(leads.id)),
  ),

  saveJobAmounts: adminProcedure
    .input(
      z.object({
        id: z.number().int().positive().max(2_147_483_647),
        customerCharge: completedPriceInput,
        contractorCharge: completedPriceInput,
        totalPrice: completedPriceInput,
        stripeFees: completedPriceInput,
      }),
    )
    .mutation(async ({ input }) => {
      const [updated] = await db
        .update(leads)
        // Save the whole job breakdown in one update.
        .set({
          completedPriceCents: input.customerCharge,
          contractorChargeCents: input.contractorCharge,
          totalPriceCents: input.totalPrice,
          stripeFeesCents: input.stripeFees,
          updated_at: new Date(),
        })
        .where(eq(leads.id, input.id))
        .returning({ id: leads.id });
      if (!updated) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Lead not found." });
      }
      return updated;
    }),

  create: staffProcedure.input(createLeadSchema).mutation(async ({ input }) => {
    try {
      await db.insert(leads).values(input);
      return {
        success: true,
      };
    } catch (error) {
      console.error("Insert failed:", error);
      return {
        success: false,
      };
    }
  }),

  update: staffProcedure
    .input(
      z.object({
        id: z.number(),
        data: createLeadSchema.partial(),
      }),
    )
    .mutation(async ({ input }) => {
      try {
        await db.update(leads).set(input.data).where(eq(leads.id, input.id));
        return {
          success: true,
        };
      } catch (error) {
        console.error("Update failed:", error);
        return {
          success: false,
        };
      }
    }),

  // Updated submit procedure to include job_details
  submit: salesRepProcedure
    .input(
      z.object({
        id: z.number(),
        notes: z.string().optional(),
        appointment: z.string().optional(),
        job_details: z.string().optional(), // ADD THIS
      }),
    )
    .mutation(async ({ input }) => {
      try {
        await db
          .update(leads)
          .set({
            notes: input.notes,
            appointment: input.appointment,
            job_details: input.job_details, // ADD THIS
            status: "Submitted",
          })
          .where(eq(leads.id, input.id));

        return {
          success: true,
        };
      } catch (error) {
        console.error("Submit failed:", error);
        return {
          success: false,
        };
      }
    }),

  delete: staffProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      try {
        await db.delete(leads).where(eq(leads.id, input.id));
        return {
          success: true,
        };
      } catch (error) {
        console.error("Delete failed:", error);
        return {
          success: false,
        };
      }
    }),

  getPublic: staffProcedure.query(async () => {
    const role = await getCurrentRole();

    try {
      if (role === "sales_rep") {
        // Show leads that are NOT "Submitted"
        const leadsData = await db
          .select(leadColumns)
          .from(leads)
          .where(ne(leads.status, "Submitted"));
        return leadsData;
      }
      // For staff/admin, show all leads
      const leadsData = await db.select(leadColumns).from(leads);
      return leadsData;
    } catch (error) {
      console.error("Failed to fetch leads:", error);
      return [];
    }
  }),
});
