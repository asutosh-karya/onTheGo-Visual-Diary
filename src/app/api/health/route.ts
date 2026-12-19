import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  getMemoriesCollection,
  getPictureBlobsCollection,
} from "@/lib/mongodb";
import type { StorageHealthResponse } from "@/types/memory";

/** MongoDB Atlas M0 free tier storage limit (512 MB). */
const M0_STORAGE_LIMIT_BYTES = 512 * 1024 * 1024;
const WARNING_THRESHOLD_PERCENT = 80;

/**
 * GET /api/health
 * Aggregates `sizeBytes` in `picture_blobs` to monitor MongoDB M0 free-tier
 * storage consumption and surface a soft warning above 80% capacity.
 */
export async function GET(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const [memories, pictureBlobs] = await Promise.all([
      getMemoriesCollection(),
      getPictureBlobsCollection(),
    ]);

    const [memoryCount, pictureStats] = await Promise.all([
      memories.estimatedDocumentCount(),
      pictureBlobs
        .aggregate<{ totalBytes: number; count: number }>([
          {
            $group: {
              _id: null,
              totalBytes: { $sum: "$sizeBytes" },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray(),
    ]);

    const usedBytes = pictureStats[0]?.totalBytes ?? 0;
    const pictureCount = pictureStats[0]?.count ?? 0;
    const usedPercent = Number(
      ((usedBytes / M0_STORAGE_LIMIT_BYTES) * 100).toFixed(2),
    );

    const payload: StorageHealthResponse = {
      status: "ok",
      storage: {
        usedBytes,
        limitBytes: M0_STORAGE_LIMIT_BYTES,
        usedPercent,
        pictureCount,
        memoryCount,
        warning: usedPercent >= WARNING_THRESHOLD_PERCENT,
      },
    };

    return NextResponse.json(payload);
  } catch (error) {
    console.error("[GET /api/health] Error:", error);
    return NextResponse.json(
      { error: "Unable to read storage health." },
      { status: 500 },
    );
  }
}
