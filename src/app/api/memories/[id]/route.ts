import { NextRequest, NextResponse } from "next/server";
import { ObjectId, UpdateFilter } from "mongodb";
import { requireApiAuth } from "@/lib/auth";
import {
  getMemoriesCollection,
  getPictureBlobsCollection,
  MemoryDocument,
} from "@/lib/mongodb";
import { serializeMemory } from "@/lib/serializers";
import { updateMemorySchema } from "@/lib/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/memories/[id]
 * Fetches a single memory metadata document by ObjectId.
 */
export async function GET(request: NextRequest, context: RouteContext) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid memory ID." }, { status: 400 });
  }

  try {
    const collection = await getMemoriesCollection();
    const doc = await collection.findOne({ _id: new ObjectId(id) });
    if (!doc) {
      return NextResponse.json({ error: "Memory not found." }, { status: 404 });
    }
    return NextResponse.json(serializeMemory(doc));
  } catch (error) {
    console.error("[GET /api/memories/[id]] Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch memory." },
      { status: 500 },
    );
  }
}

/**
 * PATCH /api/memories/[id]
 * Updates editable fields (thoughts, capturedAt, location, song, mood).
 */
export async function PATCH(request: NextRequest, context: RouteContext) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid memory ID." }, { status: 400 });
  }

  try {
    const body = await request.json();
    const parsed = updateMemorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid update payload" },
        { status: 400 },
      );
    }

    const $set: Partial<MemoryDocument> = {};
    const $unset: Record<string, ""> = {};

    if (parsed.data.thoughts !== undefined) $set.thoughts = parsed.data.thoughts;
    if (parsed.data.capturedAt !== undefined) {
      $set.capturedAt = new Date(parsed.data.capturedAt);
    }
    if (parsed.data.location === null) {
      $unset.location = "";
    } else if (parsed.data.location !== undefined) {
      $set.location = parsed.data.location;
    }
    if (parsed.data.song === null) {
      $unset.song = "";
    } else if (parsed.data.song !== undefined) {
      $set.song = parsed.data.song;
    }
    if (parsed.data.mood === null) {
      $unset.mood = "";
    } else if (parsed.data.mood !== undefined) {
      $set.mood = parsed.data.mood;
    }

    const updateDoc: UpdateFilter<MemoryDocument> = {};
    if (Object.keys($set).length > 0) updateDoc.$set = $set;
    if (Object.keys($unset).length > 0) updateDoc.$unset = $unset;

    const collection = await getMemoriesCollection();
    const updated = await collection.findOneAndUpdate(
      { _id: new ObjectId(id) },
      updateDoc,
      { returnDocument: "after" },
    );

    if (!updated) {
      return NextResponse.json({ error: "Memory not found." }, { status: 404 });
    }

    return NextResponse.json(serializeMemory(updated));
  } catch (error) {
    console.error("[PATCH /api/memories/[id]] Error:", error);
    return NextResponse.json(
      { error: "Failed to update memory." },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/memories/[id]
 * Deletes a memory and automatically cleans up its `picture_blobs` document if
 * no other memory references that `pictureHash`, reclaiming M0 free-tier storage.
 */
export async function DELETE(request: NextRequest, context: RouteContext) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid memory ID." }, { status: 400 });
  }

  try {
    const memories = await getMemoriesCollection();
    const deleted = await memories.findOneAndDelete({ _id: new ObjectId(id) });

    if (!deleted) {
      return NextResponse.json({ error: "Memory not found." }, { status: 404 });
    }

    // Check if any remaining memory still references this pictureHash.
    const remainingRefs = await memories.countDocuments({
      pictureHash: deleted.pictureHash,
    });

    if (remainingRefs === 0) {
      const pictureBlobs = await getPictureBlobsCollection();
      await pictureBlobs.deleteOne({ hash: deleted.pictureHash });
    }

    return NextResponse.json({
      ok: true,
      id,
      reclaimedBlob: remainingRefs === 0,
    });
  } catch (error) {
    console.error("[DELETE /api/memories/[id]] Error:", error);
    return NextResponse.json(
      { error: "Failed to delete memory." },
      { status: 500 },
    );
  }
}
