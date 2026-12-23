import { NextRequest, NextResponse } from "next/server";
import { Filter, ObjectId } from "mongodb";
import { requireApiAuth } from "@/lib/auth";
import { getMemoriesCollection, MemoryDocument } from "@/lib/mongodb";
import { serializeMemory } from "@/lib/serializers";
import { createMemorySchema } from "@/lib/validation";
import type { PaginatedMemoriesResponse } from "@/types/memory";

const DEFAULT_PAGE_LIMIT = 12;
const MAX_PAGE_LIMIT = 24;

/**
 * Parses a composite cursor of the form `<isoDate>_<objectIdHex>` used for
 * deterministic, index-backed cursor pagination on `{ capturedAt: -1, _id: -1 }`.
 */
function parseCursor(cursorParam: string | null): {
  capturedAt: Date;
  id: ObjectId;
} | null {
  if (!cursorParam) return null;
  const separatorIndex = cursorParam.lastIndexOf("_");
  if (separatorIndex === -1) return null;

  const isoPart = cursorParam.slice(0, separatorIndex);
  const idPart = cursorParam.slice(separatorIndex + 1);

  const capturedAt = new Date(isoPart);
  if (Number.isNaN(capturedAt.getTime()) || !ObjectId.isValid(idPart)) {
    return null;
  }

  return { capturedAt, id: new ObjectId(idPart) };
}

/**
 * Parses optional `from`/`to` date-range parameters for filtering by
 * `capturedAt`. Accepts full ISO timestamps or date-only `YYYY-MM-DD` values
 * (a date-only `to` is treated as the inclusive end of that day, UTC).
 * Returns an `error` string for invalid input or an inverted range.
 */
function parseDateRange(
  fromParam: string | null,
  toParam: string | null,
): { from?: Date; to?: Date; error?: string } {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
  let from: Date | undefined;
  let to: Date | undefined;

  if (fromParam) {
    const parsed = new Date(
      dateOnly.test(fromParam) ? `${fromParam}T00:00:00.000Z` : fromParam,
    );
    if (Number.isNaN(parsed.getTime())) {
      return { error: "Invalid `from` date. Use an ISO date (YYYY-MM-DD)." };
    }
    from = parsed;
  }

  if (toParam) {
    const parsed = new Date(
      dateOnly.test(toParam) ? `${toParam}T23:59:59.999Z` : toParam,
    );
    if (Number.isNaN(parsed.getTime())) {
      return { error: "Invalid `to` date. Use an ISO date (YYYY-MM-DD)." };
    }
    to = parsed;
  }

  if (from && to && from > to) {
    return { error: "`from` date must be on or before the `to` date." };
  }

  return { from, to };
}

/**
 * GET /api/memories?cursor=<isoDate>_<id>&limit=12&from=YYYY-MM-DD&to=YYYY-MM-DD
 * Returns a cursor-paginated page of lightweight memory metadata documents,
 * optionally restricted to a `capturedAt` date range (used by PDF export).
 */
export async function GET(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const { searchParams } = request.nextUrl;
    const rawLimit = Number(searchParams.get("limit") ?? DEFAULT_PAGE_LIMIT);
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(MAX_PAGE_LIMIT, Math.floor(rawLimit)))
      : DEFAULT_PAGE_LIMIT;

    const range = parseDateRange(
      searchParams.get("from"),
      searchParams.get("to"),
    );
    if (range.error) {
      return NextResponse.json({ error: range.error }, { status: 400 });
    }

    const cursor = parseCursor(searchParams.get("cursor"));

    const conditions: Filter<MemoryDocument>[] = [];
    if (range.from || range.to) {
      conditions.push({
        capturedAt: {
          ...(range.from ? { $gte: range.from } : {}),
          ...(range.to ? { $lte: range.to } : {}),
        },
      });
    }
    if (cursor) {
      conditions.push({
        $or: [
          { capturedAt: { $lt: cursor.capturedAt } },
          { capturedAt: cursor.capturedAt, _id: { $lt: cursor.id } },
        ],
      });
    }

    const filter: Filter<MemoryDocument> =
      conditions.length === 0
        ? {}
        : conditions.length === 1
          ? conditions[0]
          : { $and: conditions };

    const collection = await getMemoriesCollection();
    const docs = await collection
      .find(filter)
      .sort({ capturedAt: -1, _id: -1 })
      .limit(limit + 1)
      .toArray();

    const hasMore = docs.length > limit;
    const pageDocs = hasMore ? docs.slice(0, limit) : docs;
    const items = pageDocs.map(serializeMemory);

    const lastDoc = pageDocs[pageDocs.length - 1];
    const nextCursor =
      hasMore && lastDoc
        ? `${lastDoc.capturedAt.toISOString()}_${lastDoc._id.toHexString()}`
        : null;

    const payload: PaginatedMemoriesResponse = {
      items,
      nextCursor,
      hasMore,
    };

    return NextResponse.json(payload);
  } catch (error) {
    console.error("[GET /api/memories] Error:", error);
    return NextResponse.json(
      { error: "Failed to load memories." },
      { status: 500 },
    );
  }
}

/**
 * POST /api/memories
 * Validates and inserts a new memory metadata document into Bucket 1 (`memories`).
 */
export async function POST(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json();
    const parsed = createMemorySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid memory payload",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const now = new Date();
    const doc: MemoryDocument = {
      pictureHash: data.pictureHash,
      blurDataUrl: data.blurDataUrl,
      thoughts: data.thoughts,
      capturedAt: new Date(data.capturedAt),
      location: data.location,
      // Normalise explicit nulls from the client into absent fields in Mongo.
      song: data.song ?? undefined,
      palette: data.palette,
      mood: data.mood ?? undefined,
      createdAt: now,
    };

    const collection = await getMemoriesCollection();
    const result = await collection.insertOne(doc);

    return NextResponse.json(
      serializeMemory({ ...doc, _id: result.insertedId }),
      { status: 201 },
    );
  } catch (error) {
    console.error("[POST /api/memories] Error:", error);
    return NextResponse.json(
      { error: "Failed to save memory." },
      { status: 500 },
    );
  }
}
