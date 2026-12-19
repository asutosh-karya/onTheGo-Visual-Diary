import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import type { SongSearchResult } from "@/types/memory";

interface ItunesTrack {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
}

/**
 * GET /api/songs/search?term=<query>
 * Cached server proxy to Apple's iTunes Search API for 30-second song previews.
 */
export async function GET(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  const term = request.nextUrl.searchParams.get("term")?.trim() ?? "";
  if (term.length < 2) {
    return NextResponse.json({ results: [] });
  }

  try {
    const itunesUrl = new URL("https://itunes.apple.com/search");
    itunesUrl.searchParams.set("media", "music");
    itunesUrl.searchParams.set("entity", "song");
    itunesUrl.searchParams.set("limit", "10");
    itunesUrl.searchParams.set("term", term);

    const upstream = await fetch(itunesUrl.toString(), {
      next: { revalidate: 3600 },
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: "Song search service temporarily unavailable." },
        { status: 502 },
      );
    }

    const data = (await upstream.json()) as { results?: ItunesTrack[] };

    const results: SongSearchResult[] = (data.results ?? [])
      .filter(
        (item): item is Required<Pick<ItunesTrack, "trackId" | "trackName" | "artistName" | "artworkUrl100" | "previewUrl">> & ItunesTrack =>
          Boolean(
            item.trackId &&
              item.trackName &&
              item.artistName &&
              item.artworkUrl100 &&
              item.previewUrl,
          ),
      )
      .map((item) => ({
        trackId: String(item.trackId),
        title: item.trackName,
        artist: item.artistName,
        // Request sharper 200x200 album art when available.
        artworkUrl: item.artworkUrl100.replace("100x100bb", "200x200bb"),
        previewUrl: item.previewUrl,
        album: item.collectionName,
      }));

    return NextResponse.json(
      { results },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        },
      },
    );
  } catch (error) {
    console.error("[GET /api/songs/search] Error:", error);
    return NextResponse.json(
      { error: "Failed to search songs." },
      { status: 500 },
    );
  }
}
