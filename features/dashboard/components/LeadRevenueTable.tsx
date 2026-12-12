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

export default function LeadRevenueTable() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [recordedOnly, setRecordedOnly] = useState(false);
  const revenueQuery = useQuery(trpc.leads.getRevenue.queryOptions());

  const savePrice = useMutation(
    trpc.leads.saveCompletedPrice.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: trpc.leads.getRevenue.queryKey(),
        });
        toast.success("Job amount saved.");
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  function handleSave(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    if (savePrice.isPending) return;

    const amount = new FormData(event.currentTarget).get("completedPrice");
    if (typeof amount === "string") savePrice.mutate({ id, amount });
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
  const recorded = jobs.filter((job) => job.completedPriceCents !== null);
  const totalCents = recorded.reduce(
    (sum, job) => sum + (job.completedPriceCents ?? 0),
    0,
  );
  const query = search.trim().toLowerCase();
  const visible = (recordedOnly ? recorded : jobs).filter((job) =>
    [job.name, job.service, job.status].some((value) =>
      value.toLowerCase().includes(query),
    ),
  );

  return (
    <section className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <div className="mx-auto max-w-6xl space-y-5">
        <header>
          <h1 className="text-2xl font-bold">Job Revenue</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Record what you collected for each job.
          </p>
        </header>

        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border bg-background p-4">
            <dt className="text-sm text-muted-foreground">Recorded revenue</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">
              {usd.format(totalCents / 100)}
            </dd>
          </div>
          <div className="rounded-xl border bg-background p-4">
            <dt className="text-sm text-muted-foreground">
              Jobs with a recorded price
            </dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">
              {recorded.length}
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center gap-3">
          <Input
            type="search"
            aria-label="Search jobs"
            placeholder="Search customer, service, or status…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-full sm:max-w-xs"
          />
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={recordedOnly}
              onChange={(event) => setRecordedOnly(event.target.checked)}
            />
            Recorded prices only
          </label>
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
                <th scope="col" className="px-4 py-3">
                  Completed price
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {visible.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-5 text-muted-foreground">
                    No matching jobs.
                  </td>
                </tr>
              )}

              {visible.map((job) => {
                const saving =
                  savePrice.isPending && savePrice.variables?.id === job.id;

                return (
                  <tr key={job.id}>
                    <th scope="row" className="px-4 py-3 font-medium">
                      {job.name}
                    </th>
                    <td className="px-4 py-3">{job.service}</td>
                    <td className="px-4 py-3 capitalize">{job.status}</td>
                    <td className="px-4 py-3">
                      <form
                        className="flex items-center gap-2"
                        onSubmit={(event) => handleSave(event, job.id)}
                      >
                        <span aria-hidden="true">$</span>
                        <Input
                          key={job.completedPriceCents ?? "unrecorded"}
                          name="completedPrice"
                          inputMode="decimal"
                          aria-label={`Completed price in US dollars for ${job.name}, lead ${job.id}`}
                          placeholder="Unrecorded"
                          defaultValue={
                            job.completedPriceCents === null
                              ? ""
                              : (job.completedPriceCents / 100).toFixed(2)
                          }
                          className="h-8 w-28 tabular-nums"
                        />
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
        <p className="text-xs text-muted-foreground">
          Clear an amount and save to remove it from the total.
        </p>
      </div>
    </section>
  );
}
