"use client";

import * as React from "react";
import { Loader2, Search, Users } from "lucide-react";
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

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: "STUDENT" | "TEACHER" | "ADMIN";
  isActive: boolean;
  createdAt: string;
  studentProfile?: { usn: string; department: string } | null;
  teacherProfile?: { employeeId: string; department: string } | null;
  _count: { examinations: number; attempts: number };
}

export default function AdminUsersPage() {
  const [users, setUsers] = React.useState<AdminUserRow[]>([]);
  const [roleFilter, setRoleFilter] = React.useState<string>("");
  const [search, setSearch] = React.useState<string>("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [updatingId, setUpdatingId] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  const triggerReload = () => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  };

  React.useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (roleFilter) params.set("role", roleFilter);
    if (search.trim()) params.set("search", search.trim());

    fetch(`/api/admin/users?${params.toString()}`)
      .then(async (res) => {
        const json = (await res.json()) as {
          users?: AdminUserRow[];
          error?: string;
        };
        if (!res.ok) throw new Error(json.error ?? "Failed to load users.");
        if (active) {
          setError(null);
          setUsers(json.users ?? []);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load users.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [roleFilter, search, reloadTick]);

  const toggleActive = async (user: AdminUserRow) => {
    setUpdatingId(user.id);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, isActive: !user.isActive }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Unable to update user.");
      triggerReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update user.");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users & Role Management"
        description="Manage Student, Teacher, and Administrator accounts across the platform."
      />

      <Card>
        <CardContent className="pt-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or email..."
                aria-label="Search directory users"
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {["", "STUDENT", "TEACHER", "ADMIN"].map((r) => (
                <Button
                  key={r || "ALL"}
                  size="sm"
                  variant={roleFilter === r ? "default" : "outline"}
                  onClick={() => setRoleFilter(r)}
                >
                  {r || "All Roles"}
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {loading && users.length === 0 ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorState description={error} onRetry={triggerReload} />
      ) : users.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No matching users"
          description="Try clearing your search or role filter."
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Directory Accounts ({users.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="pb-3 font-medium">Name</th>
                    <th className="pb-3 font-medium">Email</th>
                    <th className="pb-3 font-medium">USN / Faculty ID</th>
                    <th className="pb-3 font-medium">Role</th>
                    <th className="pb-3 font-medium">Activity</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {users.map((u) => {
                    const identifier =
                      u.studentProfile?.usn ??
                      u.teacherProfile?.employeeId ??
                      "—";
                    return (
                      <tr key={u.id} className="hover:bg-secondary/40">
                        <td className="py-3.5 font-medium text-foreground">
                          {u.name}
                        </td>
                        <td className="py-3.5 text-muted-foreground">{u.email}</td>
                        <td className="py-3.5 font-mono text-xs">{identifier}</td>
                        <td className="py-3.5">
                          <Badge variant="default">{u.role}</Badge>
                        </td>
                        <td className="py-3.5 font-mono text-xs text-muted-foreground">
                          {u.role === "TEACHER"
                            ? `${u._count.examinations} exams`
                            : u.role === "STUDENT"
                              ? `${u._count.attempts} attempts`
                              : "Admin"}
                        </td>
                        <td className="py-3.5">
                          <Badge variant={u.isActive ? "success" : "destructive"}>
                            {u.isActive ? "Active" : "Suspended"}
                          </Badge>
                        </td>
                        <td className="py-3.5 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={updatingId === u.id}
                            onClick={() => toggleActive(u)}
                          >
                            {updatingId === u.id ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : u.isActive ? (
                              "Suspend"
                            ) : (
                              "Activate"
                            )}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="space-y-3 md:hidden">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="rounded-lg border border-border p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-foreground">{u.name}</span>
                    <Badge variant={u.isActive ? "success" : "destructive"}>
                      {u.isActive ? "Active" : "Suspended"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{u.email}</p>
                  <div className="flex items-center justify-between pt-1">
                    <Badge variant="default">{u.role}</Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={updatingId === u.id}
                      onClick={() => toggleActive(u)}
                    >
                      {u.isActive ? "Suspend" : "Activate"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
