# WinterShield AI — Architecture, Component Dependency Map & API Reference

## 1. Clean Architecture Overview

WinterShield AI is structured into four strictly separated layers following SOLID and Dependency Inversion principles:

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Presentation & Routing Layer (src/routes/, src/components/app/, ui/)   │
│  - TanStack Router pages, WCAG 2.2 AAA accessible forms, ErrorBoundary  │
├─────────────────────────────────────────────────────────────────────────┤
│ Application Hooks & State (src/hooks/, src/lib/profile-store.ts)       │
│  - React Query caching (15m staleTime), localStorage external store     │
├─────────────────────────────────────────────────────────────────────────┤
│ Server Boundaries & Infrastructure (src/lib/air.functions.ts, api/,     │
│  src/lib/http/, src/lib/security/, src/lib/env.server.ts, logger.ts)    │
│  - CSRF, Rate Limiting, Security Headers/CSP, Retry/Timeout, Logging    │
├─────────────────────────────────────────────────────────────────────────┤
│ Pure Domain Layer (src/lib/domain/) — Zero UI or network side effects   │
│  - aqi.ts, impact.ts, recommendations.ts, family.ts, community.ts,      │
│    openmeteo.ts, profile.ts, chat.ts, number.ts                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### Design Principles Applied
- **Single Responsibility**: `buildRecommendations` decomposes into 5 domain generators (`health`, `routine`, `indoor`, `alternative`, `community`). Security headers, environment parsing, HTTP retries, numeric clamping, and structured logging each reside in dedicated single-purpose modules.
- **Dependency Inversion**: `logger` exposes `registerLogSink` so monitoring backends plug in without coupling core domain or API handlers to specific vendors; `fetchJsonWithRetry` accepts an injectable `fetchFn` for deterministic integration testing.
- **Pure Domain Core**: All AQI categorization, US EPA breakpoints, indoor mass-balance modeling, CO₂/PM2.5 impact calculations, and prompt-context serialization live in pure functions under `src/lib/domain/`.

---

## 2. Component & Module Dependency Map

```mermaid
flowchart TD
  Root["src/routes/__root.tsx"] --> Shell["SiteShell (site-shell.tsx)"]
  Root --> Toaster["Toaster (ui/sonner.tsx)"]

  Index["/ (routes/index.tsx)"] --> AirStatus["AirStatus (air-status.tsx)"]
  Index --> ErrB["ErrorBoundary (error-boundary.tsx)"]
  Index --> Forecast["ForecastChart (forecast-chart.tsx)"]
  Index --> LocPick["LocationPicker (location-picker.tsx)"]
  Index --> RecCard["RecommendationCard (recommendation-card.tsx)"]

  AirStatus --> AqiComp["AqiBadge / AqiScale (aqi.tsx)"]
  AirStatus --> AqiDom["domain/aqi.ts"]
  Forecast --> AqiDom
  Forecast --> Constants["lib/ui/constants.ts"]
  AqiComp --> Constants
  AqiComp --> AqiDom

  Assistant["/assistant (routes/assistant.tsx)"] --> ChatClient["lib/chat-client.ts"]
  Assistant --> RichText["RichText (rich-text.tsx)"]
  Assistant --> AqiComp

  Indoor["/indoor (routes/indoor.tsx)"] --> ImpactDom["domain/impact.ts"]
  Indoor --> NumDom["domain/number.ts"]
  Indoor --> NativeSel["ui/native-select.tsx"]

  Impact["/impact (routes/impact.tsx)"] --> ImpactDom
  Impact --> NumDom
  Impact --> NativeSel

  Family["/family (routes/family.tsx)"] --> FamilyDom["domain/family.ts"]
  Family --> NumDom
  Family --> ProfileStore["lib/profile-store.ts"]

  Community["/community (routes/community.tsx)"] --> CommDom["domain/community.ts"]
  Community --> NumDom

  UseAir["hooks/use-air-quality.ts"] --> AirFns["lib/air.functions.ts"]
  AirFns --> FetchRetry["lib/http/fetch-json.ts"]
  AirFns --> OpenMeteoDom["domain/openmeteo.ts"]

  ApiChat["routes/api/chat.ts"] --> ChatDom["domain/chat.ts"]
  ApiChat --> EnvSrv["lib/env.server.ts"]
  ApiChat --> SecHeaders["lib/security/headers.ts"]
  ApiChat --> Logger["lib/logger.ts"]

  ApiHealth["routes/api/health.ts"] --> EnvSrv
  ApiHealth --> SecHeaders
```

---

## 3. API Documentation

### 3.1 `POST /api/chat`
Streams personalized, context-aware smog guidance as Newline-Delimited JSON (`application/x-ndjson`).

- **Security Controls**:
  - **Same-Origin / CSRF Check**: Validates `Sec-Fetch-Site: same-origin` or `Origin` matching `Host` / `X-Forwarded-Host` with `http:`/`https:` scheme (`403 Forbidden`).
  - **Content-Type Enforcement**: Requires `application/json` (`415 Unsupported Media Type`).
  - **Sliding-Window Rate Limiting**: 20 requests per 5 minutes per IP, returning `429 Too Many Requests` with `Retry-After`, `X-RateLimit-Limit`, and `X-RateLimit-Remaining`.
  - **Payload Size Guard**: Rejects bodies exceeding 64 KiB (`413 Request Too Large`).
  - **Strict Zod Validation**: Validates message count (`1..16`), character cap (`<= 2000`), final message role (`user`), household profile schema, and finite AQI/pollutant ranges (`400 Bad Request`).
  - **Server Secret Guard**: Requires `LOVABLE_API_KEY` server-side (`503 Service Unavailable` if unconfigured).

- **Stream Event Schema (`ChatStreamLine`)**:
  - `{"t":"delta","v":"<text chunk>"}`
  - `{"t":"error","message":"<safe user-facing message>"}`
  - `{"t":"done"}`

### 3.2 `GET /api/health`
Readiness & uptime check endpoint.

- **Response (`200 OK`, `cache-control: no-store`)**:
  ```json
  {
    "status": "ok",
    "service": "wintershield-ai",
    "timestamp": "2026-12-02T10:00:00.000Z",
    "checks": {
      "aiConfigured": true
    }
  }
  ```

### 3.3 TanStack Start Server Functions (`src/lib/air.functions.ts`)
- **`getAirQuality({ data: { latitude, longitude } })`** (`GET`):
  - Validates coordinates (`latitude ∈ [-90, 90]`, `longitude ∈ [-180, 180]`, finite).
  - Queries Open-Meteo CAMS Air Quality API with 8s per-attempt timeout and up to 2 exponential-backoff retries on transient 429/5xx/network errors.
  - Parses and retains current conditions plus up to 48 future hourly points via Zod.
- **`searchPlaces({ data: { query } })`** (`GET`):
  - Validates trimmed string length (`2..80`), rejects ASCII control characters.
  - Queries Open-Meteo Geocoding API and returns normalized place results.
