import type { WithId } from "mongodb";
import type { MemoryDocument } from "@/lib/mongodb";
import type { Memory } from "@/types/memory";

/**
 * Serializes a MongoDB `MemoryDocument` into a JSON-safe `Memory` DTO.
 */
export function serializeMemory(doc: WithId<MemoryDocument>): Memory {
  return {
    id: doc._id.toHexString(),
    pictureHash: doc.pictureHash,
    blurDataUrl: doc.blurDataUrl,
    thoughts: doc.thoughts,
    capturedAt: doc.capturedAt.toISOString(),
    location: doc.location,
    song: doc.song,
    palette: doc.palette,
    mood: doc.mood,
    createdAt: doc.createdAt.toISOString(),
  };
}
