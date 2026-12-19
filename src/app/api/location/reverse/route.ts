import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";

interface NominatimResponse {
  address?: {
    amenity?: string;
    tourism?: string;
    road?: string;
    neighbourhood?: string;
    suburb?: string;
    city_district?: string;
    village?: string;
    town?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
  };
  display_name?: string;
}

/**
 * GET /api/location/reverse?lat=<num>&lng=<num>
 *
 * Server-side reverse geocoding proxy to OpenStreetMap Nominatim.
 * Proxying through Next.js avoids browser User-Agent / CORS blocks and allows
 * HTTP response caching for coordinates rounded to ~100m.
 */
export async function GET(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  const latParam = request.nextUrl.searchParams.get("lat");
  const lngParam = request.nextUrl.searchParams.get("lng");

  const lat = Number(latParam);
  const lng = Number(lngParam);

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return NextResponse.json(
      { error: "Valid lat and lng query parameters are required." },
      { status: 400 },
    );
  }

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;

  try {
    const nominatimUrl = new URL("https://nominatim.openstreetmap.org/reverse");
    nominatimUrl.searchParams.set("format", "jsonv2");
    nominatimUrl.searchParams.set("lat", lat.toFixed(5));
    nominatimUrl.searchParams.set("lon", lng.toFixed(5));
    nominatimUrl.searchParams.set("zoom", "16");
    nominatimUrl.searchParams.set("accept-language", "en");

    const upstream = await fetch(nominatimUrl.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "KeepsakeVisualDiary/1.0 (personal-diary-webapp)",
      },
      next: { revalidate: 86_400 },
    });

    if (!upstream.ok) {
      return NextResponse.json(
        {
          label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
          mapsUrl,
          fallback: true,
        },
        { status: 200 },
      );
    }

    const data = (await upstream.json()) as NominatimResponse;
    const addr = data.address;

    const primary =
      addr?.amenity ??
      addr?.tourism ??
      addr?.neighbourhood ??
      addr?.suburb ??
      addr?.city_district ??
      addr?.village ??
      addr?.town ??
      addr?.road;

    const city = addr?.city ?? addr?.town ?? addr?.county ?? addr?.state;

    let label: string | null = null;
    if (primary && city && primary !== city) {
      label = `${primary}, ${city}`;
    } else if (city) {
      label = addr?.country ? `${city}, ${addr.country}` : city;
    } else if (primary) {
      label = primary;
    } else if (data.display_name) {
      label = data.display_name
        .split(",")
        .slice(0, 2)
        .map((s) => s.trim())
        .join(", ");
    }

    return NextResponse.json(
      {
        label: label || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        mapsUrl,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
        },
      },
    );
  } catch (error) {
    console.error("[GET /api/location/reverse] Error:", error);
    return NextResponse.json({
      label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      mapsUrl,
      fallback: true,
    });
  }
}
