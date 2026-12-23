import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { requireApiAuth } from "@/lib/auth";
import {
  getMemoriesCollection,
  getPictureBlobsCollection,
} from "@/lib/mongodb";
import { serializeMemory } from "@/lib/serializers";

function extensionForMime(mimeType: string | undefined): string {
  if (!mimeType) return "webp";
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
  if (mimeType.includes("png")) return "png";
  if (mimeType.includes("gif")) return "gif";
  if (mimeType.includes("avif")) return "avif";
  return "webp";
}

function datePrefix(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unknown-date";
  return d.toISOString().slice(0, 10);
}

/**
 * GET /api/export/zip
 * Exports all diary memories (metadata JSON + full-resolution photos) as a ZIP archive.
 */
export async function GET(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const memoriesCol = await getMemoriesCollection();
    const blobsCol = await getPictureBlobsCollection();

    const docs = await memoriesCol
      .find({})
      .sort({ capturedAt: -1, _id: -1 })
      .toArray();

    const serialized = docs.map(serializeMemory);
    const hashes = Array.from(new Set(serialized.map((m) => m.pictureHash)));

    const blobDocs =
      hashes.length > 0
        ? await blobsCol.find({ hash: { $in: hashes } }).toArray()
        : [];
    const blobByHash = new Map(blobDocs.map((b) => [b.hash, b]));

    const zip = new JSZip();
    const photosFolder = zip.folder("photos");

    const exportedMemories = serialized.map((memory) => {
      const blob = blobByHash.get(memory.pictureHash);
      let photoFile: string | null = null;

      if (blob && photosFolder) {
        const ext = extensionForMime(blob.mimeType);
        const filename = `${datePrefix(memory.capturedAt)}_${memory.id}.${ext}`;
        photoFile = `photos/${filename}`;
        photosFolder.file(filename, Buffer.from(blob.encodedData, "base64"), {
          compression: "STORE", // images are already compressed
        });
      }

      return {
        ...memory,
        photoFile,
      };
    });

    const exportedAt = new Date().toISOString();
    zip.file(
      "memories.json",
      JSON.stringify(
        {
          app: "Keepsake Visual Diary",
          exportedAt,
          count: exportedMemories.length,
          memories: exportedMemories,
        },
        null,
        2,
      ),
    );

    zip.file(
      "README.txt",
      [
        "Keepsake Visual Diary — Full Backup",
        `Exported at: ${exportedAt}`,
        `Memories: ${exportedMemories.length}`,
        "",
        "Contents:",
        "- memories.json : All diary entries (thoughts, dates, locations, moods, songs, and photo filenames).",
        "- photos/       : Full-resolution photo files for each memory.",
      ].join("\n"),
    );

    const zipBuffer = await zip.generateAsync({
      type: "uint8array",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });

    const today = new Date().toISOString().slice(0, 10);
    return new NextResponse(Buffer.from(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="keepsake-backup-${today}.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[GET /api/export/zip] Error:", error);
    return NextResponse.json(
      { error: "Failed to export diary backup." },
      { status: 500 },
    );
  }
}
