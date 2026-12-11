"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  RefreshCw,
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
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface StudentExamItem {
  id: string;
  code: string;
  title: string;
  description: string | null;
  instructions: string | null;
  durationMinutes: number;
  startsAt: string;
  endsAt: string;
  status: string;
  totalMarks: number;
  resultsPublished: boolean;
  teacherName: string;
  questionCount: number;
  availability: "AVAILABLE" | "UPCOMING" | "COMPLETED" | "CLOSED";
  category: "ONGOING" | "UPCOMING" | "COMPLETED" | "MISSED";
  canJoin: boolean;
  isNextExam: boolean;
  attempt: {
    id: string;
    status: string;
    startedAt: string | null;
    submittedAt: string | null;
    totalScore: number | null;
  } | null;
}

export default function StudentExamsPage() {
  const [exams, setExams] = React.useState<StudentExamItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [tab, setTab] = React.useState<
    "ALL" | "ONGOING" | "UPCOMING" | "COMPLETED" | "MISSED"
  >("ALL");

  const [reloadTick, setReloadTick] = React.useState(0);

  const loadExams = () => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  };

  React.useEffect(() => {
    let active = true;
    fetch("/api/student/exams")
      .then(async (res) => {
        const data = (await res.json()) as {
          exams?: StudentExamItem[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error ?? "Failed to load examinations.");
        }
        if (active) {
          setError(null);
          setExams(data.exams ?? []);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load examinations."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const filtered = exams.filter((exam) => {
    const matchesTab = tab === "ALL" || exam.category === tab;
    const matchesQuery =
      exam.title.toLowerCase().includes(query.toLowerCase()) ||
      exam.code.toLowerCase().includes(query.toLowerCase());
    return matchesTab && matchesQuery;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Examinations"
        description="View available, upcoming, and completed assessments."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={loadExams}
            disabled={loading}
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as typeof tab)}
        >
          <TabsList>
            <TabsTrigger value="ALL">All ({exams.length})</TabsTrigger>
            <TabsTrigger value="ONGOING">
              Ongoing ({exams.filter((e) => e.category === "ONGOING").length})
            </TabsTrigger>
            <TabsTrigger value="UPCOMING">
              Upcoming ({exams.filter((e) => e.category === "UPCOMING").length})
            </TabsTrigger>
            <TabsTrigger value="COMPLETED">
              Completed ({exams.filter((e) => e.category === "COMPLETED").length})
            </TabsTrigger>
            <TabsTrigger value="MISSED">
              Missed ({exams.filter((e) => e.category === "MISSED").length})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search course or title..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
            aria-label="Search examinations"
          />
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={3} />
      ) : error ? (
        <ErrorState description={error} onRetry={loadExams} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No examinations found"
          description="There are no examinations matching your current filter."
          action={
            query || tab !== "ALL" ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setTab("ALL");
                }}
              >
                Reset filters
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid gap-4">
          {filtered.map((exam) => {
            const isInProgress = exam.attempt?.status === "IN_PROGRESS";
            return (
              <Card key={exam.id}>
                <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="default" className="font-mono">
                        {exam.code}
                      </Badge>
                      {exam.isNextExam && (
                        <Badge variant="default">Next Examination</Badge>
                      )}
                      <Badge
                        variant={
                          exam.category === "ONGOING"
                            ? "success"
                            : exam.category === "COMPLETED"
                              ? "secondary"
                              : exam.category === "MISSED"
                                ? "destructive"
                                : "outline"
                        }
                      >
                        {exam.category === "MISSED" ? "MISSED / LATE" : exam.category}
                      </Badge>
                      <span className="font-mono text-xs text-muted-foreground">
                        {exam.questionCount} questions · {exam.totalMarks} marks
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-foreground">
                      {exam.title}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {exam.teacherName} ·{" "}
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" />
                        {exam.durationMinutes} mins
                      </span>{" "}
                      · Window: {new Date(exam.startsAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Dialog>
                      <DialogTrigger asChild>
                        <Button variant="outline" size="sm">
                          <FileText className="size-3.5" />
                          Instructions
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>
                            {exam.code}: {exam.title}
                          </DialogTitle>
                          <DialogDescription>
                            Duration: {exam.durationMinutes} minutes · Total
                            Marks: {exam.totalMarks}
                          </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-3 text-sm text-muted-foreground">
                          <p className="whitespace-pre-line">
                            {exam.instructions ??
                              "Read each question carefully. Your answers are autosaved continuously."}
                          </p>
                        </div>
                        <DialogFooter>
                          {exam.availability === "AVAILABLE" ? (
                            <Button asChild>
                              <Link href={`/exam/${exam.id}`}>
                                {isInProgress
                                  ? "Resume Examination"
                                  : "Start Examination"}
                                <ArrowRight className="size-4" />
                              </Link>
                            </Button>
                          ) : null}
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>

                    {exam.canJoin ? (
                      <Button size="sm" asChild>
                        <Link href={`/exam/${exam.id}`}>
                          {isInProgress ? "Resume Exam" : "Start Exam"}
                          <ArrowRight className="size-3.5" />
                        </Link>
                      </Button>
                    ) : exam.category === "COMPLETED" ? (
                      <Badge variant="success" className="gap-1 py-1.5 px-3">
                        <CheckCircle2 className="size-3.5" />
                        Submitted
                      </Badge>
                    ) : (
                      <Button size="sm" disabled>
                        {exam.category === "UPCOMING"
                          ? "Not Open Yet"
                          : "Missed / Window Closed"}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
