/**
 * Client-side export helpers for Keepsake memories.
 *
 * - `downloadMemoryCard`: one memory as a scrapbook-style Polaroid PNG.
 * - `downloadPictureBookPdf`: a chronological memory book PDF (cover plus one
 *   open-book spread per memory) with clickable Google Maps location links.
 *
 * Pages are drawn on a canvas using the app's own web fonts, so handwriting,
 * emoji, and non-Latin scripts look the same as on screen. PDF pages are
 * therefore images: links are real annotations, but text is not selectable.
 *
 * Text handling: empty thoughts get a placeholder; long thoughts shrink first,
 * then ellipsize on the card or continue on extra pages in the PDF; words
 * wider than a line are broken between graphemes.
 */

import { buildGoogleMapsUrl } from "@/lib/geocoding";
import { acquirePictureBlobUrl, releasePictureBlobUrl } from "@/lib/pictureCache";
import type { Memory } from "@/types/memory";

const EMPTY_THOUGHT_FALLBACK = "A quiet moment captured in time.";

const INK = "#3a2a20";
const INK_MUTED = "#8a7363";
const TERRACOTTA = "#b85c3c";
const PAPER = "#fbf4e6";

type Ctx = CanvasRenderingContext2D;
type Measure = (value: string) => number;

/* ------------------------------------------------------------------ */
/* Text helpers                                                         */
/* ------------------------------------------------------------------ */

/** Splits into user-perceived characters so emoji and Indic text stay whole. */
function graphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    return Array.from(new Intl.Segmenter().segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

/** Wraps text to `maxWidth`, keeping paragraph breaks. */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: Measure,
): string[] {
  const lines: string[] = [];

  for (const paragraph of text.split("\n")) {
    let current = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = current ? `${current} ${word}` : word;
      if (measure(candidate) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      current = "";
      if (measure(word) <= maxWidth) {
        current = word;
        continue;
      }
      for (const char of graphemes(word)) {
        if (current && measure(current + char) > maxWidth) {
          lines.push(current);
          current = "";
        }
        current += char;
      }
    }
    lines.push(current);
  }

  while (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Truncates a single line to `maxWidth`, ellipsising the end. */
export function truncateLine(
  text: string,
  maxWidth: number,
  measure: Measure,
): string {
  if (measure(text) <= maxWidth) return text;
  const chars = graphemes(text);
  while (chars.length > 0 && measure(`${chars.join("")}…`) > maxWidth) {
    chars.pop();
  }
  return `${chars.join("").trimEnd()}…`;
}

/** Keeps at most `maxLines`, marking the cut with an ellipsis. */
export function ellipsizeLines(
  lines: string[],
  maxLines: number,
  maxWidth: number,
  measure: Measure,
): string[] {
  if (lines.length <= maxLines) return lines;
  const visible = lines.slice(0, maxLines);
  visible[maxLines - 1] = truncateLine(
    `${visible[maxLines - 1]}…`,
    maxWidth,
    measure,
  );
  return visible;
}

function formatDate(iso: string, weekday = false): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    ...(weekday ? { weekday: "long" as const } : {}),
    month: "long",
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

/* ------------------------------------------------------------------ */
/* Fonts and images                                                     */
/* ------------------------------------------------------------------ */

interface ExportFonts {
  diary: string;
  hand: string;
  serif: string;
  sans: string;
}

/**
 * `next/font` registers fonts under generated names, exposed through CSS
 * variables, so canvas must read the real family names from the document.
 */
async function loadFonts(sampleText: string): Promise<ExportFonts> {
  const styles = getComputedStyle(document.documentElement);
  const family = (name: string, fallback: string) =>
    [styles.getPropertyValue(name).trim(), fallback].filter(Boolean).join(", ");

  const hand = family("--font-hand", "cursive");
  const fonts: ExportFonts = {
    hand,
    diary: family("--font-diary", hand),
    serif: family("--font-serif", "Georgia, serif"),
    sans: family("--font-sans", "sans-serif"),
  };

  await Promise.allSettled([
    document.fonts.load(`500 40px ${fonts.diary}`, sampleText || "a"),
    document.fonts.load(`500 40px ${fonts.hand}`, "a"),
    document.fonts.load(`500 40px ${fonts.serif}`, "a"),
    document.fonts.load(`600 40px ${fonts.sans}`, "a"),
  ]);
  return fonts;
}

async function loadMemoryImage(memory: Memory): Promise<HTMLImageElement | null> {
  try {
    const url = await acquirePictureBlobUrl(memory.pictureHash);
    if (!url) return null;
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img.naturalWidth > 0 ? img : null;
    } finally {
      releasePictureBlobUrl(memory.pictureHash);
    }
  } catch {
    return null;
  }
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  return { canvas, ctx };
}

/* ------------------------------------------------------------------ */
/* Scrapbook drawing primitives                                         */
/* ------------------------------------------------------------------ */

/** Cream paper with faint, repeatable fibre flecks. */
function drawPaper(ctx: Ctx, w: number, h: number): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 900; i += 1) {
    ctx.fillStyle =
      random() > 0.5 ? "rgba(140,105,70,0.07)" : "rgba(255,255,255,0.5)";
    ctx.fillRect(random() * w, random() * h, 1 + random() * 5, 1 + random() * 2);
  }
}

/** Semi-transparent washi tape centred on (cx, cy). */
function drawTape(
  ctx: Ctx,
  cx: number,
  cy: number,
  w: number,
  h: number,
  angle: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = color;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = "#ffffff";
  for (let x = -w / 2; x < w / 2; x += 22) ctx.fillRect(x, -h / 2, 9, h);
  ctx.restore();
}

/** Photo cover-cropped into a box, or the memory's palette when missing. */
function drawPhoto(
  ctx: Ctx,
  fonts: ExportFonts,
  memory: Memory,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (img) {
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    const gradient = ctx.createLinearGradient(x, y, x + w, y + h);
    gradient.addColorStop(0, memory.palette.dominant);
    gradient.addColorStop(1, memory.palette.accent);
    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.font = `500 34px ${fonts.sans}`;
    ctx.textAlign = "center";
    ctx.fillText("Photo unavailable", x + w / 2, y + h / 2);
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(58,42,32,0.16)";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
}

/** White instant-film frame with a soft shadow; origin is its top-left. */
function drawFrame(ctx: Ctx, w: number, h: number): void {
  ctx.save();
  ctx.shadowColor = "rgba(58,36,20,0.34)";
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 20;
  ctx.fillStyle = "#fffefb";
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/** Tilted ink stamp showing the mood. */
function drawMoodStamp(
  ctx: Ctx,
  fonts: ExportFonts,
  mood: string,
  cx: number,
  cy: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.1);
  ctx.font = `600 26px ${fonts.sans}`;
  const label = mood.toUpperCase();
  const w = ctx.measureText(label).width + 52;
  ctx.globalAlpha = 0.8;
  ctx.strokeStyle = TERRACOTTA;
  ctx.fillStyle = TERRACOTTA;
  ctx.lineWidth = 4;
  ctx.strokeRect(-w / 2, -30, w, 60);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-w / 2 + 7, -23, w - 14, 46);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, 2);
  ctx.restore();
}

/** Map-pin glyph whose tip rests at (x, y). */
function drawPin(ctx: Ctx, x: number, y: number, size: number): void {
  const r = size * 0.36;
  ctx.fillStyle = TERRACOTTA;
  ctx.beginPath();
  ctx.arc(x, y - size + r, r, Math.PI * 0.85, Math.PI * 0.15);
  ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.arc(x, y - size + r, r * 0.4, 0, Math.PI * 2);
  ctx.fill();
}

/* ------------------------------------------------------------------ */
/* PNG card                                                             */
/* ------------------------------------------------------------------ */

/** Downloads one memory as a 1200×1500 taped Polaroid on scrapbook paper. */
export async function downloadMemoryCard(memory: Memory): Promise<void> {
  const W = 1200;
  const H = 1500;
  const { canvas, ctx } = createCanvas(W, H);
  const raw = memory.thoughts?.trim() ?? "";
  const thought = raw || EMPTY_THOUGHT_FALLBACK;
  const [fonts, img] = await Promise.all([
    loadFonts(thought),
    loadMemoryImage(memory),
  ]);
  const measure: Measure = (v) => ctx.measureText(v).width;

  drawPaper(ctx, W, H);

  const frameW = 1010;
  const frameH = 1330;
  const inset = 46;
  const photoSize = frameW - inset * 2;
  ctx.save();
  ctx.translate(W / 2, H / 2 + 10);
  ctx.rotate(-0.022);
  ctx.translate(-frameW / 2, -frameH / 2);
  drawFrame(ctx, frameW, frameH);
  drawPhoto(ctx, fonts, memory, img, inset, inset, photoSize, photoSize - 40);
  drawTape(ctx, frameW / 2, 4, 270, 66, 0.035, memory.palette.accent);

  const captionTop = inset + photoSize - 40;
  if (memory.mood) {
    drawMoodStamp(ctx, fonts, memory.mood, frameW - 190, captionTop - 6);
  }

  const textW = frameW - 120;
  const thoughtTop = captionTop + 40;
  const thoughtH = memory.song ? 220 : 262;
  let size = 28;
  let lines: string[] = [];
  for (const candidate of [68, 58, 50, 44, 38, 33, 28]) {
    size = candidate;
    ctx.font = `500 ${size}px ${fonts.diary}`;
    const maxLines = Math.floor(thoughtH / (size * 1.2));
    const wrapped = wrapText(thought, textW, measure);
    lines = ellipsizeLines(wrapped, maxLines, textW, measure);
    if (wrapped.length <= maxLines) break;
  }
  const lineH = size * 1.2;
  ctx.textAlign = "center";
  ctx.fillStyle = raw ? INK : INK_MUTED;
  const blockTop = thoughtTop + (thoughtH - lines.length * lineH) / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, frameW / 2, blockTop + size * 0.9 + i * lineH);
  });

  ctx.fillStyle = INK_MUTED;
  ctx.font = `500 26px ${fonts.sans}`;
  if (memory.song) {
    ctx.fillText(
      truncateLine(`♪ ${memory.song.title} — ${memory.song.artist}`, textW, measure),
      frameW / 2,
      frameH - 88,
    );
  }
  const place = memory.location?.label?.trim();
  ctx.fillText(
    truncateLine(
      [formatDate(memory.capturedAt), place].filter(Boolean).join("  ·  "),
      textW,
      measure,
    ),
    frameW / 2,
    frameH - 42,
  );
  ctx.restore();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("Could not render the card image.");

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  // The end of an ObjectId is what differs between memories.
  link.download = `keepsake-${toDateStamp(memory.capturedAt)}-${memory.id.slice(-8)}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
}

/* ------------------------------------------------------------------ */
/* PDF memory book                                                      */
/* ------------------------------------------------------------------ */

const BOOK_W = 2000;
const BOOK_H = 1414;
const PDF_W_MM = 297;
const PDF_H_MM = 210;

/** Clickable area in canvas pixels. */
interface LinkArea {
  x: number;
  y: number;
  w: number;
  h: number;
  url: string;
}

export interface PictureBookPdfResult {
  /** Total PDF pages written (cover + spreads + continuation pages). */
  pages: number;
  /** Memories whose photo could not be loaded (palette placeholder used). */
  missingPhotos: number;
}

function drawCover(ctx: Ctx, fonts: ExportFonts, ordered: Memory[], img: HTMLImageElement | null) {
  const first = ordered[0];
  const last = ordered[ordered.length - 1];

  // Cloth-bound cover with a darker spine and stitched border.
  ctx.fillStyle = "#8f4a33";
  ctx.fillRect(0, 0, BOOK_W, BOOK_H);
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.fillRect(0, 0, 110, BOOK_H);
  ctx.strokeStyle = "rgba(255,238,214,0.55)";
  ctx.lineWidth = 4;
  ctx.setLineDash([22, 14]);
  ctx.strokeRect(160, 50, BOOK_W - 210, BOOK_H - 100);
  ctx.setLineDash([]);

  ctx.save();
  ctx.translate(290, 270);
  ctx.rotate(-0.05);
  drawFrame(ctx, 700, 840);
  drawPhoto(ctx, fonts, first, img, 38, 38, 624, 650);
  drawTape(ctx, 350, 2, 220, 56, 0.04, "#f0cf96");
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.font = `500 62px ${fonts.hand}`;
  ctx.fillText("where it begins", 350, 778);
  ctx.restore();

  const cx = 1480;
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff1dc";
  ctx.font = `500 150px ${fonts.serif}`;
  ctx.fillText("Keepsake", cx, 600);
  ctx.font = `500 66px ${fonts.hand}`;
  ctx.fillText("a book of moments worth keeping", cx, 700);
  ctx.font = `500 34px ${fonts.sans}`;
  ctx.fillStyle = "rgba(255,241,220,0.85)";
  const from = formatDate(first.capturedAt);
  const to = formatDate(last.capturedAt);
  ctx.fillText(from === to ? from : `${from} – ${to}`, cx, 830);
  ctx.fillText(
    `${ordered.length} ${ordered.length === 1 ? "memory" : "memories"}`,
    cx,
    885,
  );
}

/** Paper spread, centre fold, and the taped Polaroid on the left page. */
function drawSpreadBase(
  ctx: Ctx,
  fonts: ExportFonts,
  memory: Memory,
  img: HTMLImageElement | null,
  index: number,
) {
  drawPaper(ctx, BOOK_W, BOOK_H);
  const mid = BOOK_W / 2;
  const fold = ctx.createLinearGradient(mid - 110, 0, mid + 110, 0);
  fold.addColorStop(0, "rgba(90,60,35,0)");
  fold.addColorStop(0.5, "rgba(90,60,35,0.3)");
  fold.addColorStop(1, "rgba(90,60,35,0)");
  ctx.fillStyle = fold;
  ctx.fillRect(mid - 110, 0, 220, BOOK_H);

  const w = 760;
  const h = 1000;
  const tilt = index % 2 === 0 ? -0.035 : 0.03;
  ctx.save();
  ctx.translate(490, BOOK_H / 2);
  ctx.rotate(tilt);
  ctx.translate(-w / 2, -h / 2);
  drawFrame(ctx, w, h);
  drawPhoto(ctx, fonts, memory, img, 40, 40, w - 80, 800);
  drawTape(ctx, 30, 26, 200, 56, -0.7, memory.palette.accent);
  drawTape(ctx, w - 30, 26, 200, 56, 0.7, memory.palette.dominant);
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.font = `500 58px ${fonts.hand}`;
  ctx.fillText(formatDate(memory.capturedAt), w / 2, 936);
  ctx.restore();
}

/**
 * Downloads a chronological memory book PDF. Each location is a clickable
 * Google Maps link; long thoughts continue on extra spreads.
 */
export async function downloadPictureBookPdf(
  memories: Memory[],
  onProgress?: (completed: number, total: number) => void,
): Promise<PictureBookPdfResult> {
  if (memories.length === 0) {
    throw new Error("No memories to include in the Picture Book PDF.");
  }

  const ordered = [...memories].sort(
    (a, b) =>
      new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime(),
  );
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const fonts = await loadFonts(ordered.map((m) => m.thoughts).join(" "));
  const { canvas, ctx } = createCanvas(BOOK_W, BOOK_H);
  const measure: Measure = (v) => ctx.measureText(v).width;
  const scaleX = PDF_W_MM / BOOK_W;
  const scaleY = PDF_H_MM / BOOK_H;

  let pages = 0;
  const commitPage = (links: LinkArea[]) => {
    if (pages > 0) doc.addPage();
    pages += 1;
    doc.addImage(
      canvas.toDataURL("image/jpeg", 0.88),
      "JPEG",
      0,
      0,
      PDF_W_MM,
      PDF_H_MM,
    );
    for (const link of links) {
      doc.link(link.x * scaleX, link.y * scaleY, link.w * scaleX, link.h * scaleY, {
        url: link.url,
      });
    }
  };

  let missingPhotos = 0;
  const storyX = 1130;
  const storyW = 750;
  const storyBottom = 1270;

  for (let index = 0; index < ordered.length; index += 1) {
    const memory = ordered[index];
    const img = await loadMemoryImage(memory);
    if (!img) missingPhotos += 1;

    if (index === 0) {
      drawCover(ctx, fonts, ordered, img);
      commitPage([]);
    }

    const raw = memory.thoughts?.trim() ?? "";
    const thought = raw || EMPTY_THOUGHT_FALLBACK;
    const place = memory.location?.label?.trim() ?? "";
    const mapsUrl = buildGoogleMapsUrl(memory.location);
    let remaining: string[] | null = null;
    let size = 34;

    do {
      const links: LinkArea[] = [];
      const continued = remaining !== null;
      drawSpreadBase(ctx, fonts, memory, img, index);
      ctx.textAlign = "left";

      let y = 170;
      ctx.fillStyle = TERRACOTTA;
      ctx.font = `600 28px ${fonts.sans}`;
      ctx.fillText(
        continued ? "…continued" : formatDate(memory.capturedAt, true),
        storyX,
        y,
      );
      y += 40;

      if (!continued) {
        if (place) {
          const top = y;
          ctx.font = `500 46px ${fonts.serif}`;
          const placeLines = ellipsizeLines(
            wrapText(place, storyW - 56, measure),
            2,
            storyW - 56,
            measure,
          );
          y += 48;
          drawPin(ctx, storyX + 18, y + 4, 48);
          ctx.fillStyle = INK;
          for (const line of placeLines) {
            ctx.fillText(line, storyX + 56, y);
            y += 56;
          }
          if (mapsUrl) {
            ctx.font = `500 26px ${fonts.sans}`;
            ctx.fillStyle = TERRACOTTA;
            const label = "Open in Google Maps";
            ctx.fillText(label, storyX + 56, y - 8);
            ctx.fillRect(storyX + 56, y, measure(label), 2);
            y += 36;
            links.push({ x: storyX, y: top, w: storyW, h: y - top - 20, url: mapsUrl });
          }
        }
        if (memory.mood) {
          drawMoodStamp(ctx, fonts, memory.mood, storyX + 140, y + 44);
          y += 100;
        }
      }

      const available = storyBottom - y - (memory.song ? 130 : 0);
      if (remaining === null) {
        for (const candidate of [64, 56, 48, 42, 38, 34]) {
          size = candidate;
          ctx.font = `500 ${size}px ${fonts.diary}`;
          remaining = wrapText(thought, storyW, measure);
          if (remaining.length * size * 1.4 <= available) break;
        }
      }
      const queue: string[] = remaining ?? [];
      const lineH = size * 1.4;
      const perPage = Math.max(1, Math.floor(available / lineH));

      ctx.font = `500 ${size}px ${fonts.diary}`;
      for (let row = 0; row < perPage; row += 1) {
        const baseline = y + (row + 1) * lineH - size * 0.3;
        ctx.fillStyle = "rgba(120,140,170,0.22)";
        ctx.fillRect(storyX, baseline + size * 0.22, storyW, 2);
        if (row < queue.length) {
          ctx.fillStyle = raw ? INK : INK_MUTED;
          ctx.fillText(queue[row], storyX, baseline);
        }
      }
      remaining = queue.slice(perPage);

      if (memory.song) {
        ctx.fillStyle = INK;
        ctx.font = `600 28px ${fonts.sans}`;
        ctx.fillText(
          truncateLine(`♪ ${memory.song.title}`, storyW, measure),
          storyX,
          storyBottom - 50,
        );
        ctx.fillStyle = INK_MUTED;
        ctx.font = `500 25px ${fonts.sans}`;
        ctx.fillText(
          truncateLine(memory.song.artist, storyW, measure),
          storyX,
          storyBottom - 12,
        );
      }

      ctx.textAlign = "right";
      ctx.fillStyle = INK_MUTED;
      ctx.font = `500 24px ${fonts.sans}`;
      ctx.fillText(String(pages), BOOK_W - 90, BOOK_H - 60);
      commitPage(links);
    } while (remaining.length > 0);

    onProgress?.(index + 1, ordered.length);
  }

  doc.save(
    `keepsake-picture-book-${toDateStamp(ordered[0].capturedAt)}-to-${toDateStamp(
      ordered[ordered.length - 1].capturedAt,
    )}.pdf`,
  );
  return { pages, missingPhotos };
}
