// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { Overview } from "@/components/dashboard/overview";

it("renders empty workspace counts, actionable onboarding, and activity empty state", () => {
  render(<Overview name="Sky Recruiter" counts={[0, 0, 0, 0]} campaigns={[]} activity={[]} approved={false} />);
  expect(screen.getByRole("heading", { name: "Welcome, Sky" })).toBeVisible();
  expect(within(screen.getByRole("region", { name: "Workspace overview" })).getAllByText("0")).toHaveLength(4);
  expect(screen.getByRole("link", { name: "Create first campaign" })).toHaveAttribute("href", "/campaigns/new");
  expect(screen.getByRole("heading", { name: "No activity yet" })).toBeVisible();
  expect(screen.getByRole("progressbar")).toHaveValue(0);
});
