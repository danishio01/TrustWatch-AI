"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  Bell,
  CheckCheck,
  ChevronRight,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils/cn";
import type { PreviewNotification } from "@/lib/fixtures/phase1-preview";

export interface NavItem {
  label: string;
  href: string;
  iconName: string;
  badge?: string;
}

interface AppShellProps {
  portalLabel: string;
  roleBadge: string;
  navItems: {
    label: string;
    href: string;
    icon: React.ReactNode;
    badge?: string;
  }[];
  user: {
    name: string;
    email: string;
    subtitle: string;
  };
  notifications: PreviewNotification[];
  profileHref: string;
  children: React.ReactNode;
}

export function AppShell({
  portalLabel,
  roleBadge,
  navItems,
  user,
  notifications: initialNotifications,
  profileHref,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [notifications, setNotifications] = React.useState(initialNotifications);

  React.useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const unreadCount = notifications.filter((n) => n.unread).length;

  const initials = user.name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const markAllRead = () => {
    setNotifications((prev) => prev.map((item) => ({ ...item, unread: false })));
  };

  const SidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-border px-5">
        <BrandLogo href="/" size="sm" />
        <Badge variant="default" className="text-[11px]">
          {roleBadge}
        </Badge>
      </div>

      <div className="px-4 pt-4 pb-2">
        <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {portalLabel}
        </p>
      </div>

      <nav aria-label={`${portalLabel} navigation`} className="flex-1 space-y-1 px-3">
        {navItems.map((item) => {
          const isActive =
            item.href === pathname ||
            (item.href !== "/student" &&
              item.href !== "/teacher" &&
              item.href !== "/admin" &&
              pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "group flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              )}
            >
              <span className="flex items-center gap-2.5 truncate">
                <span
                  className={cn(
                    "shrink-0",
                    isActive
                      ? "text-primary"
                      : "text-muted-foreground group-hover:text-foreground"
                  )}
                >
                  {item.icon}
                </span>
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge ? (
                <Badge variant="secondary" className="text-[10px]">
                  {item.badge}
                </Badge>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border p-3 space-y-2">
        <div className="flex items-center gap-2.5 rounded-lg bg-secondary/50 px-2.5 py-2">
          <Avatar className="size-7 shrink-0">
            <AvatarFallback className="text-[11px]">{initials}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-foreground">
              {user.name}
            </p>
            <p className="truncate font-mono text-[10px] text-muted-foreground">
              {user.email}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
        >
          <LogOut className="size-4" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground"
      >
        Skip to main content
      </a>
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-card lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">
          {SidebarContent}
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-border bg-card shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3.5 rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X className="size-4" />
            </button>
            {SidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-card/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
            >
              <Menu className="size-5" />
            </Button>
            <div className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className="font-medium text-muted-foreground hidden sm:inline">
                {portalLabel}
              </span>
              <ChevronRight className="size-3.5 text-muted-foreground hidden sm:inline" />
              <span className="truncate font-semibold text-foreground">
                {navItems.find((item) => item.href === pathname)?.label ??
                  portalLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Notifications Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative"
                  aria-label="Open notifications"
                >
                  <Bell className="size-4" />
                  {unreadCount > 0 ? (
                    <span className="absolute right-1.5 top-1.5 flex size-2 rounded-full bg-primary" />
                  ) : null}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80 max-w-[90vw]">
                <div className="flex items-center justify-between px-2.5 py-1.5">
                  <DropdownMenuLabel className="p-0">
                    Notifications ({unreadCount} unread)
                  </DropdownMenuLabel>
                  {unreadCount > 0 ? (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      <CheckCheck className="size-3" />
                      Mark read
                    </button>
                  ) : null}
                </div>
                <DropdownMenuSeparator />
                {notifications.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                    No notifications right now.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-1 overflow-y-auto p-1">
                    {notifications.map((note) => (
                      <div
                        key={note.id}
                        className={cn(
                          "rounded-lg px-2.5 py-2 text-xs transition-colors",
                          note.unread ? "bg-primary/5" : "hover:bg-secondary/60"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">
                            {note.title}
                          </span>
                          <span className="shrink-0 text-[11px] text-muted-foreground">
                            {note.time}
                          </span>
                        </div>
                        <p className="mt-0.5 text-muted-foreground">
                          {note.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <ThemeToggle />

            {/* Profile Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-background px-2 py-1.5 text-left transition-colors hover:bg-secondary"
                >
                  <Avatar className="size-7">
                    <AvatarFallback>{initials}</AvatarFallback>
                  </Avatar>
                  <div className="hidden text-left sm:block">
                    <p className="text-xs font-semibold leading-none text-foreground">
                      {user.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] leading-none text-muted-foreground">
                      {user.subtitle}
                    </p>
                  </div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <p className="text-sm font-semibold text-foreground">
                    {user.name}
                  </p>
                  <p className="text-xs font-normal text-muted-foreground">
                    {user.email}
                  </p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href={profileHref}>Profile &amp; Settings</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/">Platform Overview</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => signOut({ callbackUrl: "/login" })}
                  className="text-destructive"
                >
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main
          id="main-content"
          className="mx-auto w-full max-w-7xl flex-1 space-y-6 p-4 sm:p-6 lg:p-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
