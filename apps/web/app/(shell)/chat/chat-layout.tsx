"use client";

import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { ChatSidebar, type ChatTab } from "@/app/(shell)/chat/sidebar-chat";
import { ChatArea } from "@/app/(shell)/chat/chat-area";
import { ContactDetail } from "@/components/calls-chat/contact-detail";
import type { Contact } from "@/lib/contacts";
import { cn } from "@/lib/utils";

export function ChatLayout() {
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  // The right side shows a room or a contact, never both.
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [tab, setTab] = useState<ChatTab>("chats");
  const hasSelection = selectedRoomId !== null || selectedContact !== null;
  const [isMobile, setIsMobile] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
      if (window.innerWidth < 768) {
        setSidebarCollapsed(hasSelection);
      } else {
        setSidebarCollapsed(false);
      }
    };

    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, [hasSelection]);

  const handleSelectRoom = (roomId: string) => {
    setSelectedRoomId(roomId);
    setSelectedContact(null);
    if (isMobile) {
      setSidebarCollapsed(true);
    }
  };

  const handleSelectContact = (contact: Contact) => {
    setSelectedContact(contact);
    setSelectedRoomId(null);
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
                  tab={tab}
                  onTabChange={setTab}
                  selectedRoomId={selectedRoomId}
                  selectedContactId={selectedContact?.id ?? null}
                  onSelectRoom={handleSelectRoom}
                  onSelectContact={handleSelectContact}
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
            {(!isMobile || sidebarCollapsed) &&
              (selectedContact ? (
                <ContactDetail
                  key={selectedContact.id}
                  contact={selectedContact}
                  onBackToList={handleBackToList}
                  isMobile={isMobile}
                  onChanged={setSelectedContact}
                  onDeleted={() => setSelectedContact(null)}
                />
              ) : (
                <ChatArea
                  roomId={selectedRoomId}
                  onBackToList={handleBackToList}
                  isMobile={isMobile}
                  onLeft={() => setSelectedRoomId(null)}
                />
              ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
