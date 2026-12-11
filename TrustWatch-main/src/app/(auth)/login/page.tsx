"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { ArrowRight, Check, Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function roleHome(role?: string): string {
  switch (role) {
    case "ADMIN":
      return "/admin";
    case "TEACHER":
      return "/teacher";
    default:
      return "/student";
  }
}

const DEMO_ACCOUNTS = [
  { role: "Student", email: "student@trustwatch.dev", pass: "Student@1234" },
  { role: "Teacher", email: "teacher@trustwatch.dev", pass: "Teacher@1234" },
  { role: "Admin", email: "admin@trustwatch.dev", pass: "Admin@1234" },
] as const;

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const [copyError, setCopyError] = React.useState<string | null>(null);
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopy = async (key: string, value: string) => {
    setCopyError(null);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement("textarea");
        ta.value = value;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (!ok) throw new Error("Copy command failed");
      }
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopyError("Clipboard access unavailable. Please copy manually.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.includes("@") || password.length < 6) {
      setError("Enter a valid institutional email and a 6+ character password.");
      return;
    }

    setLoading(true);
    try {
      const res = await signIn("credentials", {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
      });

      if (!res || res.error) {
        setError("Invalid email or password, or account is inactive.");
        setLoading(false);
        return;
      }

      const sessionRes = await fetch("/api/auth/session");
      const sessionData = (await sessionRes.json()) as {
        user?: { role?: string };
      };

      router.push(roleHome(sessionData?.user?.role));
      router.refresh();
    } catch {
      setError("Unable to reach authentication service. Please retry.");
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-xl">Sign in to TrustWatch</CardTitle>
          <CardDescription>
            Access your student examination portal, faculty console, or admin
            workspace.
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit} noValidate>
          <CardContent className="space-y-4">
            {error ? (
              <div
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
              >
                {error}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="email">Institutional Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="name@trustwatch.dev"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                <>
                  Sign in
                  <ArrowRight className="size-4" />
                </>
              )}
            </Button>
          </CardContent>
        </form>
        <CardFooter className="justify-center border-t border-border pt-4 text-xs text-muted-foreground">
          New to TrustWatch?{" "}
          <Link
            href="/register"
            className="ml-1 font-medium text-primary hover:underline"
          >
            Create an account
          </Link>
        </CardFooter>
      </Card>

      <div className="rounded-lg border border-border bg-card p-3.5 text-xs text-muted-foreground">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold text-foreground">Demo Accounts</p>
          <span className="text-[10px] text-muted-foreground">
            Click to copy
          </span>
        </div>
        {copyError ? (
          <p role="alert" className="mt-1.5 text-[11px] text-destructive">
            {copyError}
          </p>
        ) : null}
        <ul className="mt-2 space-y-1.5 font-mono text-[11px]">
          {DEMO_ACCOUNTS.map((acc) => {
            const emailKey = `${acc.role}-email`;
            const passKey = `${acc.role}-pass`;
            const emailCopied = copiedKey === emailKey;
            const passCopied = copiedKey === passKey;
            return (
              <li
                key={acc.role}
                className="flex flex-wrap items-center gap-1.5"
              >
                <span className="font-sans font-medium text-foreground min-w-14">
                  {acc.role}:
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(emailKey, acc.email)}
                  aria-label={`Copy ${acc.role} email ${acc.email}`}
                  className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-left transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>{acc.email}</span>
                  {emailCopied ? (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-medium text-emerald-600 dark:text-emerald-400">
                      <Check className="size-3" />
                      Copied!
                    </span>
                  ) : (
                    <Copy className="size-3 opacity-60" />
                  )}
                </button>
                <span aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={() => handleCopy(passKey, acc.pass)}
                  aria-label={`Copy ${acc.role} password`}
                  className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-left transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>{acc.pass}</span>
                  {passCopied ? (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-medium text-emerald-600 dark:text-emerald-400">
                      <Check className="size-3" />
                      Copied!
                    </span>
                  ) : (
                    <Copy className="size-3 opacity-60" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
