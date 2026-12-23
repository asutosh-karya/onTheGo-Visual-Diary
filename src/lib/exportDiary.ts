/**
 * Client-side export helpers for Keepsake memories.
 *
 * - `downloadMemoryCard`: renders a single memory as a proper high-resolution
 *   Polaroid-style PNG card (photo, thoughts, date/location, mood, song).
 * - `downloadPictureBookPdf`: renders a chronological Picture Book PDF
 *   (cover page + one landscape spread per memory) for a chosen date range.
 *
 * Text handling (shared edge cases):
 * - Empty / whitespace-only thoughts fall back to a graceful placeholder.
 * - Very long thoughts shrink in font size first, then wrap; cards ellipsize
 *   at a fixed layout, while the PDF flows onto continuation pages so no
 *   words are lost.
 * - Single very long words (URLs, hashtags) are hard-broken across lines.
 * - Missing photos fall back to the extracted palette gradient/colour.
 */

import { acquirePictureBlobUrl, releasePictureBlobUrl } from "@/lib/pictureCache";
import type { Memory } from "@/types/memory";

const EMPTY_THOUGHT_FALLBACK = "A quiet moment captured in time.";
const CARD_EMPTY_THOUGHT_FALLBACK = "A quiet moment kept…";

/**
 * jsPDF's built-in fonts only cover the WinAnsi (Windows-1252) character set,
 * so emoji, CJK, and symbols like ♪/→ would render as gaps. This maps common
 * punctuation to safe equivalents and drops unsupported code points for PDF
 * text only — the PNG card export keeps the original text untouched.
 */
function toPdfSafeText(text: string): string {
  const keptPunctuation = new Set([
    0x2013, // en dash
    0x2014, // em dash
    0x2018, // left single quote
    0x2019, // right single quote
    0x201c, // left double quote
    0x201d, // right double quote
    0x2020, 0x2021, // dagger(s)
    0x2022, // bullet
    0x2026, // ellipsis
    0x2030, // per mille
    0x20ac, // euro
  ]);

  let result = "";
  for (const ch of text) {
    if (ch === "♪") continue;
    if (ch === "→") {
      result += "to";
      continue;
    }
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < 0x80 || (cp >= 0xa0 && cp <= 0xff) || keptPunctuation.has(cp)) {
      result += ch;
    }
    // Other code points (emoji, CJK, …) are dropped for the PDF rendering.
  }
  // Collapse runs of spaces/tabs (left behind by dropped glyphs) while
  // preserving intentional paragraph breaks for the wrapper.
  return result.replace(/[ \t]+/g, " ").trim();
}

/** Loads a memory's decoded photo via the reference-counted blob URL cache. */
async function loadMemoryImage(memory: Memory): Promise<HTMLImageElement | null> {
  const url = await acquirePictureBlobUrl(memory.pictureHash);
  if (!url) return null;

  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Image decode failed"));
      img.src = url;
    });
    return img.naturalWidth > 0 ? img : null;
  } catch {
    return null;
  } finally {
    releasePictureBlobUrl(memory.pictureHash);
  }
}

/**
 * Wraps text into lines no wider than `maxWidth`, using `measure` for width.
 * Preserves paragraph breaks, and hard-breaks words longer than a full line.
 */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (value: string) => number,
): string[] {
  const lines: string[] = [];

  for (const paragraph of text.split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }

    let current = "";
    const pushCurrent = () => {
      if (current) lines.push(current);
      current = "";
    };

    for (const word of words) {
      if (measure(word) > maxWidth) {
        // Single word longer than a full line: flush, then hard-break it.
        pushCurrent();
        let rest = word;
        while (rest.length > 1 && measure(rest) > maxWidth) {
          let cut = 1;
          while (cut < rest.length && measure(rest.slice(0, cut + 1)) <= maxWidth) {
            cut += 1;
          }
          lines.push(rest.slice(0, cut));
          rest = rest.slice(cut);
        }
        current = rest;
        continue;
      }

      const candidate = current ? `${current} ${word}` : word;
      if (measure(candidate) <= maxWidth) {
        current = candidate;
      } else {
        pushCurrent();
        current = word;
      }
    }
    pushCurrent();
  }

  // Trim trailing blank lines produced by trailing newlines.
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines.length > 0 ? lines : [""];
}

/** Truncates wrapped lines to `maxLines`, ellipsising the last visible line. */
export function ellipsizeLines(
  lines: string[],
  maxLines: number,
  maxWidth: number,
  measure: (value: string) => number,
): { lines: string[]; truncated: boolean } {
  if (lines.length <= maxLines) return { lines, truncated: false };
  if (maxLines <= 0) return { lines: [], truncated: true };

  const visible = lines.slice(0, maxLines);
  let last = visible[visible.length - 1];
  while (last.length > 0 && measure(`${last}…`) > maxWidth) {
    last = last.slice(0, -1).trimEnd();
  }
  visible[visible.length - 1] = last ? `${last}…` : "…";
  return { lines: visible, truncated: true };
}

/** Truncates a single line to `maxWidth`, ellipsising the end. */
export function truncateLine(
  text: string,
  maxWidth: number,
  measure: (value: string) => number,
): string {
  if (measure(text) <= maxWidth) return text;
  let cut = text;
  while (cut.length > 0 && measure(`${cut}…`) > maxWidth) {
    cut = cut.slice(0, -1).trimEnd();
  }
  return cut ? `${cut}…` : "…";
}

function formatCardDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatRangeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function toDateStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "undated";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function triggerDownload(href: string, filename: string): void {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/** Draws `img` cover-cropped into the (x, y, w, h) box, centre-cropped. */
function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const drawnW = img.naturalWidth * scale;
  const drawnH = img.naturalHeight * scale;
  ctx.drawImage(img, x + (w - drawnW) / 2, y + (h - drawnH) / 2, drawnW, drawnH);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Downloads one memory as a proper 1200×1500 Polaroid-style PNG card:
 * photo on top, then the thought (auto-sized to fit), date/location meta,
 * song line, and palette dots — matching the on-screen card design.
 */
export async function downloadMemoryCard(memory: Memory): Promise<void> {
  const W = 1200;
  const H = 1500;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");

  // Card paper background.
  ctx.fillStyle = "#FFFDF9";
  ctx.fillRect(0, 0, W, H);

  const img = await loadMemoryImage(memory);

  const photoX = 56;
  const photoY = 56;
  const photoW = W - photoX * 2;
  const photoH = 940;

  ctx.save();
  roundRectPath(ctx, photoX, photoY, photoW, photoH, 28);
  ctx.clip();

  if (img) {
    drawImageCover(ctx, img, photoX, photoY, photoW, photoH);
  } else {
    const gradient = ctx.createLinearGradient(
      photoX,
      photoY,
      photoX + photoW,
      photoY + photoH,
    );
    gradient.addColorStop(0, memory.palette.dominant);
    gradient.addColorStop(1, memory.palette.accent);
    ctx.fillStyle = gradient;
    ctx.fillRect(photoX, photoY, photoW, photoH);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "500 34px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Photo unavailable", W / 2, photoY + photoH / 2);
    ctx.textAlign = "left";
  }

  // Mood chip overlaid on the photo.
  if (memory.mood) {
    const label = memory.mood[0].toUpperCase() + memory.mood.slice(1);
    ctx.font = "600 30px Inter, sans-serif";
    const chipW = ctx.measureText(label).width + 44;
    const chipX = photoX + 24;
    const chipY = photoY + 24;
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    roundRectPath(ctx, chipX, chipY, chipW, 52, 26);
    ctx.fill();
    ctx.fillStyle = "#FFFBEB";
    ctx.textBaseline = "middle";
    ctx.fillText(label, chipX + 22, chipY + 28);
    ctx.textBaseline = "alphabetic";
  }
  ctx.restore();

  const textX = 72;
  const textMaxW = W - textX * 2;

  // Thoughts block: shrink font until it fits, then ellipsize (fixed card).
  const thoughtsRaw = memory.thoughts?.trim() ?? "";
  const thoughtsText = thoughtsRaw || CARD_EMPTY_THOUGHT_FALLBACK;
  const thoughtsTop = photoY + photoH + 56;
  const thoughtsMaxH = 205;

  let chosenSize = 24;
  let chosenLines: string[] = [];
  for (const size of [46, 42, 38, 34, 30, 26, 24]) {
    ctx.font = thoughtsRaw
      ? `500 ${size}px Caveat, Inter, cursive`
      : `italic 500 ${size}px Caveat, Inter, cursive`;
    const lineHeight = size * 1.28;
    const maxLines = Math.max(1, Math.floor(thoughtsMaxH / lineHeight));
    const wrapped = wrapText(thoughtsText, textMaxW, (v) =>
      ctx.measureText(v).width,
    );
    chosenSize = size;
    chosenLines = ellipsizeLines(wrapped, maxLines, textMaxW, (v) =>
      ctx.measureText(v).width,
    ).lines;
    if (wrapped.length <= maxLines) break;
  }

  ctx.font = thoughtsRaw
    ? `500 ${chosenSize}px Caveat, Inter, cursive`
    : `italic 500 ${chosenSize}px Caveat, Inter, cursive`;
  ctx.fillStyle = thoughtsRaw ? "#261B15" : "rgba(38,27,21,0.55)";
  const cardLineHeight = chosenSize * 1.28;
  chosenLines.forEach((line, i) => {
    ctx.fillText(line, textX, thoughtsTop + i * cardLineHeight);
  });

  // Song line (single line, ellipsised).
  let metaY = thoughtsTop + thoughtsMaxH + 34;
  if (memory.song) {
    ctx.font = "500 28px Inter, sans-serif";
    ctx.fillStyle = "rgba(38,27,21,0.75)";
    const songLine = truncateLine(
      `♪  ${memory.song.title} — ${memory.song.artist}`,
      textMaxW,
      (v) => ctx.measureText(v).width,
    );
    ctx.fillText(songLine, textX, metaY);
    metaY += 48;
  }

  // Date + location meta line, with palette dots pinned bottom-right.
  ctx.font = "500 28px Inter, sans-serif";
  ctx.fillStyle = "rgba(125,104,92,1)";
  const dateLabel = formatCardDate(memory.capturedAt);
  const locationLabel = memory.location?.label?.trim() ?? "";
  const dotsReserve = 92;
  const metaText = truncateLine(
    [dateLabel, locationLabel].filter(Boolean).join("  ·  "),
    textMaxW - dotsReserve,
    (v) => ctx.measureText(v).width,
  );
  ctx.fillText(metaText, textX, H - 56);

  const dotY = H - 66;
  ctx.fillStyle = memory.palette.dominant;
  ctx.beginPath();
  ctx.arc(W - textX - 44, dotY, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = memory.palette.accent;
  ctx.beginPath();
  ctx.arc(W - textX, dotY, 17, 0, Math.PI * 2);
  ctx.fill();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("Could not render the card image.");

  const objectUrl = URL.createObjectURL(blob);
  try {
    triggerDownload(
      objectUrl,
      `keepsake-${toDateStamp(memory.capturedAt)}-${memory.id.slice(0, 8)}.png`,
    );
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  }
}

/** Renders an image cover-cropped to a JPEG data URL at the target aspect. */
function imageToCoverDataUrl(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
): string {
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  drawImageCover(ctx, img, 0, 0, targetW, targetH);
  return canvas.toDataURL("image/jpeg", 0.85);
}

export interface PictureBookPdfResult {
  /** Total PDF pages written (cover + spreads + continuation pages). */
  pages: number;
  /** Memories whose photo could not be loaded (palette placeholder used). */
  missingPhotos: number;
}

/**
 * Downloads a chronological Picture Book PDF for the given memories:
 * a cover page, then one landscape A4 spread per memory (photo left,
 * story right — mirroring the on-screen Picture Book). Very long thoughts
 * flow onto continuation pages instead of being truncated.
 */
export async function downloadPictureBookPdf(
  memories: Memory[],
  onProgress?: (completed: number, total: number) => void,
): Promise<PictureBookPdfResult> {
  if (memories.length === 0) {
    throw new Error("No memories to include in the Picture Book PDF.");
  }

  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  const pageW = 297;
  const pageH = 210;
  const margin = 14;

  // Chronological order for a book (newest first arrives from the API).
  const ordered = [...memories].sort(
    (a, b) =>
      new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime(),
  );
  const first = ordered[0];
  const last = ordered[ordered.length - 1];

  // ---- Cover page -------------------------------------------------------
  doc.setFillColor(251, 245, 238);
  doc.rect(0, 0, pageW, pageH, "F");
  doc.setFillColor(first.palette.dominant);
  doc.rect(0, 0, pageW, 10, "F");
  doc.setTextColor(38, 27, 21);
  doc.setFont("times", "bold");
  doc.setFontSize(44);
  doc.text("Keepsake", pageW / 2, 88, { align: "center" });
  doc.setFont("times", "italic");
  doc.setFontSize(20);
  doc.text("A Picture Book of moments worth keeping", pageW / 2, 104, {
    align: "center",
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(13);
  doc.setTextColor(125, 104, 92);
  const rangeLabel =
    ordered.length === 1
      ? formatRangeDate(first.capturedAt)
      : `${formatRangeDate(first.capturedAt)}  to  ${formatRangeDate(last.capturedAt)}`;
  doc.text(rangeLabel, pageW / 2, 126, { align: "center" });
  doc.text(
    `${ordered.length} ${ordered.length === 1 ? "memory" : "memories"}`,
    pageW / 2,
    136,
    { align: "center" },
  );

  let pages = 1;
  let missingPhotos = 0;
  const measure = () => (value: string) => doc.getTextWidth(value);

  const photoX = margin;
  const photoY = margin;
  const photoW = 168;
  const photoH = pageH - margin * 2;
  const storyX = photoX + photoW + 12;
  const storyW = pageW - margin - storyX;
  const storyTop = margin + 4;
  const storyBottom = pageH - margin - 10;

  for (let index = 0; index < ordered.length; index += 1) {
    const memory = ordered[index];
    const img = await loadMemoryImage(memory);

    doc.addPage();
    pages += 1;

    // Photo (left page).
    if (img) {
      const dataUrl = imageToCoverDataUrl(img, 1000, 1080);
      if (dataUrl) {
        doc.addImage(dataUrl, "JPEG", photoX, photoY, photoW, photoH);
      } else {
        doc.setFillColor(memory.palette.accent);
        doc.rect(photoX, photoY, photoW, photoH, "F");
        missingPhotos += 1;
      }
    } else {
      missingPhotos += 1;
      doc.setFillColor(memory.palette.dominant);
      doc.rect(photoX, photoY, photoW, photoH, "F");
      doc.setTextColor(255, 253, 249);
      doc.setFont("helvetica", "italic");
      doc.setFontSize(14);
      doc.text(
        "Photo unavailable",
        photoX + photoW / 2,
        photoY + photoH / 2,
        { align: "center" },
      );
    }

    // Story (right page): date + location header.
    let cursorY = storyTop;
    doc.setTextColor(38, 27, 21);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(198, 107, 73);
    doc.text(formatCardDate(memory.capturedAt).toUpperCase(), storyX, cursorY);
    cursorY += 9;

    const locationLabel = toPdfSafeText(memory.location?.label?.trim() ?? "");
    if (locationLabel) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(15);
      doc.setTextColor(38, 27, 21);
      const locLines = ellipsizeLines(
        wrapText(locationLabel, storyW, measure()),
        2,
        storyW,
        measure(),
      ).lines;
      for (const line of locLines) {
        doc.text(line, storyX, cursorY);
        cursorY += 7.5;
      }
      cursorY += 3;
    }

    if (memory.mood) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(11);
      doc.setTextColor(125, 104, 92);
      doc.text(
        `Feeling ${memory.mood}`,
        storyX,
        cursorY,
      );
      cursorY += 9;
    }

    // Thoughts: shrink-to-fit, otherwise flow onto continuation pages.
    // Reserve space at the bottom for the song block so long thoughts
    // never overlap it.
    const thoughtsRaw = memory.thoughts?.trim() ?? "";
    const thoughtsText = toPdfSafeText(thoughtsRaw || EMPTY_THOUGHT_FALLBACK);
    const songReserveMm = memory.song ? 20 : 0;
    const availableH = storyBottom - cursorY - songReserveMm;

    let chosenSize = 10;
    let chosenLines: string[] = [];
    let linesPerPage = 1;
    for (const size of [17, 15, 13, 11, 10]) {
      doc.setFont("times", thoughtsRaw ? "normal" : "italic");
      doc.setFontSize(size);
      const wrapped = wrapText(thoughtsText, storyW, measure());
      const lineH = size * 0.3528 * 1.55;
      const perPage = Math.max(1, Math.floor(availableH / lineH));
      chosenSize = size;
      chosenLines = wrapped;
      linesPerPage = perPage;
      if (wrapped.length <= perPage) break;
    }

    doc.setFont("times", thoughtsRaw ? "normal" : "italic");
    doc.setFontSize(chosenSize);
    doc.setTextColor(38, 27, 21);
    const lineHeightMm = chosenSize * 0.3528 * 1.55;

    let lineIndex = 0;
    let firstChunk = true;
    while (lineIndex < chosenLines.length) {
      if (!firstChunk) {
        doc.addPage();
        pages += 1;
        // Keep photo context on continuation pages.
        if (img) {
          const dataUrl = imageToCoverDataUrl(img, 1000, 1080);
          if (dataUrl) doc.addImage(dataUrl, "JPEG", photoX, photoY, photoW, photoH);
        } else {
          doc.setFillColor(memory.palette.dominant);
          doc.rect(photoX, photoY, photoW, photoH, "F");
        }
        doc.setFont("helvetica", "italic");
        doc.setFontSize(11);
        doc.setTextColor(125, 104, 92);
        doc.text("…continued", storyX, storyTop);
        cursorY = storyTop + 9;
      }

      const chunk = chosenLines.slice(lineIndex, lineIndex + linesPerPage);
      for (const line of chunk) {
        doc.text(line, storyX, cursorY);
        cursorY += lineHeightMm;
      }
      lineIndex += chunk.length;
      firstChunk = false;
    }

    // Song footer, pinned into the reserved block at the story bottom.
    if (memory.song) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(38, 27, 21);
      const titleLines = ellipsizeLines(
        wrapText(toPdfSafeText(memory.song.title), storyW, measure()),
        2,
        storyW,
        measure(),
      ).lines;
      let songY = storyBottom - songReserveMm + 8;
      for (const line of titleLines) {
        doc.text(line, storyX, songY);
        songY += 6;
      }
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(125, 104, 92);
      doc.text(
        truncateLine(toPdfSafeText(memory.song.artist), storyW, measure()),
        storyX,
        songY + 1,
      );
      doc.setFontSize(9);
      doc.text("Soundtrack · 30s clip", storyX, storyBottom + 2);
    }

    // Page footer.
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(125, 104, 92);
    doc.text(
      `Keepsake · page ${pages}`,
      pageW - margin,
      pageH - 7,
      { align: "right" },
    );

    onProgress?.(index + 1, ordered.length);
  }

  doc.save(
    `keepsake-picture-book-${toDateStamp(first.capturedAt)}-to-${toDateStamp(last.capturedAt)}.pdf`,
  );

  return { pages, missingPhotos };
}
