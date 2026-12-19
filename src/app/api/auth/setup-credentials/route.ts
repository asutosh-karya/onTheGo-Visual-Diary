import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { setupInitialCredentials } from "@/lib/users";
import { setupCredentialsSchema } from "@/lib/validation";

/**
 * POST /api/auth/setup-credentials
 * One-time setup called after the owner's first Google OAuth sign-in so they
 * can also log in with a username and password on future visits.
 */
export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized. Please sign in with Google first." },
      { status: 401 },
    );
  }

  try {
    const body = await request.json();
    const parsed = setupCredentialsSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid credential setup payload",
        },
        { status: 400 },
      );
    }

    const result = await setupInitialCredentials(
      parsed.data.username,
      parsed.data.password,
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 409 });
    }

    return NextResponse.json(
      { ok: true, username: result.username },
      { status: 201 },
    );
  } catch (error) {
    console.error("[POST /api/auth/setup-credentials] Error:", error);
    return NextResponse.json(
      { error: "Failed to save username and password." },
      { status: 500 },
    );
  }
}
