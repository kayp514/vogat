import { toast } from "sonner";
import type { RealtimeEvent } from "@tern-secure/realtime/nextjs";

/** Shows realtime connection events as toasts, as the old SocketProvider did. */
export function showRealtimeEvent(event: RealtimeEvent) {
  switch (event.type) {
    case "connected":
      toast.success("Connected", {
        description: "Socket connection established successfully.",
        duration: 3000,
      });
      break;
    case "reconnecting":
      if (event.attempt === 1 || event.attempt % 3 === 0) {
        toast.info("Reconnecting...", {
          description: `Attempt ${event.attempt} to restore connection.`,
          duration: 3000,
        });
      }
      break;
    case "reconnected":
      toast.success("Reconnected", {
        description: "Connection restored.",
        duration: 3000,
      });
      break;
    case "disconnected":
      if (event.reason !== "io client disconnect") {
        toast.warning("Disconnected", {
          description: "Connection lost. Attempting to reconnect...",
          duration: 3000,
        });
      }
      break;
    case "error":
      toast.error(event.title, {
        description: event.description,
        duration: Infinity,
        action: { label: "Retry", onClick: event.retry },
      });
      break;
  }
}
