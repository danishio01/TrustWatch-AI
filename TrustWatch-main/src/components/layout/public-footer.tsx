import Link from "next/link";
import { BrandLogo } from "@/components/shared/brand-logo";

export function PublicFooter() {
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <BrandLogo href="/" size="sm" />
            <p className="text-sm leading-relaxed text-muted-foreground">
              Enterprise online examination, browser-native AI proctoring,
              real-time suspicion ranking, and automated evaluation.
            </p>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Platform
            </h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <Link href="/#features" className="hover:text-foreground">
                  Capabilities
                </Link>
              </li>
              <li>
                <Link href="/#how-it-works" className="hover:text-foreground">
                  How It Works
                </Link>
              </li>
              <li>
                <Link
                  href="/#platform-overview"
                  className="hover:text-foreground"
                >
                  System Architecture
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Role Portals (Preview)
            </h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <Link href="/student" className="hover:text-foreground">
                  Student Portal
                </Link>
              </li>
              <li>
                <Link href="/teacher" className="hover:text-foreground">
                  Teacher Console
                </Link>
              </li>
              <li>
                <Link href="/admin" className="hover:text-foreground">
                  Administrator Console
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Authentication
            </h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <Link href="/login" className="hover:text-foreground">
                  Sign in
                </Link>
              </li>
              <li>
                <Link href="/register" className="hover:text-foreground">
                  Create account
                </Link>
              </li>
              <li>
                <Link
                  href="/forgot-password"
                  className="hover:text-foreground"
                >
                  Reset password
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} TrustWatch Examination Platform.</p>
          <p>Phase 1 UI Foundation · WCAG 2.2 AA &amp; Responsive Verified</p>
        </div>
      </div>
    </footer>
  );
}
