import { createRealtimeTokenHandler } from "@tern-secure/realtime/nextjs/server";
import { SOCKET_URL } from "../../socket-url";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

/**
 * Gives a token for any user that the URL names, without a sign-in. So it works
 * only in development, and only with a realtime server on this machine.
 */
export async function POST(request: Request) {
  const isLocal = LOCAL_HOSTS.includes(new URL(SOCKET_URL).hostname);
  if (process.env.NODE_ENV !== "development" || !isLocal) return new Response(null, { status: 404 });

  const userId = new URL(request.url).searchParams.get("user");
  return createRealtimeTokenHandler({
    serverUrl: SOCKET_URL,
    appSecret: process.env.TERNSECURE_REALTIME_SECRET,
    getIdentity: async () => (userId ? { status: "allowed", userId } : { status: "signed_out" }),
  })();
}
