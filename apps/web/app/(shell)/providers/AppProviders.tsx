"use client";

import { createContext, useContext } from "react";
import type { UserData } from "@/app/(shell)/type";
import { toast } from "sonner";
import { VoiceProvider, type VoiceError } from "@tern-secure/voice/nextjs";
import { readSavedSipConfig } from "@/lib/calls-chat/sip-credentials";
import { QueryProvider } from "@/app/(shell)/providers/QueryProvider";
import { RealtimeProvider } from "@tern-secure/realtime/nextjs";
import { ChatProvider } from "@tern-secure/chat/nextjs";
import { showRealtimeEvent } from "@/lib/realtime-events";
import { ConnectionProgress } from "@/components/calls-chat/connection-status";
import { Toaster } from "@/components/ui/sonner";

/** Public socket URL. The app secret stays in the token route (VGT-130). */
const REALTIME_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "";

const realtimeFallback = (
  <div className="flex items-center justify-center min-h-screen p-4 bg-background">
    <ConnectionProgress />
  </div>
);

function showVoiceError({ title, description }: VoiceError) {
  toast.error(title, { description });
}

const UserDataContext = createContext<UserData | null>(null);

/** The signed-in user, from the server session. Only inside app/(shell). */
export function useUserData(): UserData {
  const userData = useContext(UserDataContext);
  if (!userData) throw new Error("useUserData must be used inside AppProviders");
  return userData;
}

/**
 * SIP, realtime and React Query providers, shared by the calls app and /admin
 * so a call survives moving between them (VGT-114).
 */
export function AppProviders({
  userData,
  children,
}: {
  userData: UserData;
  children: React.ReactNode;
}) {
  return (
    <UserDataContext.Provider value={userData}>
      <VoiceProvider getCredentials={readSavedSipConfig} onError={showVoiceError}>
        <RealtimeProvider
          url={REALTIME_URL}
          clientId={userData.uid}
          fallback={realtimeFallback}
          onEvent={showRealtimeEvent}
        >
          <ChatProvider clientMetaData={userData}>
            <QueryProvider>{children}</QueryProvider>
          </ChatProvider>
          <Toaster position="top-center" />
        </RealtimeProvider>
      </VoiceProvider>
    </UserDataContext.Provider>
  );
}
