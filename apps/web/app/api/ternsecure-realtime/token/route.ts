import { createRealtimeTokenHandler } from "@tern-secure/realtime/nextjs/server";
import { getRealtimeIdentity } from "@/lib/realtime-identity";

/** Short-lived realtime token for the signed-in member of this organization (VGT-130). */
export const POST = createRealtimeTokenHandler({
  serverUrl: process.env.NEXT_PUBLIC_SOCKET_URL,
  appSecret: process.env.TERNSECURE_REALTIME_SECRET,
  getIdentity: getRealtimeIdentity,
});
