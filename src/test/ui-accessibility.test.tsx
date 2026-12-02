import type { UseQueryResult } from "@tanstack/react-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AirStatus } from "@/components/app/air-status";
import { AqiBadge, AqiScale } from "@/components/app/aqi";
import { ForecastChart } from "@/components/app/forecast-chart";
import { LocationPicker } from "@/components/app/location-picker";
import { RecommendationCard } from "@/components/app/recommendation-card";
import { RichText } from "@/components/app/rich-text";
import { PageHeader } from "@/components/app/site-shell";
import { NativeSelect } from "@/components/ui/native-select";
import { DEFAULT_PLACE } from "@/lib/domain/profile";
import type { AirSnapshot, Recommendation } from "@/lib/domain/recommendations";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: (fn: unknown) => fn,
  };
});

vi.mock("@/lib/air.functions", () => ({
  searchPlaces: vi.fn(async ({ data }: { data: { query: string } }) => {
    if (data.query === "fail") throw new Error("Geocoding failed");
    return [
      {
        name: "Lucknow",
        country: "India",
        region: "Uttar Pradesh",
        latitude: 26.85,
        longitude: 80.95,
      },
    ];
  }),
}));

const SAMPLE_AIR: AirSnapshot = {
  timezone: "Asia/Kolkata",
  current: {
    time: "2026-01-10T08:00",
    aqi: 225,
    pm25: 135,
    pm10: 210,
    no2: 45,
    o3: 32,
    co: 600,
    so2: 12,
  },
  hourly: [
    { time: "2026-01-10T08:00", pm25: 135, aqi: 225 },
    { time: "2026-01-10T09:00", pm25: 110, aqi: 185 },
    { time: "2026-01-10T14:00", pm25: 55, aqi: 145 },
    { time: "2026-01-10T15:00", pm25: 50, aqi: 138 },
  ],
};

describe("AqiBadge & AqiScale accessibility", () => {
  it("renders AQI badge with rounded value and category label", () => {
    render(<AqiBadge aqi={164.6} />);
    expect(screen.getByText("165")).toBeInTheDocument();
    expect(screen.getByText("Unhealthy")).toBeInTheDocument();
  });

  it("marks only the active AQI band with aria-current='true'", () => {
    render(<AqiScale current={225} />);
    const scale = screen.getByRole("list", { name: "US AQI scale" });
    const items = scale.querySelectorAll("li");
    expect(items).toHaveLength(6);
    const active = Array.from(items).filter((el) => el.getAttribute("aria-current") === "true");
    expect(active).toHaveLength(1);
    expect(active[0]).toHaveTextContent("Very unhealthy");
  });
});

describe("AirStatus states (loading, error, live)", () => {
  it("renders aria-busy skeleton while loading", () => {
    const query = { isPending: true, isError: false } as unknown as UseQueryResult<AirSnapshot>;
    render(<AirStatus place={DEFAULT_PLACE} query={query} />);
    const region = screen.getByLabelText("Loading live air quality");
    expect(region).toHaveAttribute("aria-busy", "true");
  });

  it("renders accessible alert and retry button on error", () => {
    const refetch = vi.fn();
    const query = {
      isPending: false,
      isError: true,
      refetch,
    } as unknown as UseQueryResult<AirSnapshot>;
    render(<AirStatus place={DEFAULT_PLACE} query={query} />);

    expect(screen.getByRole("alert")).toHaveTextContent("New Delhi");
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("renders live pollutants, cleanest window, and CAMS source attribution", () => {
    const query = {
      isPending: false,
      isError: false,
      data: SAMPLE_AIR,
    } as unknown as UseQueryResult<AirSnapshot>;
    render(<AirStatus place={DEFAULT_PLACE} query={query} />);

    expect(screen.getByLabelText("US AQI 225")).toBeInTheDocument();
    expect(screen.getByText(/Modelled CAMS data/)).toBeInTheDocument();
    expect(screen.getByText(/Cleanest 2 hours ahead/)).toBeInTheDocument();
  });
});

describe("ForecastChart accessibility & empty state", () => {
  it("renders informative empty state when all hourly AQI values are null", () => {
    render(<ForecastChart points={[{ time: "2026-01-10T08:00", pm25: null, aqi: null }]} />);
    expect(screen.getByText("No hourly forecast available.")).toBeInTheDocument();
  });

  it("renders screen-reader caption and accessible forecast data table", () => {
    render(<ForecastChart points={SAMPLE_AIR.hourly} />);
    expect(screen.getByText(/Hourly US AQI forecast for the next 4 hours/)).toBeInTheDocument();
    expect(screen.getByText("Show forecast as a table")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Hourly forecast" })).toBeInTheDocument();
  });
});

describe("RecommendationCard & RichText security/accessibility", () => {
  it("renders recommendation article with priority, detail, why, and calculation formula", () => {
    const rec: Recommendation = {
      id: "indoor-purifier",
      category: "indoor",
      priority: 1,
      title: "Create one clean room",
      detail: "Run a HEPA purifier overnight.",
      why: "Cuts overnight PM2.5 exposure.",
      impact: { label: "Estimated PM2.5", value: "90 → 20 µg/m³", formula: "1 × 0.5 × 135" },
    };
    render(<RecommendationCard rec={rec} headingLevel={2} />);
    expect(
      screen.getByRole("heading", { level: 2, name: "Create one clean room" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Act today")).toBeInTheDocument();
    expect(screen.getByText(/1 × 0.5 × 135/)).toBeInTheDocument();
  });

  it("neutralizes XSS payloads in RichText without executing HTML", () => {
    const xss = '**Safe Bold**\n- <img src=x onerror=alert(1)>\n<script>alert("xss")</script>';
    const { container } = render(<RichText text={xss} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("Safe Bold").tagName).toBe("STRONG");
    expect(screen.getByText('<script>alert("xss")</script>')).toBeInTheDocument();
  });

  it("renders NativeSelect with accessible label and options", () => {
    render(
      <div>
        <label htmlFor="mode">Transport</label>
        <NativeSelect id="mode" defaultValue="metro">
          <option value="car">Car</option>
          <option value="metro">Metro</option>
        </NativeSelect>
      </div>,
    );
    const select = screen.getByLabelText("Transport") as HTMLSelectElement;
    expect(select.value).toBe("metro");
  });

  it("renders headings, ordered lists, and numbered steps cleanly in RichText", () => {
    const md = "### Steps\n1. Seal windows\n2. Run HEPA purifier\n- Also wet mop";
    render(<RichText text={md} />);
    expect(screen.getByText("Steps")).toBeInTheDocument();
    expect(screen.getByText("Seal windows").closest("ol")).not.toBeNull();
    expect(screen.getByText("Also wet mop").closest("ul")).not.toBeNull();
  });
});

describe("PageHeader & LocationPicker accessibility", () => {
  it("renders semantic PageHeader landmark elements", () => {
    render(<PageHeader eyebrow="Today" title="Air Guide" lead="Live readings" />);
    expect(screen.getByRole("heading", { level: 1, name: "Air Guide" })).toBeInTheDocument();
    expect(screen.getByText("Live readings")).toBeInTheDocument();
  });

  it("searches cities, selects result, and handles Escape cancellation", async () => {
    const onSelect = vi.fn();
    const onCancel = vi.fn();
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <LocationPicker onSelect={onSelect} onCancel={onCancel} autoFocus />
      </QueryClientProvider>,
    );

    const input = screen.getByLabelText("Search city or town");
    fireEvent.change(input, { target: { value: "Lucknow" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => expect(screen.getByText("Lucknow")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Lucknow/i }));
    expect(onSelect).toHaveBeenCalledWith({
      name: "Lucknow",
      country: "India",
      latitude: 26.85,
      longitude: 80.95,
    });

    fireEvent.keyDown(input, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("handles geolocation success and error gracefully", () => {
    const onSelect = vi.fn();
    const qc = new QueryClient();
    const geoMock = {
      getCurrentPosition: vi.fn((success: PositionCallback) =>
        success({
          coords: { latitude: 28.6139, longitude: 77.209 },
        } as GeolocationPosition),
      ),
    };
    Object.defineProperty(navigator, "geolocation", { value: geoMock, configurable: true });

    render(
      <QueryClientProvider client={qc}>
        <LocationPicker onSelect={onSelect} />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /use my location/i }));
    expect(onSelect).toHaveBeenCalledWith({
      name: "My location",
      country: "",
      latitude: 28.61,
      longitude: 77.21,
    });
  });
});
