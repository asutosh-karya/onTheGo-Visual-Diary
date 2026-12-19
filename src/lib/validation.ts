import { z } from "zod";
import { MOOD_OPTIONS } from "@/types/memory";

/**
 * Maximum allowed encoded image payload size in bytes (500 KB).
 * Protects MongoDB Atlas M0's 512 MB free-tier storage ceiling.
 */
export const MAX_ENCODED_IMAGE_BYTES = 500 * 1024;

/** Maximum number of hashes allowed in a single batch picture fetch. */
export const MAX_BATCH_PICTURE_HASHES = 12;

/** Regular expression matching a lowercase 64-character SHA-256 hex digest. */
export const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;

/** Regular expression matching a 6-digit hex color (e.g., "#1a2b3c"). */
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required").max(64),
  password: z.string().min(1, "Password is required").max(128),
});

export const setupCredentialsSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(32, "Username cannot exceed 32 characters")
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      "Username can only contain letters, numbers, dots, underscores, and hyphens",
    ),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password cannot exceed 128 characters"),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required").max(128),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(128, "New password cannot exceed 128 characters"),
});

export const locationSchema = z.object({
  label: z.string().trim().min(1).max(160),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  mapsUrl: z
    .string()
    .trim()
    .url("mapsUrl must be a valid URL")
    .max(500)
    .refine(
      (url) => url.startsWith("https://") || url.startsWith("http://"),
      "mapsUrl must start with http:// or https://",
    )
    .optional(),
});

export const songSchema = z.object({
  trackId: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(160),
  artist: z.string().trim().min(1).max(160),
  artworkUrl: z.string().url().max(500),
  previewUrl: z.string().url().max(500),
});

export const paletteSchema = z.object({
  dominant: z.string().regex(HEX_COLOR_REGEX, "Invalid dominant hex color"),
  accent: z.string().regex(HEX_COLOR_REGEX, "Invalid accent hex color"),
});

export const createMemorySchema = z.object({
  pictureHash: z
    .string()
    .regex(SHA256_HEX_REGEX, "pictureHash must be a valid SHA-256 hex digest"),
  blurDataUrl: z
    .string()
    .startsWith("data:image/", "blurDataUrl must be a valid image data URL")
    .max(4096, "blurDataUrl exceeds maximum allowed size"),
  thoughts: z.string().trim().max(2000, "Thoughts cannot exceed 2,000 characters"),
  capturedAt: z.string().datetime({ message: "capturedAt must be an ISO-8601 date" }),
  // The capture UI sends explicit `null` when a song or mood is not chosen.
  location: locationSchema.optional(),
  song: songSchema.nullable().optional(),
  palette: paletteSchema,
  mood: z.enum(MOOD_OPTIONS).nullable().optional(),
});

export const updateMemorySchema = z
  .object({
    thoughts: z.string().trim().max(2000).optional(),
    capturedAt: z.string().datetime().optional(),
    location: locationSchema.nullable().optional(),
    song: songSchema.nullable().optional(),
    mood: z.enum(MOOD_OPTIONS).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export const uploadPictureSchema = z.object({
  hash: z
    .string()
    .regex(SHA256_HEX_REGEX, "hash must be a valid SHA-256 hex digest"),
  encodedData: z
    .string()
    .min(1, "encodedData is required")
    .refine(
      (value) => Buffer.byteLength(value, "utf8") <= MAX_ENCODED_IMAGE_BYTES,
      `encodedData exceeds the ${MAX_ENCODED_IMAGE_BYTES / 1024} KB limit`,
    ),
  mimeType: z.enum(["image/webp", "image/jpeg"]),
  sizeBytes: z.number().int().positive().max(MAX_ENCODED_IMAGE_BYTES),
  width: z.number().int().positive().max(4096),
  height: z.number().int().positive().max(4096),
});

export const batchPicturesSchema = z.object({
  hashes: z
    .array(z.string().regex(SHA256_HEX_REGEX, "Invalid SHA-256 hash"))
    .min(1, "At least one hash is required")
    .max(
      MAX_BATCH_PICTURE_HASHES,
      `A maximum of ${MAX_BATCH_PICTURE_HASHES} hashes can be requested per batch`,
    ),
});
