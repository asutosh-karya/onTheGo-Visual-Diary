/**
 * Shared domain types for Keepsake (On-The-Go Visual Diary).
 *
 * These interfaces are shared between API Route Handlers and client components
 * to guarantee end-to-end type safety.
 */

export const MOOD_OPTIONS = [
  "calm",
  "joyful",
  "nostalgic",
  "grateful",
  "adventurous",
  "reflective",
] as const;

export type Mood = (typeof MOOD_OPTIONS)[number];

export interface MemoryLocation {
  /** Human-readable place label (e.g., "Indiranagar, Bengaluru"). */
  label: string;
  lat?: number;
  lng?: number;
  /** Direct Google Maps URL so the saved place can be opened with one tap. */
  mapsUrl?: string;
}

export interface MemorySong {
  trackId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  /** 30-second audio preview URL returned by iTunes Search API. */
  previewUrl: string;
}

export interface MemoryPalette {
  /** Primary hex color extracted client-side from the photo. */
  dominant: string;
  /** Secondary hex accent color extracted client-side from the photo. */
  accent: string;
}

/**
 * Serialized Memory document returned by `/api/memories`.
 * Corresponds to Bucket 1 (`memories`) in MongoDB.
 */
export interface Memory {
  id: string;
  pictureHash: string;
  /** Tiny 16x16px WebP/JPEG data URL (~300 bytes) for instant blur-up rendering. */
  blurDataUrl: string;
  thoughts: string;
  /** ISO-8601 timestamp representing when the moment occurred. */
  capturedAt: string;
  location?: MemoryLocation;
  song?: MemorySong;
  palette: MemoryPalette;
  mood?: Mood;
  createdAt: string;
}

/**
 * Encoded picture payload stored in Bucket 2 (`picture_blobs`).
 */
export interface PictureBlobPayload {
  hash: string;
  encodedData: string;
  mimeType: "image/webp" | "image/jpeg";
  sizeBytes: number;
  width: number;
  height: number;
}

export interface PaginatedMemoriesResponse {
  items: Memory[];
  nextCursor: string | null;
  hasMore: boolean;
}

/** Response of `GET /api/memories/map`. */
export interface MapMemoriesResponse {
  /** Memories with GPS coordinates. */
  items: Memory[];
  /** Memories with a place name but no coordinates. */
  unplacedCount: number;
}

export interface SongSearchResult {
  trackId: string;
  title: string;
  artist: string;
  artworkUrl: string;
  previewUrl: string;
  album?: string;
}

export interface StorageHealthResponse {
  status: "ok";
  storage: {
    usedBytes: number;
    limitBytes: number;
    usedPercent: number;
    pictureCount: number;
    memoryCount: number;
    warning: boolean;
  };
}
