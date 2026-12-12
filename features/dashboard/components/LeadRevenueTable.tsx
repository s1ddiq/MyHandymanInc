"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTRPC } from "@/trpc/client";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const JOBS_PER_PAGE = 25;

const amountFields = [
  {
    name: "customerCharge",
    valueKey: "customerChargeCents",
    label: "Customer charge",
  },
  // { name: "totalPrice", valueKey: "totalPriceCents", label: "Invoice total" },
  {
    name: "contractorCharge",
    valueKey: "contractorChargeCents",
    label: "Contractor charge",
  },
  { name: "stripeFees", valueKey: "stripeFeesCents", label: "Stripe fees" },
] as const;

function netEarnings(job: {
  customerChargeCents: number | null;
  contractorChargeCents: number | null;
  stripeFeesCents: number | null;
}) {
  const { customerChargeCents, contractorChargeCents, stripeFeesCents } = job;

  // An unknown cost could overstate earnings. Enter 0 when there is no cost.
  if (
    customerChargeCents === null ||
    contractorChargeCents === null ||
    stripeFeesCents === null
  ) {
    return null;
  }

  return customerChargeCents - contractorChargeCents - stripeFeesCents;
}

export default function LeadRevenueTable({
  reviewOnly = false,
}: {
  reviewOnly?: boolean;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [recordedOnly, setRecordedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const revenueQuery = useQuery(trpc.leads.getRevenue.queryOptions());

  const exportCustomers = useMutation(
    trpc.leads.exportCustomers.mutationOptions({
      onSuccess: (csv) => {
        const url = URL.createObjectURL(
          new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      onError: () =>
        toast.error("Could not export customers. Please try again."),
    }),
  );

  const savePrice = useMutation(
    trpc.leads.saveJobAmounts.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: trpc.leads.getRevenue.queryKey(),
        });
        toast.success("Job amounts saved.");
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  function handleSave(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    if (savePrice.isPending) return;

    const amounts = new FormData(event.currentTarget);
    savePrice.mutate({
      id,
      customerCharge: String(amounts.get("customerCharge") ?? ""),
      contractorCharge: String(amounts.get("contractorCharge") ?? ""),
      totalPrice: String(amounts.get("totalPrice") ?? ""),
      stripeFees: String(amounts.get("stripeFees") ?? ""),
    });
  }

  if (revenueQuery.isPending) {
    return (
      <p role="status" className="p-6 text-muted-foreground">
        Loading job revenue…
      </p>
    );
  }

  if (!revenueQuery.data) {
    return (
      <div className="space-y-3 p-6">
        <p role="alert">Could not load job revenue.</p>
        <Button variant="outline" onClick={() => void revenueQuery.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const jobs = revenueQuery.data;
  // A recorded zero is distinct from a lead with no amount yet.
  const recorded = jobs.filter((job) => job.customerChargeCents !== null);
  const totalCents = recorded.reduce(
    (sum, job) => sum + (job.customerChargeCents ?? 0),
    0,
  );
  const earnings = recorded.map(netEarnings).filter((value) => value !== null);
  const netTotal = earnings.reduce((sum, value) => sum + value, 0);
  const query = search.trim().toLowerCase();
  const reviewJobs = jobs.filter((job) => {
    const hasAmount = amountFields.some(
      ({ valueKey }) => job[valueKey] !== null,
    );
    const hasMissingAmount = amountFields.some(
      ({ valueKey }) => job[valueKey] === null,
    );
    return (
      hasMissingAmount &&
      (hasAmount || job.status.toLowerCase() === "completed")
    );
  });
  const scope = reviewOnly ? reviewJobs : recordedOnly ? recorded : jobs;
  const matchingJobs = scope.filter((job) =>
    [job.name, job.service, job.status].some((value) =>
      value.toLowerCase().includes(query),
    ),
  );

  const pageCount = Math.max(1, Math.ceil(matchingJobs.length / JOBS_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * JOBS_PER_PAGE;
  const visible = matchingJobs.slice(start, start + JOBS_PER_PAGE);

  return (
    <section className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">
              {reviewOnly ? "Needs Review" : "Job Revenue"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {reviewOnly
                ? "Fill in missing amounts for completed jobs and jobs with a price or cost already entered."
                : "Track charges and costs for each job. Invoice total is for reference."}
            </p>
          </div>
          <Button
            variant="outline"
            disabled={exportCustomers.isPending}
            onClick={() => exportCustomers.mutate()}
          >
            {exportCustomers.isPending
              ? "Exporting…"
              : "Export all customers to CSV"}
          </Button>
        </header>

        {!reviewOnly && (
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border bg-background p-4">
              <dt className="text-sm text-muted-foreground">
                Customer charges
              </dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">
                {usd.format(totalCents / 100)}
              </dd>
            </div>
            <div className="rounded-xl border bg-background p-4">
              <dt className="text-sm text-muted-foreground">Net earnings</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">
                {earnings.length ? usd.format(netTotal / 100) : "—"}
              </dd>
              <p className="mt-1 text-xs text-muted-foreground">
                {earnings.length} {earnings.length === 1 ? "job" : "jobs"} with
                charges and costs entered
              </p>
            </div>
            <div className="rounded-xl border bg-background p-4">
              <dt className="text-sm text-muted-foreground">
                Jobs missing costs
              </dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">
                {recorded.length - earnings.length}
              </dd>
            </div>
          </dl>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Input
            type="search"
            aria-label="Search jobs"
            placeholder="Search customer, service, or status…"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            className="w-full sm:max-w-xs"
          />
          {!reviewOnly && (
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={recordedOnly}
                onChange={(event) => {
                  setRecordedOnly(event.target.checked);
                  setPage(1);
                }}
              />
              Recorded prices only
            </label>
          )}
        </div>

        {revenueQuery.isError && (
          <p role="alert" className="text-sm text-destructive">
            Revenue could not refresh. The last loaded results are shown.
          </p>
        )}

        <div className="overflow-x-auto rounded-xl border bg-background">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Lead job revenue</caption>
            <thead className="border-b bg-muted/40">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Customer
                </th>
                <th scope="col" className="px-4 py-3">
                  Service
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                {amountFields.map(({ name, label }) => (
                  <th
                    key={name}
                    scope="col"
                    className="whitespace-nowrap px-3 py-3"
                  >
                    {label}
                  </th>
                ))}
                <th scope="col" className="whitespace-nowrap px-3 py-3">
                  Net earnings
                </th>
                <th scope="col" className="px-3 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {visible.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-5 text-muted-foreground">
                    {reviewOnly && !query
                      ? "No jobs need review."
                      : "No matching jobs."}
                  </td>
                </tr>
              )}

              {visible.map((job) => {
                const saving =
                  savePrice.isPending && savePrice.variables?.id === job.id;
                const formId = `job-amounts-${job.id}`;
                const net = netEarnings(job);

                return (
                  <tr key={job.id}>
                    <th scope="row" className="px-4 py-3 font-medium">
                      {job.name}
                    </th>
                    <td className="px-4 py-3">{job.service}</td>
                    <td className="px-4 py-3 capitalize">{job.status}</td>
                    {amountFields.map(({ name, valueKey, label }) => {
                      const cents = job[valueKey];
                      return (
                        <td key={name} className="px-3 py-3">
                          <Input
                            key={cents ?? "empty"}
                            form={formId}
                            name={name}
                            inputMode="decimal"
                            aria-label={`${label} in US dollars for ${job.name}, lead ${job.id}`}
                            placeholder="—"
                            defaultValue={
                              cents === null ? "" : (cents / 100).toFixed(2)
                            }
                            className="h-8 w-24 tabular-nums"
                            disabled={saving}
                          />
                        </td>
                      );
                    })}
                    <td
                      className={`whitespace-nowrap px-3 py-3 font-semibold tabular-nums ${net !== null && net < 0 ? "text-destructive" : ""}`}
                    >
                      {net === null ? "—" : usd.format(net / 100)}
                    </td>
                    <td className="px-3 py-3">
                      <form
                        id={formId}
                        onSubmit={(event) => handleSave(event, job.id)}
                      >
                        <Button
                          type="submit"
                          size="sm"
                          variant="outline"
                          disabled={savePrice.isPending}
                        >
                          {saving ? "Saving…" : "Save"}
                        </Button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {matchingJobs.length > 0 && (
          <nav
            aria-label="Job pages"
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <p aria-live="polite" className="text-sm text-muted-foreground">
              Showing {start + 1}–{start + visible.length} of{" "}
              {matchingJobs.length} jobs
            </p>
            {pageCount > 1 && (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </Button>
                <span className="text-sm tabular-nums">
                  {currentPage} / {pageCount}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={currentPage === pageCount}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </nav>
        )}
        <p className="text-xs text-muted-foreground">
          Net earnings = customer charge − contractor charge − Stripe fees.
          Enter 0 for a cost that does not apply.
        </p>
      </div>
    </section>
  );
}
