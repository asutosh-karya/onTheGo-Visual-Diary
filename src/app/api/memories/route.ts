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
 * GET /api/memories?cursor=<isoDate>_<id>&limit=12
 * Returns a cursor-paginated page of lightweight memory metadata documents.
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

    const cursor = parseCursor(searchParams.get("cursor"));

    const filter: Filter<MemoryDocument> = cursor
      ? {
          $or: [
            { capturedAt: { $lt: cursor.capturedAt } },
            { capturedAt: cursor.capturedAt, _id: { $lt: cursor.id } },
          ],
        }
      : {};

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
