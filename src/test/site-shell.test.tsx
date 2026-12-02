import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SiteShell } from "@/components/app/site-shell";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    activeOptions: _activeOptions,
    ...props
  }: {
    to: string;
    children: React.ReactNode;
    activeOptions?: unknown;
    className?: string;
    "aria-label"?: string;
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

describe("SiteShell layout & WCAG landmarks", () => {
  it("renders skip link, navigation landmark, main focus target, and secure external attribution", () => {
    render(
      <SiteShell>
        <p>Page body</p>
      </SiteShell>,
    );

    const skip = screen.getByRole("link", { name: "Skip to main content" });
    expect(skip).toHaveAttribute("href", "#main");

    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(nav.querySelectorAll("a")).toHaveLength(6);

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("tabIndex", "-1");
    expect(main).toHaveTextContent("Page body");

    const openMeteo = screen.getByRole("link", { name: "Open-Meteo" });
    expect(openMeteo).toHaveAttribute("rel", "noopener noreferrer");
    expect(openMeteo).toHaveAttribute("target", "_blank");
  });
});
