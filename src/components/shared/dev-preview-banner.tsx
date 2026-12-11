import { FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface DevPreviewBannerProps {
  label?: string;
  className?: string;
}

export function DevPreviewBanner({
  label = "Development Preview — Displaying labelled fixture data. Live database, WebSocket, and AI integrations will be connected in upcoming phases.",
  className,
}: DevPreviewBannerProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50/90 px-3.5 py-2 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200",
        className
      )}
    >
      <FlaskConical className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>{label}</span>
    </div>
  );
}
