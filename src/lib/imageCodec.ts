/**
 * Client-side image & string compression pipeline.
 *
 * Guarantees that the entire memory (encoded image string + metadata + blurDataUrl)
 * fits comfortably under 500 KB, even for large 12MP–48MP smartphone photos:
 *
 * 1. **Stage A (Adaptive WebP Quality)**: Resize to max 1080px and step down WebP
 *    quality (`0.76 -> 0.66 -> 0.56 -> 0.46 -> 0.36 -> 0.28`) targeting <= 200 KB.
 * 2. **Stage B (Adaptive Resolution Fallback)**: If a very complex photo still
 *    exceeds the 460 KB encoded-string budget (leaving >= 40 KB headroom for
 *    memory metadata, blurDataUrl, and BSON overhead so total memory < 500 KB),
 *    step down dimensions (`900px -> 720px -> 540px -> 400px`) until it fits.
 * 3. **Stage C (Optimal String Compression)**: Run native `CompressionStream("deflate-raw")`
 *    on the image bytes and keep the compressed `z1:<base64>` representation
 *    whenever it is smaller than raw `<base64>` (preventing expansion on
 *    already-entropy-coded WebP payloads while remaining 100% backward-compatible).
 * 4. Extract a 16x16px `blurDataUrl` (~300 bytes) and `palette` (`dominant` + `accent`).
 * 5. Compute the SHA-256 hash of the final `encodedData` string via Web Crypto.
 */

import type { MemoryPalette, PictureBlobPayload } from "@/types/memory";

/** Soft quality target in raw bytes (~200 KB) for crisp, fast-loading photos. */
const TARGET_SOFT_BYTES = 200 * 1024;

/**
 * Hard ceiling for the final encoded string (460 KB), leaving >= 40 KB headroom
 * for thoughts, location, song, palette, blurDataUrl, and BSON overhead so the
 * entire memory stays strictly under 500 KB.
 */
const MAX_ENCODED_STRING_BYTES = 460 * 1024;

/** Prefix marking a `deflate-raw` compressed base64 string. */
const DEFLATE_PREFIX = "z1:";

const DIMENSION_STEPS = [1080, 900, 720, 540, 400];
const QUALITY_STEPS = [0.76, 0.66, 0.56, 0.46, 0.36, 0.28];

export interface ProcessedImageResult {
  picture: PictureBlobPayload;
  blurDataUrl: string;
  palette: MemoryPalette;
  /** Temporary preview URL for immediate UI display; caller must revoke when done. */
  previewUrl: string;
}

/** Loads a File/Blob into an HTMLImageElement. */
function loadImageFromFile(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Failed to decode the selected image."));
    };
    img.src = objectUrl;
  });
}

/** Converts a canvas to a Blob with the requested mimeType and quality. */
function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: "image/webp" | "image/jpeg",
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/** Encodes a Uint8Array to a standard base64 string in chunks to avoid call-stack limits. */
function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/** Decodes a base64 string into a Uint8Array backed by a plain ArrayBuffer. */
function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Compresses bytes using the browser's native `CompressionStream("deflate-raw")`
 * when supported, returning `null` if unavailable.
 */
async function deflateBytes(
  bytes: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const stream = new Blob([bytes])
      .stream()
      .pipeThrough(new CompressionStream("deflate-raw"));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

/**
 * Decompresses `deflate-raw` bytes using native `DecompressionStream`.
 */
async function inflateBytes(
  bytes: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * Encodes raw image bytes into the smallest possible ASCII string:
 * compares `z1:<base64(deflate-raw(bytes))>` against `<base64(bytes)>` and
 * picks whichever is strictly smaller.
 */
async function encodeBytesToOptimalString(
  bytes: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const rawBase64 = uint8ArrayToBase64(bytes);
  const compressed = await deflateBytes(bytes);

  if (compressed && compressed.byteLength < bytes.byteLength) {
    const compressedString = DEFLATE_PREFIX + uint8ArrayToBase64(compressed);
    if (compressedString.length < rawBase64.length) {
      return compressedString;
    }
  }

  return rawBase64;
}

/** Computes the lowercase hex SHA-256 digest of a UTF-8 string using Web Crypto. */
async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

/**
 * Extracts a 16x16px blur placeholder data URL and a two-color ambient palette
 * (`dominant` + `accent`) from the already-decoded image.
 */
function extractBlurAndPalette(
  img: HTMLImageElement,
  mimeType: "image/webp" | "image/jpeg",
): { blurDataUrl: string; palette: MemoryPalette } {
  const tinyCanvas = document.createElement("canvas");
  tinyCanvas.width = 16;
  tinyCanvas.height = 16;
  const ctx = tinyCanvas.getContext("2d", { willReadFrequently: true });

  if (!ctx) {
    return {
      blurDataUrl: "",
      palette: { dominant: "#2c2836", accent: "#6d5b7b" },
    };
  }

  ctx.drawImage(img, 0, 0, 16, 16);
  const blurDataUrl = tinyCanvas.toDataURL(mimeType, 0.5);

  const { data } = ctx.getImageData(0, 0, 16, 16);
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;

  let bestAccentScore = -1;
  let accentR = 120;
  let accentG = 100;
  let accentB = 140;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (a < 128) continue;

    rSum += r;
    gSum += g;
    bSum += b;
    count++;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const saturation = max === 0 ? 0 : (max - min) / max;
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const midToneWeight = 1 - Math.abs(luminance - 0.5) * 1.6;
    const score = saturation * Math.max(0.1, midToneWeight);

    if (score > bestAccentScore) {
      bestAccentScore = score;
      accentR = r;
      accentG = g;
      accentB = b;
    }
  }

  const dominant =
    count > 0
      ? rgbToHex(rSum / count, gSum / count, bSum / count)
      : "#2c2836";
  const accent = rgbToHex(accentR, accentG, accentB);

  return {
    blurDataUrl,
    palette: { dominant, accent },
  };
}

/**
 * Compresses, string-encodes, hashes, and analyzes an image file entirely in
 * the browser, guaranteeing the full memory stays under 500 KB.
 */
export async function processImageForUpload(
  file: File,
): Promise<ProcessedImageResult> {
  const img = await loadImageFromFile(file);
  const longestEdge = Math.max(img.naturalWidth, img.naturalHeight);

  let bestBlob: Blob | null = null;
  let bestEncodedData = "";
  let bestMimeType: "image/webp" | "image/jpeg" = "image/webp";
  let bestWidth = 1;
  let bestHeight = 1;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D canvas context.");
  }

  // Adaptive two-stage loop: step down quality first, then dimensions if needed.
  outer: for (const maxEdge of DIMENSION_STEPS) {
    const scale = longestEdge > maxEdge ? maxEdge / longestEdge : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    canvas.width = width;
    canvas.height = height;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, width, height);

    let mimeType: "image/webp" | "image/jpeg" = "image/webp";
    let blob = await canvasToBlob(canvas, "image/webp", QUALITY_STEPS[0]);
    if (!blob || blob.type !== "image/webp") {
      mimeType = "image/jpeg";
      blob = await canvasToBlob(canvas, "image/jpeg", QUALITY_STEPS[0]);
    }
    if (!blob) continue;

    // Step down quality at the current resolution until under soft target (200 KB).
    for (
      let qIdx = 1;
      qIdx < QUALITY_STEPS.length && blob.size > TARGET_SOFT_BYTES;
      qIdx++
    ) {
      const nextBlob = await canvasToBlob(canvas, mimeType, QUALITY_STEPS[qIdx]);
      if (nextBlob) blob = nextBlob;
    }

    const bytes = new Uint8Array(await blob.arrayBuffer());
    const encodedData = await encodeBytesToOptimalString(bytes);

    bestBlob = blob;
    bestEncodedData = encodedData;
    bestMimeType = mimeType;
    bestWidth = width;
    bestHeight = height;

    // Stop as soon as the encoded string fits strictly inside the 460 KB budget.
    if (encodedData.length <= MAX_ENCODED_STRING_BYTES) {
      break outer;
    }
  }

  if (!bestBlob || !bestEncodedData) {
    throw new Error("Failed to compress image in browser.");
  }

  const encodedByteLength = bestEncodedData.length;
  if (encodedByteLength > MAX_ENCODED_STRING_BYTES) {
    throw new Error(
      "Image could not be compressed under 500 KB. Please try another photo.",
    );
  }

  const hash = await sha256Hex(bestEncodedData);
  const { blurDataUrl, palette } = extractBlurAndPalette(img, bestMimeType);
  const previewUrl = URL.createObjectURL(bestBlob);

  return {
    picture: {
      hash,
      encodedData: bestEncodedData,
      mimeType: bestMimeType,
      sizeBytes: encodedByteLength,
      width: bestWidth,
      height: bestHeight,
    },
    blurDataUrl,
    palette,
    previewUrl,
  };
}

/**
 * Decodes an encoded picture string (either `z1:<deflate-raw base64>` or
 * legacy raw `<base64>`) into a browser Blob URL for `<img>` rendering.
 */
export async function decodePictureToBlobUrl(
  encodedData: string,
  mimeType: "image/webp" | "image/jpeg",
): Promise<string> {
  let bytes: Uint8Array<ArrayBuffer>;

  if (encodedData.startsWith(DEFLATE_PREFIX)) {
    const compressedBytes = base64ToUint8Array(
      encodedData.slice(DEFLATE_PREFIX.length),
    );
    bytes = await inflateBytes(compressedBytes);
  } else {
    bytes = base64ToUint8Array(encodedData);
  }

  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}
