import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getMemoriesCollection } from "@/lib/mongodb";
import { serializeMemory } from "@/lib/serializers";
import type { MapMemoriesResponse } from "@/types/memory";

const MAX_MAP_MEMORIES = 2000;

/**
 * GET /api/memories/map
 * Returns every memory with GPS coordinates (newest first), plus how many
 * have only a typed place name and so cannot be placed on the map.
 */
export async function GET(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const collection = await getMemoriesCollection();
    const [docs, unplacedCount] = await Promise.all([
      collection
        .find({
          "location.lat": { $type: "number" },
          "location.lng": { $type: "number" },
        })
        .sort({ capturedAt: -1, _id: -1 })
        .limit(MAX_MAP_MEMORIES)
        .toArray(),
      collection.countDocuments({
        "location.label": { $exists: true },
        $or: [
          { "location.lat": { $not: { $type: "number" } } },
          { "location.lng": { $not: { $type: "number" } } },
        ],
      }),
    ]);

    const payload: MapMemoriesResponse = {
      items: docs.map(serializeMemory),
      unplacedCount,
    };
    return NextResponse.json(payload);
  } catch (error) {
    console.error("[GET /api/memories/map] Error:", error);
    return NextResponse.json(
      { error: "Failed to load the memory map." },
      { status: 500 },
    );
  }
}
