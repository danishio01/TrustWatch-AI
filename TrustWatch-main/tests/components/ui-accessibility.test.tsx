import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState, ErrorState } from "@/components/shared/state-blocks";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { Users } from "lucide-react";

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light", setTheme: vi.fn() }),
}));

describe("UI Components & Accessibility", () => {
  it("renders PageHeader with heading and description", () => {
    render(
      <PageHeader
        title="Results & Analytics"
        description="Database-backed cohort metrics"
      />
    );
    expect(
      screen.getByRole("heading", { name: "Results & Analytics" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("Database-backed cohort metrics")
    ).toBeInTheDocument();
  });

  it("renders StatCard value and subtitle", () => {
    render(
      <StatCard
        title="Participation"
        value="42 / 45"
        subtitle="Across 3 examinations"
        icon={Users}
      />
    );
    expect(screen.getByText("Participation")).toBeInTheDocument();
    expect(screen.getByText("42 / 45")).toBeInTheDocument();
  });

  it("renders ErrorState with retry button", () => {
    const onRetry = vi.fn();
    render(<ErrorState description="Network timeout" onRetry={onRetry} />);
    const btn = screen.getByRole("button", { name: /retry/i });
    fireEvent.click(btn);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("renders EmptyState title and description", () => {
    render(
      <EmptyState
        title="No examinations"
        description="Create an exam to get started."
      />
    );
    expect(screen.getByText("No examinations")).toBeInTheDocument();
  });

  it("toggles mobile menu with aria-expanded on PublicNavbar", () => {
    render(<PublicNavbar />);
    const menuBtn = screen.getByRole("button", { name: /open menu/i });
    expect(menuBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(menuBtn);
    expect(
      screen.getByRole("button", { name: /close menu/i })
    ).toHaveAttribute("aria-expanded", "true");
  });
});
