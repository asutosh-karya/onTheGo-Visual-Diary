/**
 * Client-side geolocation, reverse geocoding, and Google Maps link utilities.
 *
 * Reverse geocoding goes through our own `/api/location/reverse` proxy (which
 * sets a compliant User-Agent and caches responses) and is cached locally per
 * ~100m rounded lat/lng grid so repeated captures from the same spot skip
 * network calls.
 */

import type { MemoryLocation } from "@/types/memory";

const memoryGeoCache = new Map<string, string>();
const STORAGE_PREFIX = "keepsake_geo_v2_";

/** Rounds coordinates to 3 decimal places (~110m grid) for cache-key reuse. */
function toGridKey(lat: number, lng: number): string {
  return `${lat.toFixed(3)},${lng.toFixed(3)}`;
}

/**
 * Builds a clean Google Maps link from either an explicit `mapsUrl`,
 * GPS coordinates (`lat`/`lng`), or a human-readable place `label`.
 */
export function buildGoogleMapsUrl(
  location?: Partial<MemoryLocation> | null,
): string | null {
  if (!location) return null;

  const custom = location.mapsUrl?.trim();
  if (custom && (custom.startsWith("https://") || custom.startsWith("http://"))) {
    return custom;
  }

  if (
    typeof location.lat === "number" &&
    typeof location.lng === "number" &&
    Number.isFinite(location.lat) &&
    Number.isFinite(location.lng)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${location.lat.toFixed(6)},${location.lng.toFixed(6)}`;
  }

  const label = location.label?.trim();
  if (label && label.toLowerCase() !== "somewhere special") {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(label)}`;
  }

  return null;
}

/**
 * Resolves latitude/longitude into a human-readable place name via our
 * `/api/location/reverse` proxy.
 */
export async function reverseGeocode(
  lat: number,
  lng: number,
): Promise<string | null> {
  const key = toGridKey(lat, lng);

  const memHit = memoryGeoCache.get(key);
  if (memHit) return memHit;

  if (typeof window !== "undefined") {
    try {
      const sessionHit = sessionStorage.getItem(STORAGE_PREFIX + key);
      if (sessionHit) {
        memoryGeoCache.set(key, sessionHit);
        return sessionHit;
      }
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }

  try {
    const response = await fetch(
      `/api/location/reverse?lat=${encodeURIComponent(lat.toFixed(5))}&lng=${encodeURIComponent(lng.toFixed(5))}`,
    );

    if (!response.ok) return null;

    const data = (await response.json()) as { label?: string };
    const label = data.label?.trim() || null;

    if (label) {
      memoryGeoCache.set(key, label);
      if (typeof window !== "undefined") {
        try {
          sessionStorage.setItem(STORAGE_PREFIX + key, label);
        } catch {
          // Ignore storage quota errors.
        }
      }
    }

    return label;
  } catch {
    return null;
  }
}

export interface DetectedLocationResult {
  location: MemoryLocation;
  error?: string;
}

/**
 * Requests current browser geolocation, reverse-geocodes it into a place name,
 * and attaches a ready-to-open Google Maps link.
 */
export function detectCurrentLocation(): Promise<DetectedLocationResult> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve({
        location: { label: "" },
        error: "Location is not supported in this browser. Type a place name instead.",
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const label =
          (await reverseGeocode(lat, lng)) ||
          `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        const mapsUrl = buildGoogleMapsUrl({ lat, lng }) ?? undefined;
        resolve({
          location: { label, lat, lng, mapsUrl },
        });
      },
      (err) => {
        let message = "Could not detect your location. You can enter it manually.";
        if (err.code === err.PERMISSION_DENIED) {
          message = "Location permission denied. Type a place name to generate a Google Maps link.";
        } else if (err.code === err.TIMEOUT) {
          message = "Location lookup timed out. Tap refresh to retry or enter manually.";
        }
        resolve({
          location: { label: "" },
          error: message,
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 10_000,
        maximumAge: 180_000,
      },
    );
  });
}
