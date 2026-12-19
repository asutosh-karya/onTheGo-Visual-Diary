import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getOwnerUser } from "@/lib/users";

/**
 * GET /api/auth/me
 * Returns the currently authenticated user and whether first-time local
 * username/password setup is still required, or 401 when unauthenticated.
 */
export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  try {
    const owner = await getOwnerUser();
    return NextResponse.json({
      authenticated: true,
      user: { username: session.sub },
      needsCredentialSetup: !owner,
      localUsername: owner?.username ?? null,
    });
  } catch (error) {
    console.error("[GET /api/auth/me] Error:", error);
    return NextResponse.json(
      { error: "Unable to verify account status." },
      { status: 500 },
    );
  }
}
