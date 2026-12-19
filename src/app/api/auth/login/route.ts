import { NextRequest, NextResponse } from "next/server";
import { attachSessionCookie } from "@/lib/auth";
import { verifyUserCredentials } from "@/lib/users";
import { loginSchema } from "@/lib/validation";

/**
 * POST /api/auth/login
 * Verifies username/password against the salted scrypt hash stored in MongoDB
 * (`users` collection) and sets an HttpOnly signed session cookie.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid login payload" },
        { status: 400 },
      );
    }

    const { username, password } = parsed.data;
    const valid = await verifyUserCredentials(username, password);
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401 },
      );
    }

    const normalizedUsername = username.trim().toLowerCase();
    const response = NextResponse.json({
      ok: true,
      username: normalizedUsername,
    });
    await attachSessionCookie(response, normalizedUsername);
    return response;
  } catch (error) {
    console.error("[POST /api/auth/login] Error:", error);
    return NextResponse.json(
      { error: "Unable to process login request." },
      { status: 500 },
    );
  }
}
