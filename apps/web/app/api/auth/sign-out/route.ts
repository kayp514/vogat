import { clearNextSessionCookie } from "@tern-secure/nextjs/admin";
import { authHandlerOptions } from "@/lib/auth";

export const runtime = "nodejs";

/**
 * Signs out from the no-access page (VGT-55). The proxy refuses server actions
 * from a user without access to the organization, so that page cannot use the
 * `clearNextSessionCookie` action. Paths under /api/auth are public.
 */
export async function POST(request: Request) {
  // Another site must not be able to sign the user out with a form.
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get("host")) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const result = await clearNextSessionCookie({
    cookies: authHandlerOptions.cookies,
    revokeRefreshTokensOnSignOut: authHandlerOptions.revokeRefreshTokensOnSignOut,
  });
  return Response.json({ success: result.success }, { status: result.success ? 200 : 500 });
}
