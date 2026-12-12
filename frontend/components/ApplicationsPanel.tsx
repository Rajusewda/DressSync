"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, ErrorState, Skeleton, StatusBadge } from "@/components/ui";
import { api, isNetworkError } from "@/lib/api";
import { cn } from "@/lib/format";
import { toast } from "@/lib/toast";

type Kind = "sellers" | "delivery-partners";
type Status = "pending" | "approved" | "rejected" | "suspended";
type Row = { id: number; status: string; name: string; email: string; store_name?: string; phone?: string };

const FILTERS: Status[] = ["pending", "approved", "rejected", "suspended"];

/** Lists seller / delivery-partner applications and lets an admin approve, reject or suspend them. */
export default function ApplicationsPanel({
  kind,
  title,
  defaultFilter = "pending",
  showFilters = true,
  limit,
  onChanged,
}: {
  kind: Kind;
  title: string;
  defaultFilter?: Status;
  showFilters?: boolean;
  limit?: number;
  onChanged?: () => void;
}) {
  const [filter, setFilter] = useState<Status>(defaultFilter);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<{ message: string; network: boolean } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    api<Row[]>(`/api/admin/${kind}?status=${filter}`)
      .then((d) => { if (active) { setRows(d); setError(null); } })
      .catch((e: Error) => active && setError({ message: e.message, network: isNetworkError(e) }));
    return () => { active = false; };
  }, [kind, filter, reload]);

  const act = useCallback(async (row: Row, status: "approved" | "rejected" | "suspended") => {
    let reason = "";
    if (status !== "approved") {
      const answer = window.prompt("Optional note to include in the email to the applicant:");
      if (answer === null) return; // cancelled
      reason = answer;
    }
    setBusy(row.id);
    try {
      await api(`/api/admin/${kind}/${row.id}/status`, { method: "POST", body: { status, reason: reason || null } });
      toast(`${row.store_name || row.name} ${status}`);
      setReload((n) => n + 1);
      onChanged?.();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Action failed", "error");
    } finally {
      setBusy(null);
    }
  }, [kind, onChanged]);

  const shown = rows && limit ? rows.slice(0, limit) : rows;

  return (
    <section aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {showFilters && (
          <div className="flex flex-wrap gap-2" role="group" aria-label={`Filter ${title} by status`}>
            {FILTERS.map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => { setRows(null); setFilter(f); }} className={cn("chip capitalize")}>{f}</button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4">
        {error ? (
          <ErrorState compact message={error.message} network={error.network} onRetry={() => { setError(null); setRows(null); setReload((n) => n + 1); }} />
        ) : !shown ? (
          <Skeleton className="h-40" />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto rounded-2xl border border-line bg-white md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-mist text-xs uppercase tracking-wide text-muted">
                  <tr><th className="px-4 py-3">Applicant</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {shown.length === 0 && <tr><td colSpan={4} className="px-4 py-10 text-center text-muted">No {filter} applications.</td></tr>}
                  {shown.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3"><p className="font-medium">{r.store_name || r.name}</p>{r.store_name && <p className="text-xs text-muted">{r.name}</p>}{r.phone && <p className="text-xs text-muted">{r.phone}</p>}</td>
                      <td className="px-4 py-3 break-all">{r.email}</td>
                      <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                      <td className="px-4 py-3"><Actions row={r} busy={busy === r.id} onAct={act} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mobile cards */}
            <ul className="space-y-3 md:hidden">
              {shown.length === 0 && <li><Alert tone="info">No {filter} applications.</Alert></li>}
              {shown.map((r) => (
                <li key={r.id} className="card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><p className="font-medium">{r.store_name || r.name}</p><p className="break-all text-xs text-muted">{r.email}</p></div>
                    <StatusBadge status={r.status} />
                  </div>
                  <div className="mt-3"><Actions row={r} busy={busy === r.id} onAct={act} /></div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

function Actions({ row, busy, onAct }: { row: Row; busy: boolean; onAct: (row: Row, s: "approved" | "rejected" | "suspended") => void }) {
  return (
    <div className="flex flex-wrap justify-end gap-2 max-md:justify-start">
      {row.status !== "approved" && <button type="button" disabled={busy} onClick={() => onAct(row, "approved")} className="btn btn-primary btn-sm">Approve</button>}
      {row.status === "pending" && <button type="button" disabled={busy} onClick={() => onAct(row, "rejected")} className="btn btn-outline btn-sm">Reject</button>}
      {row.status === "approved" && <button type="button" disabled={busy} onClick={() => onAct(row, "suspended")} className="btn btn-outline btn-sm">Suspend</button>}
    </div>
  );
}
