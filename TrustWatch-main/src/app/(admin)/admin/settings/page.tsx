import { UserRole } from "@prisma/client";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requirePageSession } from "@/lib/auth/guards";
import { prisma } from "@/lib/db/prisma";

export default async function AdminSettingsPage() {
  await requirePageSession([UserRole.ADMIN]);

  let dbHealthy = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbHealthy = true;
  } catch {
    dbHealthy = false;
  }

  const services = [
    {
      name: "PostgreSQL + Prisma",
      detail: "Primary relational store & audit log persistence",
      healthy: dbHealthy,
      label: dbHealthy ? "Connected" : "Unavailable",
    },
    {
      name: "Redis + BullMQ Workers",
      detail: "Background queues for AI question generation & evaluation",
      healthy: Boolean(process.env.REDIS_URL),
      label: process.env.REDIS_URL ? "Configured" : "Not Configured",
    },
    {
      name: "Socket.IO Realtime Service",
      detail: "Authenticated WebSocket telemetry & teacher interventions",
      healthy: Boolean(process.env.NEXT_PUBLIC_REALTIME_URL),
      label: process.env.NEXT_PUBLIC_REALTIME_URL ? "Configured" : "Default",
    },
    {
      name: "Google Gemini AI Service",
      detail: "Server-side PDF question synthesis & rubric evaluation",
      healthy: Boolean(process.env.GEMINI_API_KEY),
      label: process.env.GEMINI_API_KEY ? "Configured" : "Missing Key",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings & Topology"
        description="Live infrastructure health, privacy policies, and runtime configuration."
      />
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Connected Platform Services</CardTitle>
          <CardDescription>
            Secrets are strictly server-side; only service readiness is displayed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {services.map((svc) => (
            <div
              key={svc.name}
              className="flex items-center justify-between gap-4 rounded-lg border border-border px-4 py-3"
            >
              <div>
                <p className="text-sm font-medium text-foreground">{svc.name}</p>
                <p className="text-xs text-muted-foreground">{svc.detail}</p>
              </div>
              <Badge variant={svc.healthy ? "success" : "warning"}>
                {svc.label}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
