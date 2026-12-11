"use client";

import * as React from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState, TableSkeleton } from "@/components/shared/state-blocks";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ProfileUser {
  id: string;
  name: string;
  email: string;
  role: string;
  teacherProfile?: {
    employeeId: string;
    department: string;
    designation: string;
  } | null;
}

export default function TeacherSettingsPage() {
  const [user, setUser] = React.useState<ProfileUser | null>(null);
  const [name, setName] = React.useState("");
  const [department, setDepartment] = React.useState("");
  const [designation, setDesignation] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  React.useEffect(() => {
    let active = true;
    fetch("/api/profile")
      .then(async (res) => {
        const json = (await res.json()) as { user?: ProfileUser; error?: string };
        if (!res.ok || !json.user) {
          throw new Error(json.error ?? "Failed to load profile.");
        }
        if (active) {
          setError(null);
          setUser(json.user);
          setName(json.user.name);
          setDepartment(json.user.teacherProfile?.department ?? "");
          setDesignation(json.user.teacherProfile?.designation ?? "");
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load profile.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, department, designation }),
      });
      const json = (await res.json()) as { user?: ProfileUser; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to update profile.");
      if (json.user) setUser(json.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Faculty Profile & Settings"
        description="Manage your faculty identity and departmental details."
      />
      {loading ? (
        <TableSkeleton rows={3} />
      ) : error && !user ? (
        <ErrorState
          description={error}
          onRetry={() => {
            setLoading(true);
            setReloadTick((t) => t + 1);
          }}
        />
      ) : (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Instructor Details</CardTitle>
            <CardDescription>
              Changes are persisted directly to your TrustWatch faculty record.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="teacher-name">Name</Label>
                <Input
                  id="teacher-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="teacher-emp-id">Faculty ID</Label>
                <Input
                  id="teacher-emp-id"
                  value={user?.teacherProfile?.employeeId ?? "—"}
                  disabled
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="teacher-dept">Department</Label>
                <Input
                  id="teacher-dept"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="teacher-desig">Designation</Label>
                <Input
                  id="teacher-desig"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="teacher-email">Email</Label>
                <Input id="teacher-email" value={user?.email ?? ""} disabled />
              </div>

              {error ? (
                <p className="text-xs text-destructive sm:col-span-2">{error}</p>
              ) : null}

              <div className="flex items-center gap-3 sm:col-span-2 pt-1">
                <Button type="submit" disabled={saving}>
                  {saving ? <Loader2 className="size-4 animate-spin" /> : null}
                  Save Profile
                </Button>
                {saved ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="size-4" />
                    Profile saved
                  </span>
                ) : null}
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
