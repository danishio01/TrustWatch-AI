"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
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

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function NewTeacherExamPage() {
  const router = useRouter();
  const now = React.useMemo(() => new Date(), []);
  const defaultEnd = React.useMemo(
    () => new Date(now.getTime() + 2 * 60 * 60 * 1000),
    [now]
  );

  const [code, setCode] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [instructions, setInstructions] = React.useState(
    "Read all questions carefully. Objective questions are auto-graded upon submission."
  );
  const [durationMinutes, setDurationMinutes] = React.useState("60");
  const [startsAt, setStartsAt] = React.useState(toLocalDateTimeInput(now));
  const [endsAt, setEndsAt] = React.useState(toLocalDateTimeInput(defaultEnd));
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/teacher/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          title,
          description: description || undefined,
          instructions: instructions || undefined,
          durationMinutes: Number(durationMinutes),
          startsAt: new Date(startsAt).toISOString(),
          endsAt: new Date(endsAt).toISOString(),
        }),
      });

      const data = (await res.json()) as {
        exam?: { id: string };
        error?: string;
      };
      if (!res.ok || !data.exam) {
        setError(data.error ?? "Unable to create examination.");
        setSubmitting(false);
        return;
      }

      router.push(`/teacher/exams/${data.exam.id}`);
    } catch {
      setError("Network error while creating examination.");
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Examination"
        description="Configure schedule, duration, and instructions. You will add questions next."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/teacher/exams">
              <ArrowLeft className="size-3.5" />
              Back to Exams
            </Link>
          </Button>
        }
      />

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>Examination Details</CardTitle>
          <CardDescription>
            New examinations start in DRAFT status until you add questions and
            publish.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? (
              <div
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
              >
                {error}
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="exam-code">Course Code</Label>
                <Input
                  id="exam-code"
                  placeholder="CS401"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="exam-title">Examination Title</Label>
                <Input
                  id="exam-title"
                  placeholder="Distributed Systems Midterm"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exam-desc">Description</Label>
              <Input
                id="exam-desc"
                placeholder="Syllabus coverage and assessment scope"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exam-inst">Candidate Instructions</Label>
              <textarea
                id="exam-inst"
                rows={3}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="exam-dur">Duration (Minutes)</Label>
                <Input
                  id="exam-dur"
                  type="number"
                  min={5}
                  max={360}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exam-start">Available From</Label>
                <Input
                  id="exam-start"
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exam-end">Available Until</Label>
                <Input
                  id="exam-end"
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button variant="outline" asChild>
                <Link href="/teacher/exams">Cancel</Link>
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Creating...
                  </>
                ) : (
                  "Create Draft & Add Questions"
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
