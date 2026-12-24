import { createRealtimeTokenHandler } from "@tern-secure/realtime/nextjs/server";
import { SOCKET_URL } from "../../socket-url";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

/**
 * Gives a token for any user that the URL names, without a sign-in. So it works
 * only in development. A realtime server on another machine must be allowed with
 * ALLOW_REMOTE_SERVER=true: use a test app there, never the secret of a real one.
 */
export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404 });

  const isLocal = LOCAL_HOSTS.includes(new URL(SOCKET_URL).hostname);
  if (!isLocal && process.env.ALLOW_REMOTE_SERVER !== "true") {
    console.error(`${SOCKET_URL} is not on this machine. Set ALLOW_REMOTE_SERVER=true to use it. See README.md.`);
    return new Response(null, { status: 403 });
  }

  const userId = new URL(request.url).searchParams.get("user");
  return createRealtimeTokenHandler({
    serverUrl: SOCKET_URL,
    appSecret: process.env.TERNSECURE_REALTIME_SECRET,
    getIdentity: async () => (userId ? { status: "allowed", userId } : { status: "signed_out" }),
  })();
}
