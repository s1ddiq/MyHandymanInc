"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTRPC } from "@/trpc/client";

const PAGE_SIZE = 25;
const selectClassName =
  "h-9 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";

export default function TechnicianJobsView() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const options = trpc.leads.getTechnicianJobs.queryOptions();

  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [technicianFilter, setTechnicianFilter] = useState("all");
  const [page, setPage] = useState(1);

  const assignments = useQuery(options);
  const create = useMutation(
    trpc.leads.createTechnician.mutationOptions({
      onSuccess: async () => {
        setName("");
        await queryClient.invalidateQueries({ queryKey: options.queryKey });
        toast.success("Technician added.");
      },
      onError: (error) => toast.error(error.message),
    }),
  );
  const assign = useMutation(
    trpc.leads.assignTechnician.mutationOptions({
      onSuccess: async (job) => {
        // Reflect the saved assignment even if the follow-up refresh fails.
        queryClient.setQueryData(options.queryKey, (data) =>
          data && {
            ...data,
            jobs: data.jobs.map((item) =>
              item.id === job.id ? { ...item, technicianId: job.technicianId } : item,
            ),
          },
        );
        await queryClient.invalidateQueries({ queryKey: options.queryKey });
        toast.success(job.technicianId === null ? "Assignment cleared." : "Technician assigned.");
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim() && !create.isPending) create.mutate({ name });
  }

  function filterByTechnician(value: string) {
    setTechnicianFilter(value);
    setPage(1);
  }

  const roster = assignments.data?.roster ?? [];
  const jobs = assignments.data?.jobs ?? [];
  const counts = new Map<number, number>();
  const technicianNames = new Map(roster.map((technician) => [technician.id, technician.name]));

  for (const job of jobs) {
    if (job.technicianId !== null) {
      counts.set(job.technicianId, (counts.get(job.technicianId) ?? 0) + 1);
    }
  }

  // Apply the search and technician filter before paging through the matches.
  const query = search.trim().toLowerCase();
  const filteredJobs = jobs.filter((job) => {
    const assignment = job.technicianId === null ? "unassigned" : String(job.technicianId);
    const technicianName = job.technicianId === null
      ? ""
      : technicianNames.get(job.technicianId) ?? "";
    return (
      (technicianFilter === "all" || technicianFilter === assignment) &&
      [job.name, job.service, job.status, technicianName].some((text) =>
        text.toLowerCase().includes(query),
      )
    );
  });
  const pageCount = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visibleJobs = filteredJobs.slice(start, start + PAGE_SIZE);

  return (
    <section className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <div className="mx-auto max-w-7xl space-y-6">
        <header>
          <h1 className="text-2xl font-bold">Technicians</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Add technicians, assign them to customer jobs, and see each person’s work.
          </p>
        </header>

        {assignments.isPending && <p role="status">Loading technicians and jobs…</p>}
        {assignments.isError && (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm text-destructive">
              Could not refresh technicians and jobs.
            </p>
            <Button variant="outline" onClick={() => void assignments.refetch()}>
              Try again
            </Button>
          </div>
        )}

        {assignments.data && (
          <>
            <section className="space-y-3" aria-labelledby="technician-roster">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h2 id="technician-roster" className="text-lg font-semibold">
                  Technician roster
                </h2>
                <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-2">
                  <Input
                    aria-label="Technician name"
                    className="w-52"
                    placeholder="Technician name"
                    required
                    maxLength={100}
                    value={name}
                    disabled={create.isPending}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <Button type="submit" disabled={create.isPending || !name.trim()}>
                    {create.isPending ? "Adding…" : "Add technician"}
                  </Button>
                </form>
              </div>
              <div className="overflow-x-auto rounded-xl border bg-background">
                <table className="w-full text-left text-sm">
                  <thead className="border-b bg-muted/40">
                    <tr>
                      <th scope="col" className="px-4 py-3">Technician</th>
                      <th scope="col" className="px-4 py-3">Assigned jobs</th>
                      <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {roster.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-4 py-5 text-muted-foreground">
                          Add your first technician to start assigning jobs.
                        </td>
                      </tr>
                    )}
                    {roster.map((technician) => (
                      <tr key={technician.id}>
                        <th scope="row" className="px-4 py-2 font-medium">{technician.name}</th>
                        <td className="px-4 py-2 tabular-nums">{counts.get(technician.id) ?? 0}</td>
                        <td className="px-4 py-2 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`View jobs for ${technician.name}`}
                            onClick={() => {
                              setSearch("");
                              filterByTechnician(String(technician.id));
                            }}
                          >
                            View jobs
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-3" aria-labelledby="job-assignments">
              <h2 id="job-assignments" className="text-lg font-semibold">Job assignments</h2>
              <div className="flex flex-wrap items-center gap-3">
                <Input
                  type="search"
                  aria-label="Search job assignments"
                  placeholder="Search customer, service, status, or technician…"
                  className="w-full sm:max-w-sm"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
                <select
                  aria-label="Filter jobs by technician"
                  className={selectClassName}
                  value={technicianFilter}
                  onChange={(event) => filterByTechnician(event.target.value)}
                >
                  <option value="all">All technicians</option>
                  <option value="unassigned">Unassigned jobs</option>
                  {roster.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </div>

              <div className="overflow-x-auto rounded-xl border bg-background">
                <table className="w-full text-left text-sm">
                  <thead className="border-b bg-muted/40">
                    <tr>
                      <th scope="col" className="px-4 py-3">Customer</th>
                      <th scope="col" className="px-4 py-3">Service</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="px-4 py-3">Assigned technician</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {visibleJobs.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-4 py-5 text-muted-foreground">
                          No matching jobs.
                        </td>
                      </tr>
                    )}
                    {visibleJobs.map((job) => (
                      <tr key={job.id}>
                        <th scope="row" className="px-4 py-2 font-medium">{job.name}</th>
                        <td className="px-4 py-2">{job.service}</td>
                        <td className="px-4 py-2">{job.status}</td>
                        <td className="px-4 py-2">
                          <select
                            aria-label={`Assigned technician for ${job.name}, lead ${job.id}`}
                            className={selectClassName}
                            value={job.technicianId ?? ""}
                            disabled={assign.isPending || (roster.length === 0 && job.technicianId === null)}
                            onChange={(event) => {
                              const value = event.target.value;
                              assign.mutate({
                                leadId: job.id,
                                technicianId: value ? Number(value) : null,
                              });
                            }}
                          >
                            <option value="">Unassigned</option>
                            {roster.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                          </select>
                          {assign.isPending && assign.variables?.leadId === job.id && (
                            <span role="status" className="ml-2 text-xs text-muted-foreground">Saving…</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {filteredJobs.length > 0 && (
                <nav aria-label="Job assignment pages" className="flex flex-wrap items-center justify-between gap-3">
                  <p aria-live="polite" className="text-sm text-muted-foreground">
                    Showing {start + 1}–{start + visibleJobs.length} of {filteredJobs.length} jobs
                  </p>
                  {pageCount > 1 && (
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
                        Previous
                      </Button>
                      <span className="text-sm tabular-nums">{currentPage} / {pageCount}</span>
                      <Button size="sm" variant="outline" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>
                        Next
                      </Button>
                    </div>
                  )}
                </nav>
              )}
            </section>
          </>
        )}
      </div>
    </section>
  );
}
