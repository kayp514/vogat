"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { useRealtimeClient, type Presence } from "@tern-secure/realtime/nextjs";
import { useCall } from "@tern-secure/voice/nextjs";
import { isOnACall, ON_A_CALL } from "@/lib/calls-chat/presence";

/**
 * Shows the user as "On a call" to other members while a call is connected, and
 * restores their earlier status afterwards. Renders nothing.
 */
export function CallPresence() {
  const { isCallActive, callState } = useCall();
  const { clientId, isConnected, presenceState, setPresence } = useRealtimeClient();
  const onCall = isCallActive && callState === "established";
  const earlier = useRef<Presence | null>(null);

  const update = useEffectEvent((onCall: boolean) => {
    const current = presenceState.get(clientId)?.presence;
    if (onCall) {
      earlier.current ??= {
        status: current?.status ?? "online",
        customMessage: current?.customMessage ?? "",
      };
      setPresence(ON_A_CALL);
    } else if (earlier.current) {
      // A status chosen during the call stays.
      if (!current || isOnACall(current)) setPresence(earlier.current);
      earlier.current = null;
    }
  });

  // Also after a reconnect: the server starts every connection as online.
  useEffect(() => {
    if (isConnected) update(onCall);
  }, [isConnected, onCall]);

  return null;
}
