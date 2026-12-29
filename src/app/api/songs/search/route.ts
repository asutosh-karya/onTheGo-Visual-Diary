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

interface CategoryQuery {
  term: string;
  country: "IN" | "US";
  limit: number;
}

const CATEGORY_QUERIES: Record<string, CategoryQuery[]> = {
  "for-you": [
    { term: "bollywood hits", country: "IN", limit: 8 },
    { term: "top pop hits", country: "US", limit: 8 },
  ],
  trending: [
    { term: "bollywood 2025 hits", country: "IN", limit: 8 },
    { term: "billboard pop hits", country: "US", limit: 8 },
  ],
  "feels-good": [
    { term: "bollywood feel good happy", country: "IN", limit: 8 },
    { term: "feel good pop happy", country: "US", limit: 8 },
  ],
  relaxing: [
    { term: "hindi lofi acoustic chill", country: "IN", limit: 8 },
    { term: "chill acoustic lofi", country: "US", limit: 8 },
  ],
  energetic: [
    { term: "bollywood party dance", country: "IN", limit: 8 },
    { term: "workout dance pop", country: "US", limit: 8 },
  ],
  romantic: [
    { term: "bollywood romantic love", country: "IN", limit: 8 },
    { term: "romantic love ballad", country: "US", limit: 8 },
  ],
  nostalgic: [
    { term: "90s 2000s bollywood classics", country: "IN", limit: 8 },
    { term: "2000s throwback pop hits", country: "US", limit: 8 },
  ],
  indie: [
    { term: "indian indie acoustic", country: "IN", limit: 8 },
    { term: "indie folk pop", country: "US", limit: 8 },
  ],
};

function mapItunesTracks(raw: ItunesTrack[] | undefined): SongSearchResult[] {
  return (raw ?? [])
    .filter(
      (
        item,
      ): item is Required<
        Pick<
          ItunesTrack,
          "trackId" | "trackName" | "artistName" | "artworkUrl100" | "previewUrl"
        >
      > &
        ItunesTrack =>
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
      artworkUrl: item.artworkUrl100.replace("100x100bb", "200x200bb"),
      previewUrl: item.previewUrl,
      album: item.collectionName,
    }));
}

async function fetchItunes(
  term: string,
  limit: number,
  country?: "IN" | "US",
): Promise<SongSearchResult[]> {
  const itunesUrl = new URL("https://itunes.apple.com/search");
  itunesUrl.searchParams.set("media", "music");
  itunesUrl.searchParams.set("entity", "song");
  itunesUrl.searchParams.set("limit", String(limit));
  itunesUrl.searchParams.set("term", term);
  if (country) {
    itunesUrl.searchParams.set("country", country);
  }

  const upstream = await fetch(itunesUrl.toString(), {
    next: { revalidate: 3600 },
  });

  if (!upstream.ok) {
    throw new Error(`iTunes upstream responded with ${upstream.status}`);
  }

  const data = (await upstream.json()) as { results?: ItunesTrack[] };
  return mapItunesTracks(data.results);
}

/** Interleaves multiple track lists while deduplicating by `trackId`. */
function interleaveUnique(
  lists: SongSearchResult[][],
  maxItems = 14,
): SongSearchResult[] {
  const seen = new Set<string>();
  const merged: SongSearchResult[] = [];
  const maxLen = Math.max(0, ...lists.map((l) => l.length));

  for (let i = 0; i < maxLen && merged.length < maxItems; i++) {
    for (const list of lists) {
      const track = list[i];
      if (!track || seen.has(track.trackId)) continue;
      seen.add(track.trackId);
      merged.push(track);
      if (merged.length >= maxItems) break;
    }
  }

  return merged;
}

/**
 * GET /api/songs/search?term=<query>
 * GET /api/songs/search?category=<id>
 * Cached server proxy to Apple's iTunes Search API for 30-second song previews.
 */
export async function GET(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  const term = request.nextUrl.searchParams.get("term")?.trim() ?? "";
  const category = request.nextUrl.searchParams.get("category")?.trim() ?? "";

  try {
    let results: SongSearchResult[] = [];

    if (term.length >= 2) {
      results = await fetchItunes(term, 10);
    } else if (category && category in CATEGORY_QUERIES) {
      const queries = CATEGORY_QUERIES[category];
      const settled = await Promise.allSettled(
        queries.map((q) => fetchItunes(q.term, q.limit, q.country)),
      );
      const lists = settled
        .filter(
          (r): r is PromiseFulfilledResult<SongSearchResult[]> =>
            r.status === "fulfilled",
        )
        .map((r) => r.value);

      if (lists.length === 0) {
        return NextResponse.json(
          { error: "Song search service temporarily unavailable." },
          { status: 502 },
        );
      }

      results = interleaveUnique(lists, 14);
    } else {
      return NextResponse.json({ results: [] });
    }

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
      { status: 502 },
    );
  }
}
