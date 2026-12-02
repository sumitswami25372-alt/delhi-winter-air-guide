import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  buildAirQualityUrl,
  buildGeocodingUrl,
  parseAirQuality,
  parseGeocoding,
} from "./domain/openmeteo";
import { fetchJsonWithRetry } from "./http/fetch-json";

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

/**
 * Server function: live and 48-hour CAMS forecast air quality data for coordinates.
 */
export const getAirQuality = createServerFn({ method: "GET" })
  .validator((input: unknown) =>
    z
      .object({
        latitude: z.number().finite().min(-90).max(90),
        longitude: z.number().finite().min(-180).max(180),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const payload = await fetchJsonWithRetry(buildAirQualityUrl(data.latitude, data.longitude));
    return parseAirQuality(payload);
  });

/**
 * Server function: search city/town coordinates via Open-Meteo Geocoding API.
 */
export const searchPlaces = createServerFn({ method: "GET" })
  .validator((input: unknown) =>
    z
      .object({
        query: z
          .string()
          .trim()
          .min(2)
          .max(80)
          .refine((q) => !hasControlChars(q), "Query contains invalid characters"),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const payload = await fetchJsonWithRetry(buildGeocodingUrl(data.query));
    return parseGeocoding(payload);
  });
