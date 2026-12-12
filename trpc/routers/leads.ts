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
import { leads } from "@/db/schema";
import { desc, eq, getTableColumns, ne } from "drizzle-orm";
import { getCurrentRole } from "@/lib/utils/roles";

// Keep revenue out of the general lead responses used by sales reps.
const { completedPriceCents, ...leadColumns } = getTableColumns(leads);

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

export const leadsRouter = createTRPCRouter({
  getRevenue: adminProcedure.query(async () =>
    db
      .select({
        id: leads.id,
        name: leads.name,
        service: leads.service,
        status: leads.status,
        completedPriceCents,
      })
      .from(leads)
      .orderBy(desc(leads.created_at), desc(leads.id)),
  ),

  saveCompletedPrice: adminProcedure
    .input(
      z.object({
        id: z.number().int().positive().max(2_147_483_647),
        amount: completedPriceInput,
      }),
    )
    .mutation(async ({ input }) => {
      const [updated] = await db
        .update(leads)
        .set({ completedPriceCents: input.amount, updated_at: new Date() })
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
