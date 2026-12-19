import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getPictureBlobsCollection } from "@/lib/mongodb";
import { SHA256_HEX_REGEX } from "@/lib/validation";

interface RouteContext {
  params: Promise<{ hash: string }>;
}

/**
 * GET /api/pictures/[hash]
 * Serves a content-addressed encoded picture string with immutable HTTP caching
 * and ETag / 304 support.
 */
export async function GET(request: NextRequest, context: RouteContext) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  const { hash } = await context.params;
  if (!SHA256_HEX_REGEX.test(hash)) {
    return NextResponse.json(
      { error: "Invalid picture hash format." },
      { status: 400 },
    );
  }

  const etag = `"${hash}"`;
  if (request.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }

  try {
    const collection = await getPictureBlobsCollection();
    const doc = await collection.findOne(
      { hash },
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
    );

    if (!doc) {
      return NextResponse.json(
        { error: "Picture not found." },
        { status: 404 },
      );
    }

    return NextResponse.json(doc, {
      headers: {
        ETag: etag,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    console.error("[GET /api/pictures/[hash]] Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch picture." },
      { status: 500 },
    );
  }
}
