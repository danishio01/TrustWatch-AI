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
import { Switch } from "@/components/ui/switch";

interface StudentProfileData {
  id: string;
  name: string;
  email: string;
  studentProfile?: {
    usn: string;
    department: string;
    semester: string;
  } | null;
}

export default function StudentProfilePage() {
  const [user, setUser] = React.useState<StudentProfileData | null>(null);
  const [name, setName] = React.useState("");
  const [department, setDepartment] = React.useState("");
  const [semester, setSemester] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  const [emailAlerts, setEmailAlerts] = React.useState(true);
  const [precheckReminder, setPrecheckReminder] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    fetch("/api/profile")
      .then(async (res) => {
        const json = (await res.json()) as {
          user?: StudentProfileData;
          error?: string;
        };
        if (!res.ok || !json.user) {
          throw new Error(json.error ?? "Failed to load profile.");
        }
        if (active) {
          setError(null);
          setUser(json.user);
          setName(json.user.name);
          setDepartment(json.user.studentProfile?.department ?? "");
          setSemester(json.user.studentProfile?.semester ?? "");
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
        body: JSON.stringify({ name, department, semester }),
      });
      const json = (await res.json()) as {
        user?: StudentProfileData;
        error?: string;
      };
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
        title="Profile & Settings"
        description="Manage your candidate profile and examination preferences."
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
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle>Candidate Information</CardTitle>
              <CardDescription>
                Institutional identity synchronized with your TrustWatch record.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="stu-name">Full Name</Label>
                    <Input
                      id="stu-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="stu-usn">USN (University Seat Number)</Label>
                    <Input
                      id="stu-usn"
                      value={user?.studentProfile?.usn ?? "—"}
                      placeholder="1GD24CS001"
                      disabled
                    />
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="stu-dept">Department</Label>
                    <Input
                      id="stu-dept"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="stu-sem">Semester</Label>
                    <Input
                      id="stu-sem"
                      value={semester}
                      onChange={(e) => setSemester(e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="stu-email">Institutional Email</Label>
                  <Input
                    id="stu-email"
                    value={user?.email ?? ""}
                    disabled
                  />
                </div>
                {error ? (
                  <p className="text-xs text-destructive">{error}</p>
                ) : null}
                <div className="flex items-center gap-3 pt-1">
                  <Button type="submit" disabled={saving}>
                    {saving ? <Loader2 className="size-4 animate-spin" /> : null}
                    Save Profile
                  </Button>
                  {saved ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="size-4" />
                      Profile updated
                    </span>
                  ) : null}
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>Proctoring &amp; Reminder Preferences</CardTitle>
              <CardDescription>
                Control local alerts for exam schedules and camera pre-checks.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3.5">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    Exam Schedule Alerts
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Highlight upcoming assessments on your dashboard.
                  </p>
                </div>
                <Switch
                  checked={emailAlerts}
                  onCheckedChange={setEmailAlerts}
                  aria-label="Toggle exam schedule alerts"
                />
              </div>

              <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3.5">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    Pre-Check Reminders
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Prompt to verify webcam and browser compatibility before start.
                  </p>
                </div>
                <Switch
                  checked={precheckReminder}
                  onCheckedChange={setPrecheckReminder}
                  aria-label="Toggle pre-check reminders"
                />
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
