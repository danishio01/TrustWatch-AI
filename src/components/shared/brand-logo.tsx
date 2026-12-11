import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface BrandLogoProps {
  href?: string;
  size?: "sm" | "md";
  className?: string;
}

export function BrandLogo({
  href = "/",
  size = "md",
  className,
}: BrandLogoProps) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2.5 font-semibold tracking-tight text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md",
        className
      )}
    >
      <span
        className={cn(
          "flex items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs",
          size === "sm" ? "size-7" : "size-8"
        )}
      >
        <ShieldCheck className={size === "sm" ? "size-4" : "size-4.5"} />
      </span>
      <span className={size === "sm" ? "text-base" : "text-lg"}>
        Trust<span className="text-primary">Watch</span>
      </span>
    </Link>
  );
}
