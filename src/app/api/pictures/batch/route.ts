import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getPictureBlobsCollection } from "@/lib/mongodb";
import { batchPicturesSchema } from "@/lib/validation";
import type { PictureBlobPayload } from "@/types/memory";

/**
 * POST /api/pictures/batch
 * Fetches up to 12 uncached picture blobs in a single MongoDB `$in` query,
 * minimizing connection pool pressure and IOPS on MongoDB Atlas M0.
 */
export async function POST(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json();
    const parsed = batchPicturesSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid batch request" },
        { status: 400 },
      );
    }

    const uniqueHashes = Array.from(new Set(parsed.data.hashes));
    const collection = await getPictureBlobsCollection();

    const docs = await collection
      .find(
        { hash: { $in: uniqueHashes } },
        {
          projection: {
            _id: 0,
            hash: 1,
            encodedData: 1,
            mimeType: 1,
            sizeBytes: 1,
            width: 1,
            height: 1,
          },
        },
      )
      .toArray();

    const pictures: Record<string, PictureBlobPayload> = {};
    for (const doc of docs) {
      pictures[doc.hash] = {
        hash: doc.hash,
        encodedData: doc.encodedData,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        width: doc.width,
        height: doc.height,
      };
    }

    return NextResponse.json({ pictures });
  } catch (error) {
    console.error("[POST /api/pictures/batch] Error:", error);
    return NextResponse.json(
      { error: "Failed to batch fetch pictures." },
      { status: 500 },
    );
  }
}
