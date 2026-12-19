import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getPictureBlobsCollection } from "@/lib/mongodb";
import { uploadPictureSchema } from "@/lib/validation";

/**
 * POST /api/pictures
 * Content-addressed upsert into Bucket 2 (`picture_blobs`).
 * Identical photos (matching SHA-256 hash) are automatically deduplicated.
 */
export async function POST(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json();
    const parsed = uploadPictureSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid picture payload",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const { hash, encodedData, mimeType, sizeBytes, width, height } =
      parsed.data;

    const collection = await getPictureBlobsCollection();

    // `$setOnInsert` guarantees existing identical blobs are untouched and deduplicated.
    const result = await collection.updateOne(
      { hash },
      {
        $setOnInsert: {
          hash,
          encodedData,
          mimeType,
          sizeBytes,
          width,
          height,
          createdAt: new Date(),
        },
      },
      { upsert: true },
    );

    return NextResponse.json(
      {
        hash,
        deduplicated: result.upsertedCount === 0,
      },
      { status: result.upsertedCount > 0 ? 201 : 200 },
    );
  } catch (error) {
    console.error("[POST /api/pictures] Error:", error);
    return NextResponse.json(
      { error: "Failed to store picture." },
      { status: 500 },
    );
  }
}
