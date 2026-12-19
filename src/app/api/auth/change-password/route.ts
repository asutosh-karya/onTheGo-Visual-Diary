import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { changeUserPassword, getOwnerUser } from "@/lib/users";
import { changePasswordSchema } from "@/lib/validation";

/**
 * POST /api/auth/change-password
 * Updates the diary owner's encrypted password in MongoDB after verifying
 * the current password.
 */
export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized. Please sign in first." },
      { status: 401 },
    );
  }

  try {
    const body = await request.json();
    const parsed = changePasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid password update payload",
        },
        { status: 400 },
      );
    }

    // If signed in via Google email, look up the configured local owner account.
    let targetUsername = session.sub;
    if (session.sub.includes("@")) {
      const owner = await getOwnerUser();
      if (!owner) {
        return NextResponse.json(
          { error: "Please set up your username and password first." },
          { status: 400 },
        );
      }
      targetUsername = owner.username;
    }

    const result = await changeUserPassword(
      targetUsername,
      parsed.data.currentPassword,
      parsed.data.newPassword,
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[POST /api/auth/change-password] Error:", error);
    return NextResponse.json(
      { error: "Failed to update password." },
      { status: 500 },
    );
  }
}
