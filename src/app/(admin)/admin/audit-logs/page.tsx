"use client";

import * as React from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ScrollText,
  Search,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import {
  EmptyState,
  ErrorState,
  TableSkeleton,
} from "@/components/shared/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface AuditLogRow {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  ipAddress: string | null;
  createdAt: string;
  actor: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
}

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = React.useState<AuditLogRow[]>([]);
  const [actionFilter, setActionFilter] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  const reload = () => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  };

  React.useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (actionFilter.trim()) params.set("action", actionFilter.trim());
    params.set("page", String(page));
    params.set("pageSize", "20");

    fetch(`/api/admin/audit-logs?${params.toString()}`)
      .then(async (res) => {
        const json = (await res.json()) as {
          logs?: AuditLogRow[];
          total?: number;
          totalPages?: number;
          error?: string;
        };
        if (!res.ok) throw new Error(json.error ?? "Failed to load audit logs.");
        if (active) {
          setError(null);
          setLogs(json.logs ?? []);
          setTotal(json.total ?? 0);
          setTotalPages(json.totalPages ?? 1);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load audit logs."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [actionFilter, page, reloadTick]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Audit Logs"
        description="Immutable record of authentication, role changes, evaluations, and proctoring interventions."
        actions={
          <Button variant="outline" size="sm" asChild>
            <a href="/api/admin/export/audit" download>
              <Download className="size-4" />
              Export Audit CSV
            </a>
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="Filter by action (e.g. USER_LOGIN, INTERVENTION)..."
                aria-label="Filter audit logs by action"
                className="pl-9"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous audit log page"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <span className="font-mono text-xs text-muted-foreground">
                Page {page} of {totalPages} ({total} total)
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Next audit log page"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {loading && logs.length === 0 ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorState description={error} onRetry={reload} />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No audit events found"
          description="No audit events match the current filter."
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Audit Events</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {logs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-2 rounded-lg border border-border p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="font-mono">
                      {log.action}
                    </Badge>
                    {log.actor ? (
                      <Badge variant="outline" className="text-[10px]">
                        {log.actor.role}
                      </Badge>
                    ) : null}
                    {log.ipAddress ? (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        IP: {log.ipAddress}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    {log.actor?.name ?? "System"}{" "}
                    {log.actor?.email ? `(${log.actor.email})` : ""} ·{" "}
                    <span className="font-normal text-muted-foreground">
                      {log.targetType}
                      {log.targetId ? ` #${log.targetId}` : ""}
                    </span>
                  </p>
                </div>
                <span className="font-mono text-xs text-muted-foreground">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
