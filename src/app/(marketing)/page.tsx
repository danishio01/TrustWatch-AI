import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  Eye,
  FileSearch,
  Gavel,
  Layers,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const capabilities = [
  {
    icon: Eye,
    title: "On-Device AI Proctoring",
    description:
      "MediaPipe face landmarking and TensorFlow.js object detection run inside a dedicated browser Web Worker — raw video never leaves the student's device.",
  },
  {
    icon: Activity,
    title: "Real-Time Suspicion Ranking",
    description:
      "Deduplicated telemetry streams over authenticated Socket.IO rooms into a time-decayed scoring engine that ranks active candidates by priority tier.",
  },
  {
    icon: Gavel,
    title: "Bidirectional Interventions",
    description:
      "Issue instant warnings, pause individual attempts, resume sessions, or force-submit compromised exams with full server enforcement and audit trails.",
  },
  {
    icon: Sparkles,
    title: "AI Question Paper Synthesis",
    description:
      "Generate structured MCQ, multi-select, short-answer, and descriptive assessments with grading rubrics from pasted notes or PDF study materials.",
  },
  {
    icon: Bot,
    title: "Teacher-Controlled AI Grading",
    description:
      "Gemini evaluates descriptive responses against your criteria with confidence flags, while teachers retain final approval and post-release amendment control.",
  },
  {
    icon: FileSearch,
    title: "Cross-Submission Similarity",
    description:
      "Combines lexical TF-cosine and semantic embeddings to surface coordinated overlap across student responses as an explainable review signal.",
  },
];

const workflowSteps = [
  {
    step: "01",
    title: "Author & Configure",
    detail:
      "Build exams manually or synthesize draft papers from PDFs and notes, configure rubrics, and schedule assessment windows.",
  },
  {
    step: "02",
    title: "Verify & Launch",
    detail:
      "Candidates complete camera, hardware, and fullscreen readiness checks before entering a distraction-free exam workspace.",
  },
  {
    step: "03",
    title: "Monitor & Intervene",
    detail:
      "Faculty track live suspicion scores and issue instant warnings, pauses, or terminations without refreshing the console.",
  },
  {
    step: "04",
    title: "Review & Publish",
    detail:
      "Approve AI-assisted descriptive marks, inspect individual student breakdowns, and publish verified results with CSV exports.",
  },
];

export default function LandingPage() {
  return (
    <div>
      {/* Hero Section */}
      <section className="border-b border-border/80 bg-card/60">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-24">
          <div className="min-w-0 space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted-foreground shadow-2xs">
              <ShieldCheck className="size-3.5 text-primary" />
              <span>AI Examination &amp; Integrity Platform</span>
            </div>

            <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]">
              High-integrity online examinations, powered by{" "}
              <span className="text-primary">privacy-first AI proctoring</span>.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              TrustWatch unifies exam authoring, on-device computer vision,
              bidirectional Socket.IO interventions, and rubric-driven Gemini
              evaluation in one cohesive institutional platform.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button size="lg" asChild>
                <Link href="/register">
                  Create Account
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/login">Sign in to Portal</Link>
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-2 pt-2 text-xs text-muted-foreground sm:grid-cols-3">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                Browser-only CV
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                Live Socket.IO Sync
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                Audited Grading
              </span>
            </div>
          </div>

          {/* Product Preview Panel */}
          <div className="min-w-0 lg:col-span-6">
            <Card className="overflow-hidden border-border/90 bg-card shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/50 px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="size-2 rounded-full bg-emerald-500" />
                  <span className="font-mono text-xs font-medium text-foreground">
                    trustwatch.console · live-monitoring
                  </span>
                </div>
                <Badge variant="outline" className="font-mono text-[10px]">
                  Socket.IO Connected
                </Badge>
              </div>
              <CardContent className="space-y-4 p-4 sm:p-5">
                <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="rounded-lg border border-border bg-background p-3">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Active
                    </p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
                      128
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-background p-3">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Flagged
                    </p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                      4
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-background p-3">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Avg Risk
                    </p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      14.2
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {[
                    {
                      name: "1GD24CS019 · Candidate",
                      signal: "Multiple faces · Tab switch (3x)",
                      score: "78.0",
                      badge: "High",
                      variant: "destructive" as const,
                    },
                    {
                      name: "1GD24CS044 · Candidate",
                      signal: "Head pose / gaze deviation > 8s",
                      score: "46.5",
                      badge: "Medium",
                      variant: "warning" as const,
                    },
                    {
                      name: "1GD24CS071 · Candidate",
                      signal: "Camera active · Baseline verified",
                      score: "8.0",
                      badge: "Normal",
                      variant: "success" as const,
                    },
                  ].map((row) => (
                    <div
                      key={row.name}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-semibold text-foreground sm:text-sm">
                          {row.name}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {row.signal}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                          {row.score}
                        </span>
                        <Badge variant={row.variant}>{row.badge}</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section
        id="features"
        className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20"
      >
        <div className="max-w-2xl space-y-2">
          <Badge variant="secondary">Core Capabilities</Badge>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Engineered for academic rigor from authoring to audit
          </h2>
          <p className="text-sm text-muted-foreground sm:text-base">
            Every subsystem is built for deterministic reliability, low latency,
            and transparent human-in-the-loop oversight.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {capabilities.map((item) => {
            const Icon = item.icon;
            return (
              <Card
                key={item.title}
                className="border-border/80 transition-all hover:border-border hover:shadow-sm"
              >
                <CardHeader className="pb-3">
                  <div className="mb-2 flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15">
                    <Icon className="size-4" />
                  </div>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-sm leading-relaxed">
                    {item.description}
                  </CardDescription>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section
        id="how-it-works"
        className="border-y border-border/80 bg-card/50 py-16 lg:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <Badge variant="secondary">Workflow</Badge>
            <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              End-to-end examination orchestration
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {workflowSteps.map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-border/80 bg-card p-5 shadow-xs"
              >
                <span className="font-mono text-xs font-semibold text-primary">
                  STEP {item.step}
                </span>
                <h3 className="mt-2 text-base font-semibold text-foreground">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Platform Overview */}
      <section
        id="platform-overview"
        className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20"
      >
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="min-w-0 space-y-4 lg:col-span-5">
            <Badge variant="secondary">Architecture</Badge>
            <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Role-isolated workspaces built for scale
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              TrustWatch enforces strict server-side role boundaries across
              student candidates, faculty examiners, and institutional
              administrators.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-2">
              <Button variant="outline" size="sm" asChild>
                <Link href="/student">Student Portal</Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href="/teacher">Teacher Console</Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href="/admin">Admin Console</Link>
              </Button>
            </div>
          </div>

          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:col-span-7">
            <Card className="border-border/80">
              <CardHeader>
                <Layers className="size-5 text-primary" />
                <CardTitle className="mt-2 text-base">
                  Decoupled Services
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription>
                  Dedicated Next.js web app, Socket.IO realtime server, and
                  BullMQ worker processes backed by PostgreSQL and Redis.
                </CardDescription>
              </CardContent>
            </Card>
            <Card className="border-border/80">
              <CardHeader>
                <Lock className="size-5 text-primary" />
                <CardTitle className="mt-2 text-base">
                  Privacy &amp; Auditability
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription>
                  Vision inference runs locally in the student browser; only
                  deduplicated telemetry and immutable audit logs reach storage.
                </CardDescription>
              </CardContent>
            </Card>
            <Card className="border-border/80 sm:col-span-2">
              <CardHeader className="flex-row items-center gap-3 space-y-0">
                <ShieldAlert className="size-5 shrink-0 text-primary" />
                <div>
                  <CardTitle className="text-base">
                    Explainable Human Oversight
                  </CardTitle>
                  <CardDescription className="mt-1">
                    Suspicion scores and AI-suggested descriptive grades are
                    always explainable, teacher-verified before publication, and
                    backed by an amendment audit trail.
                  </CardDescription>
                </div>
              </CardHeader>
            </Card>
          </div>
        </div>
      </section>
    </div>
  );
}
