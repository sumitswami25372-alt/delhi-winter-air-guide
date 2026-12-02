import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "@/components/app/error-boundary";
import { consumeLastCapturedError, describeError } from "@/lib/error-capture";
import { renderErrorPage } from "@/lib/error-page";

describe("describeError & error capture", () => {
  it("expands nested Error cause chains", () => {
    const root = new Error("socket closed");
    const wrapped = new Error("fetch failed", { cause: root });
    const text = describeError(wrapped);
    expect(text).toContain("fetch failed");
    expect(text).toContain("caused by:");
    expect(text).toContain("socket closed");
  });

  it("handles non-Error, circular values, and TTL expiry safely", () => {
    expect(describeError("plain failure")).toBe("plain failure");
    expect(describeError({ code: 500 })).toContain("500");
    const circular: Record<string, unknown> = {};
    circular["self"] = circular;
    expect(describeError(circular)).toContain("[object Object]");
  });

  it("records, expires after TTL, and consumes console.error once", () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(console, "error");
    try {
      console.error(new Error("stale"));
      vi.advanceTimersByTime(6_000);
      expect(consumeLastCapturedError()).toBeUndefined();

      console.error(new Error("boom"));
      const captured = consumeLastCapturedError();
      expect(captured).toBeInstanceOf(Error);
      expect(consumeLastCapturedError()).toBeUndefined();
    } finally {
      spy.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe("renderErrorPage", () => {
  it("renders valid accessible HTML error fallback", () => {
    const html = renderErrorPage();
    expect(html).toContain('<html lang="en">');
    expect(html).toContain("This page didn't load");
    expect(html).toContain("Go home");
  });
});

describe("ErrorBoundary", () => {
  it("catches child render errors and recovers on retry", async () => {
    let shouldThrow = true;
    function FlakyWidget() {
      if (shouldThrow) throw new Error("chart crashed");
      return <p>Recovered widget</p>;
    }
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(
        <ErrorBoundary boundaryName="test_widget" fallbackTitle="Widget failed">
          <FlakyWidget />
        </ErrorBoundary>,
      );

      expect(screen.getByRole("alert")).toHaveTextContent("Widget failed");
      shouldThrow = false;
      fireEvent.click(screen.getByRole("button", { name: /try again/i }));
      expect(screen.getByText("Recovered widget")).toBeInTheDocument();
    } finally {
      consoleSpy.mockRestore();
    }
  });
});
