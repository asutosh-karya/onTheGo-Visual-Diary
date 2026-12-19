import { NextRequest, NextResponse } from "next/server";
import {
  OAUTH_STATE_COOKIE_NAME,
  attachSessionCookie,
  isAllowedGoogleEmail,
  isGoogleOAuthConfigured,
} from "@/lib/auth";

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
}

interface GoogleUserInfo {
  email?: string;
  email_verified?: boolean;
  name?: string;
}

/**
 * GET /api/auth/google/callback
 *
 * Exchanges the Google authorization code for an access token, verifies the
 * user's email against the sole allowed owner (`ALLOWED_GOOGLE_EMAIL` env var),
 * and sets the signed HttpOnly session cookie on success.
 */
export async function GET(request: NextRequest) {
  const loginRedirect = (errorCode: string) => {
    const res = NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(errorCode)}`, request.url),
    );
    res.cookies.set({
      name: OAUTH_STATE_COOKIE_NAME,
      value: "",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return res;
  };

  if (!isGoogleOAuthConfigured()) {
    return loginRedirect("google_not_configured");
  }

  const { searchParams } = request.nextUrl;
  const oauthError = searchParams.get("error");
  if (oauthError) {
    return loginRedirect("oauth_cancelled");
  }

  const code = searchParams.get("code");
  const returnedState = searchParams.get("state");
  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;

  if (!code || !returnedState || !expectedState || returnedState !== expectedState) {
    return loginRedirect("invalid_state");
  }

  const origin = process.env.NEXT_PUBLIC_APP_URL?.trim() || request.nextUrl.origin;
  const redirectUri = `${origin.replace(/\/$/, "")}/api/auth/google/callback`;

  try {
    // 1. Exchange authorization code for tokens
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      return loginRedirect("oauth_failed");
    }

    const tokenData = (await tokenRes.json()) as GoogleTokenResponse;
    if (!tokenData.access_token) {
      return loginRedirect("oauth_failed");
    }

    // 2. Fetch verified user profile from Google's OpenID Connect userinfo endpoint
    const userInfoRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
        },
      },
    );

    if (!userInfoRes.ok) {
      return loginRedirect("oauth_failed");
    }

    const userInfo = (await userInfoRes.json()) as GoogleUserInfo;

    // 3. Enforce strict single-account allowlist
    if (!userInfo.email_verified || !isAllowedGoogleEmail(userInfo.email)) {
      return loginRedirect("unauthorized_email");
    }

    // 4. Issue signed HttpOnly session cookie and redirect to the diary
    const response = NextResponse.redirect(new URL("/", request.url));
    response.cookies.set({
      name: OAUTH_STATE_COOKIE_NAME,
      value: "",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    await attachSessionCookie(response, userInfo.email!.trim().toLowerCase());
    return response;
  } catch (error) {
    console.error("[GET /api/auth/google/callback] Error:", error);
    return loginRedirect("oauth_failed");
  }
}
