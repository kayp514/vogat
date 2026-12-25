"use client"

import { createContext, useContext, useState } from "react"
import { AppSideBar } from "@/components/calls-chat/sidebar"
import { useCall } from "@tern-secure/voice/nextjs"
import { CallUI } from "@/components/calls-chat/callui"
import { CallPresence } from "@/components/calls-chat/call-presence"
import { CallNotification } from "@/components/calls-chat/callnotify"
import { cn } from "@/lib/utils"
import type { UserData, Participant, CallSession, CallerInfo } from "@/app/(shell)/type"
import { initializeCallSession } from "@/app/(shell)/type"
import { Toaster } from "@/components/ui/sonner"
import { SIPInitializer } from "@/app/(shell)/SIPInitializer"

type ShellContextValue = {
  startCall: (phoneNumber: string, callerInfo: CallerInfo, calleeInfo: CallerInfo) => Promise<void>
  /** Calls a contact's number, exactly as it is stored. */
  callContact: (phoneNumber: string, name: string) => Promise<void>
}

const ShellContext = createContext<ShellContextValue | null>(null)

/** Call actions of the shell, for pages under app/(shell). */
export function useShell(): ShellContextValue {
  const value = useContext(ShellContext)
  if (!value) throw new Error("useShell must be used inside CallShell")
  return value
}

interface CallShellProps {
  userData: UserData
  /** Decided on the server; everyone until the admin guard (VGT-93). */
  showAdmin: boolean
  children: React.ReactNode
}

/**
 * Chrome shared by the calls app and /admin (VGT-114): icon rail, SIP status,
 * call overlay and incoming-call card. It stays mounted across soft
 * navigations, so a call survives moving between `/` and `/admin`.
 */
export function CallShell({ userData, showAdmin, children }: CallShellProps) {
  const [currentCallerInfo, setCurrentCallerInfo] = useState<CallerInfo | null>(null)
  const [currentCalleeInfo, setCurrentCalleeInfo] = useState<CallerInfo | null>(null)

  const { 
    isCallActive, 
    activeNumber, 
    callState, 
    callType, 
    hangUp: handleEndCall, 
    setIsCallActive, 
    answer: handleAcceptCall, 
    reject: handleRejectCall, 
    makeCall: handleOutgoingCall,
  } = useCall()



  const [callSession, setCallSession] = useState<CallSession | null>(null)

  // Initialize call session for incoming calls when they arrive
  if (isCallActive && callType === 'incoming' && activeNumber && !callSession) {
    console.log('🔔 AppLayout: Initializing call session for incoming call from:', activeNumber);
    
    const incomingCallerInfo: CallerInfo = {
      id: activeNumber,
      uid: '',
      name: activeNumber,
      phoneNumber: activeNumber,
      email: '',
      avatar: '',
    };
    
    const incomingCalleeInfo: CallerInfo = {
      id: userData.id,
      uid: userData.uid,
      name: userData.name,
      phoneNumber: userData.phoneNumber || '',
      email: userData.email || '',
      avatar: userData.avatar || '',
    };
    
    const newSession = initializeCallSession(
      `call-${Date.now()}`, 
      incomingCallerInfo, 
      incomingCalleeInfo, 
      "incoming"
    );
    
    setCurrentCallerInfo(incomingCallerInfo);
    setCurrentCalleeInfo(incomingCalleeInfo);
    setCallSession(newSession);
  }
  
  // Clean up call session when call ends
  if (!isCallActive && callSession) {
    console.log('🧹 AppLayout: Cleaning up call session');
    setCallSession(null);
    setCurrentCallerInfo(null);
    setCurrentCalleeInfo(null);
  }

  const handleCall = async (phoneNumber: string, callerInfo: CallerInfo, calleeInfo: CallerInfo) => {
    setCurrentCallerInfo(callerInfo)
    setCurrentCalleeInfo(calleeInfo)

    const newSession = initializeCallSession(`call-${Date.now()}`, callerInfo, calleeInfo, "outgoing")
    setCallSession(newSession)

    await handleOutgoingCall(phoneNumber)
  }

  const callContact = (phoneNumber: string, name: string) =>
    handleCall(
      phoneNumber,
      { ...userData, isHost: true, isVideoOn: false, isMuted: false },
      { id: phoneNumber, uid: phoneNumber, name, phoneNumber, email: "", avatar: "" },
    )


  const toggleMaximize = () => {
    setCallSession((prev) =>
      prev
        ? {
            ...prev,
            isMaximized: !prev.isMaximized,
          }
        : null,
    )
  }

  const updateParticipant = (participantId: string, updates: Partial<Participant>) => {
    setCallSession((prev) => {
      if (!prev) return null
      return {
        ...prev,
        participants: prev.participants.map((p) => (p.id === participantId ? { ...p, ...updates } : p)),
      }
    })
  }

  const addParticipant = (userInfo: CallerInfo) => {
    const newParticipant: Participant = {
      ...userInfo,
      isVideoOn: false,
      isMuted: false,
      isHost: false,
      role: "participant",
    }

    setCallSession((prev) => {
      if (!prev) return null
      return {
        ...prev,
        participants: [...prev.participants, newParticipant],
      }
    })
  }


  const removeParticipant = (participantId: string) => {
    setCallSession((prev) => {
      if (!prev) return null
      const participant = prev.participants.find((p) => p.id === participantId)
      if (participant?.role === "caller" || participant?.role === "callee") {
        return prev
      }
      return {
        ...prev,
        participants: prev.participants.filter((p) => p.id !== participantId),
      }
    })
  }

  const isMaximized = callSession?.isMaximized || false

  return (
    <ShellContext.Provider value={{ startCall: handleCall, callContact }}>
      <SIPInitializer />
      <CallPresence />
      <aside className="fixed inset-y-0 left-0 z-20 w-16 shadow-xs">
        <AppSideBar showAdmin={showAdmin} />
      </aside>
      <div
        className={cn(
          "min-h-svh pl-16 transition-opacity duration-300 motion-reduce:transition-none",
          isCallActive && isMaximized && "opacity-50",
        )}
      >
        {children}
      </div>
      <Toaster position="top-center" />
      {isCallActive && callSession && currentCalleeInfo && currentCallerInfo && (
        <div
          aria-live="polite"
          className={cn(
          "fixed z-50 transition-opacity duration-300 motion-reduce:transition-none",
          isMaximized 
            ? "inset-0 ml-[60px] mt-14"
            : "right-0 top-14 w-[300px]"
        )}>
          {callType === 'incoming' && callState === 'establishing' ? (
            <CallNotification
              callerNumber={activeNumber}
              onAccept={handleAcceptCall}
              onReject={handleRejectCall}
            />
          ) : (
            <CallUI
              callerInfo={currentCallerInfo}
              calleeInfo={currentCalleeInfo}
              activeNumber={activeNumber}
              callState={callState}
              callType={callType}
              handleEndCall={handleEndCall}
              setIsCallActive={setIsCallActive}
              isMaximized={callSession.isMaximized}
              setIsMaximized={toggleMaximize}
              participants={callSession.participants}
              onParticipantUpdate={updateParticipant}
              onParticipantAdd={addParticipant}
              onParticipantRemove={removeParticipant}
            />
            )}
        </div>
      )}
    </ShellContext.Provider>
  )
}
