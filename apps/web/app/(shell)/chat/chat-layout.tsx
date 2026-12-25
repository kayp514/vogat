"use client";

import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { ChatSidebar } from "@/app/(shell)/chat/sidebar-chat";
import { ChatArea } from "@/app/(shell)/chat/chat-area";
import { cn } from "@/lib/utils";

export function ChatLayout() {
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
      if (window.innerWidth < 768) {
        setSidebarCollapsed(selectedRoomId !== null);
      } else {
        setSidebarCollapsed(false);
      }
    };

    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, [selectedRoomId]);

  const handleSelectRoom = (roomId: string) => {
    setSelectedRoomId(roomId);
    if (isMobile) {
      setSidebarCollapsed(true);
    }
  };

  const handleBackToList = () => {
    if (isMobile) {
      setSidebarCollapsed(false);
    }
  };

  return (
    <div className="h-full w-full flex p-2 bg-gray-100 dark:bg-gray-800">
      <Card className="w-full h-full border border-border shadow-xs rounded-lg overflow-hidden">
        <CardContent className="p-0 h-full flex">
          <div
            className={cn(
              "h-full transition-all duration-300 ease-in-out border-r border-border bg-card",
              isMobile
                ? sidebarCollapsed
                  ? "w-0 opacity-0"
                  : "w-full opacity-100"
                : "w-[350px]"
            )}
          >
            {(!isMobile || !sidebarCollapsed) && (
              <div className="h-full">
                <ChatSidebar
                  selectedRoomId={selectedRoomId}
                  onSelectRoom={handleSelectRoom}
                />
              </div>
            )}
          </div>

          <div
            className={cn(
              "h-full transition-all duration-300 ease-in-out bg-background flex-1 min-w-0",
              isMobile
                ? sidebarCollapsed
                  ? "w-full opacity-100"
                  : "w-0 opacity-0"
                : "flex-1"
            )}
          >
            {(!isMobile || sidebarCollapsed) && (
              <ChatArea
                roomId={selectedRoomId}
                onBackToList={handleBackToList}
                isMobile={isMobile}
                onLeft={() => setSelectedRoomId(null)}
              />
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
