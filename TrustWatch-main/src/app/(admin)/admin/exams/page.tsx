"use client";

import * as React from "react";
import { BookOpenCheck } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import {
  EmptyState,
  ErrorState,
  TableSkeleton,
} from "@/components/shared/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface AdminExamRow {
  id: string;
  code: string;
  title: string;
  status: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  totalMarks: number;
  resultsPublished: boolean;
  teacher: { id: string; name: string; email: string };
  _count: { questions: number; attempts: number };
}

export default function AdminExamsPage() {
  const [exams, setExams] = React.useState<AdminExamRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  const reload = () => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  };

  React.useEffect(() => {
    let active = true;
    fetch("/api/admin/exams")
      .then(async (res) => {
        const json = (await res.json()) as {
          exams?: AdminExamRow[];
          error?: string;
        };
        if (!res.ok) throw new Error(json.error ?? "Failed to load exams.");
        if (active) {
          setError(null);
          setExams(json.exams ?? []);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load exams.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const archiveExam = async (examId: string) => {
    const res = await fetch("/api/admin/exams", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ examId, status: "ARCHIVED" }),
    });
    if (res.ok) reload();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Examination Management"
        description="Overview of all examinations, instructors, schedules, and participation across TrustWatch."
      />

      {loading ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorState description={error} onRetry={reload} />
      ) : exams.length === 0 ? (
        <EmptyState
          icon={BookOpenCheck}
          title="No examinations found"
          description="Examinations created by faculty will appear here."
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>All Examinations ({exams.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="pb-3 font-medium">Code</th>
                    <th className="pb-3 font-medium">Title</th>
                    <th className="pb-3 font-medium">Instructor</th>
                    <th className="pb-3 font-medium">Questions</th>
                    <th className="pb-3 font-medium">Attempts</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {exams.map((ex) => (
                    <tr key={ex.id} className="hover:bg-secondary/40">
                      <td className="py-3 font-mono text-xs font-semibold text-primary">
                        {ex.code}
                      </td>
                      <td className="py-3 font-medium text-foreground">
                        {ex.title}
                      </td>
                      <td className="py-3 text-muted-foreground">
                        {ex.teacher.name}
                      </td>
                      <td className="py-3 font-mono text-xs">
                        {ex._count.questions}
                      </td>
                      <td className="py-3 font-mono text-xs">
                        {ex._count.attempts}
                      </td>
                      <td className="py-3">
                        <Badge variant="secondary">{ex.status}</Badge>
                      </td>
                      <td className="py-3 text-right">
                        {ex.status !== "ARCHIVED" ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => archiveExam(ex.id)}
                          >
                            Archive
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Archived
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
