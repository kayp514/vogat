import type { Presence } from "@tern-secure/realtime/nextjs";

/** Sent as `busy` with this message while the user is on a call. */
export const ON_A_CALL: Presence = { status: "busy", customMessage: "On a call" };

export const isOnACall = (presence: Presence | undefined) =>
  presence?.status === ON_A_CALL.status && presence.customMessage === ON_A_CALL.customMessage;

/** The status in words. Someone without presence is offline. */
export function presenceLabel(presence: Presence | undefined): string {
  if (presence && isOnACall(presence)) return "On a call";
  switch (presence?.status ?? "offline") {
    case "online":
      return "Online";
    case "busy":
    case "dnd":
      return "Do not disturb";
    case "away":
      return "Away";
    case "offline":
      return "Offline";
    default:
      return "Unknown status";
  }
}
