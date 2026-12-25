"use client";

import { useState, type FormEvent } from "react";
import { Loader2, MessageSquare, Plus } from "lucide-react";
import { toast } from "sonner";
import { useCreateRoom } from "@tern-secure/chat/nextjs";
import { useUserData } from "@/app/(shell)/providers/AppProviders";
import { MemberPicker } from "@/components/calls-chat/member-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { chatErrorMessage } from "@/lib/calls-chat/rooms";

interface NewMessageDialogProps {
  onCreated: (roomId: string) => void;
}

/** One person opens the direct chat with them; several people make a new group. */
export function NewMessageDialog({ onCreated }: NewMessageDialogProps) {
  const { uid } = useUserData();
  const { openDirect, createGroup, send } = useCreateRoom();
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const isGroup = selectedIds.length > 1;

  const start = async (event: FormEvent) => {
    event.preventDefault();
    if (selectedIds.length === 0 || isCreating) return;

    setIsCreating(true);
    try {
      const room = isGroup
        ? await createGroup(selectedIds, title.trim() || undefined)
        : await openDirect(selectedIds[0]);
      if (message.trim()) send(room.id, message.trim());
      onCreated(room.id);
      setSelectedIds([]);
      setTitle("");
      setMessage("");
      setOpen(false);
    } catch (error) {
      toast.error("Could not start the conversation", { description: chatErrorMessage(error) });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" className="size-8" aria-label="New Conversation">
          <Plus aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start" side="right" sideOffset={10}>
        <div className="border-b p-4">
          <h4 className="text-sm font-medium">New Conversation</h4>
          <p className="mt-1 text-xs text-muted-foreground">
            Select one member to chat, or several to create a group
          </p>
        </div>
        <form onSubmit={start} className="flex flex-col gap-4 p-4">
          <MemberPicker
            label={isGroup ? `Recipients (${selectedIds.length})` : "Recipient"}
            selectedIds={selectedIds}
            onChange={setSelectedIds}
            excludedIds={[uid]}
          />
          {isGroup && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="group-name">Group name (optional)</Label>
              <Input
                id="group-name"
                name="group-name"
                autoComplete="off"
                maxLength={200}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="message">Initial message (optional)</Label>
            <Textarea
              id="message"
              name="message"
              placeholder="Type message…"
              maxLength={8000}
              className="max-h-[290px] min-h-[80px] resize-y"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
          </div>
          <Button type="submit" className="w-full" disabled={selectedIds.length === 0 || isCreating}>
            {isCreating ? (
              <Loader2 aria-hidden="true" className="animate-spin" />
            ) : (
              <MessageSquare aria-hidden="true" />
            )}
            {isGroup ? "Create Group" : "Start Conversation"}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
