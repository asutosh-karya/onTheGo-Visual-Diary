import { NextResponse, type NextRequest } from "next/server";

/**
 * Hardcoded single-user authentication for Keepsake.
 *
 * Implemented exclusively with the Web Crypto API (no `node:crypto`) so the
 * same module runs in the Edge middleware and in Node.js route handlers.
 *
 * Session tokens have the form `<base64url(payload)>.<base64url(hmacSha256)>`,
 * where the payload is `{ sub, exp }`. Keeping credentials and signing logic
 * in this single module makes it easy to swap in real accounts later.
 */

/**
 * The only Google account permitted to access the diary via Google OAuth.
 * Read exclusively from the `ALLOWED_GOOGLE_EMAIL` environment variable. If it
 * is unset, every Google sign-in is rejected.
 */
export const ALLOWED_GOOGLE_EMAIL = (process.env.ALLOWED_GOOGLE_EMAIL ?? "")
  .trim()
  .toLowerCase();

export const SESSION_COOKIE_NAME = "keepsake_session";
export const OAUTH_STATE_COOKIE_NAME = "keepsake_oauth_state";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
const DEV_FALLBACK_SECRET = "keepsake-dev-only-secret-do-not-use-in-prod";

/** Returns true only if the verified Google email matches the sole allowed owner. */
export function isAllowedGoogleEmail(email: string | undefined): boolean {
  if (!email || !ALLOWED_GOOGLE_EMAIL) return false;
  return constantTimeEquals(email.trim().toLowerCase(), ALLOWED_GOOGLE_EMAIL);
}

/** Checks whether Google OAuth credentials are configured in the environment. */
export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim(),
  );
}

export interface SessionPayload {
  sub: string;
  exp: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let hmacKeyPromise: Promise<CryptoKey> | null = null;

/**
 * Returns the HMAC signing key, derived from `SESSION_SECRET`.
 * In production a missing secret is a hard error; in development a clearly
 * labelled fallback is used so local setup stays frictionless.
 */
function getHmacKey(): Promise<CryptoKey> {
  if (!hmacKeyPromise) {
    let secret = process.env.SESSION_SECRET;
    if (!secret) {
      if (process.env.NODE_ENV === "production") {
        throw new Error("SESSION_SECRET must be set in production.");
      }
      secret = DEV_FALLBACK_SECRET;
    }

    hmacKeyPromise = crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
  }
  return hmacKeyPromise;
}

/** Encodes raw bytes as unpadded base64url. */
function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Decodes unpadded base64url into raw bytes. */
function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
  const binary = atob(padded);
  // Allocate an explicit ArrayBuffer so the result is a valid `BufferSource`.
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Constant-time string comparison that does not short-circuit on the first
 * mismatching character, limiting timing side-channels.
 */
function constantTimeEquals(a: string, b: string): boolean {
  const bytesA = encoder.encode(a);
  const bytesB = encoder.encode(b);
  const length = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < length; i++) {
    diff |= (bytesA[i] ?? 0) ^ (bytesB[i] ?? 0);
  }
  return diff === 0;
}

/** Creates an HMAC-SHA256 signed session token for `username`. */
export async function createSessionToken(username: string): Promise<string> {
  const payload: SessionPayload = {
    sub: username,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encodedPayload = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign(
    "HMAC",
    await getHmacKey(),
    encoder.encode(encodedPayload),
  );

  return `${encodedPayload}.${bytesToBase64Url(new Uint8Array(signature))}`;
}

/**
 * Validates a session token's signature and expiry.
 * Returns the decoded payload, or `null` if the token is missing, malformed,
 * tampered with, or expired.
 */
export async function verifySessionToken(
  token: string | undefined,
): Promise<SessionPayload | null> {
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [encodedPayload, encodedSignature] = parts;

  try {
    const isValid = await crypto.subtle.verify(
      "HMAC",
      await getHmacKey(),
      base64UrlToBytes(encodedSignature),
      encoder.encode(encodedPayload),
    );
    if (!isValid) return null;

    const parsed = JSON.parse(
      decoder.decode(base64UrlToBytes(encodedPayload)),
    ) as Partial<SessionPayload>;

    if (
      typeof parsed.sub !== "string" ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return { sub: parsed.sub, exp: parsed.exp };
  } catch {
    return null;
  }
}

/** Reads and verifies the session cookie from an incoming request. */
export function getSessionFromRequest(
  request: NextRequest,
): Promise<SessionPayload | null> {
  return verifySessionToken(request.cookies.get(SESSION_COOKIE_NAME)?.value);
}

/** Attaches the signed HttpOnly session cookie to a response. */
export async function attachSessionCookie(
  response: NextResponse,
  username: string,
): Promise<void> {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: await createSessionToken(username),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

/** Clears the session cookie on logout. */
export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Guard for API route handlers. Returns a 401 response when the request is
 * unauthenticated, or `null` when it may proceed.
 *
 * Usage: `const authError = await requireApiAuth(request); if (authError) return authError;`
 */
export async function requireApiAuth(
  request: NextRequest,
): Promise<NextResponse | null> {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized. Please sign in to access your diary." },
      { status: 401 },
    );
  }
  return null;
}
