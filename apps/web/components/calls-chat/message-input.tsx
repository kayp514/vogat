"use client";

import { useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Send, Paperclip, Image as ImageIcon, FileText, Mic } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";


interface MessageInputProps {
  onSendMessage?: (content: string) => void;
  onTyping?: (isTyping: boolean) => void;
  disabled?: boolean;
}

export function MessageInput({ onSendMessage, onTyping, disabled = false }: MessageInputProps) {
  const [message, setMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // While composing, Enter accepts the suggested characters.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setMessage(e.target.value);
    onTyping?.(e.target.value.trim() !== "");
  };

  const handleSendMessage = () => {
    if (!message.trim() || disabled) return;
    onSendMessage?.(message.trim());
    setMessage("");
    inputRef.current?.focus();
  };

  return (
    <div className="p-2 border-t bg-background sticky bottom-0 z-20 w-full">
      <div className="max-w-3xl mx-auto">
        <div className="relative flex items-center gap-2 max-w-full">
          <div className="absolute left-0 flex items-center pl-3 gap-1.5 z-10">
            {/* The server can't send files yet: kept, disabled, for the design. */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full hover:bg-accent"
                  aria-label="Attach File"
                  disabled
                >
                  <Paperclip aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent side="top" align="start" className="w-56 p-0">
                <div className="flex flex-col">
                  <Button
                    variant="ghost"
                    className="flex items-center justify-start gap-2 px-3 py-2 h-auto"
                  >
                    <ImageIcon className="h-4 w-4 text-blue-500" />
                    <span className="text-sm">Image</span>
                  </Button>
                  <Button
                    variant="ghost"
                    className="flex items-center justify-start gap-2 px-3 py-2 h-auto"
                  >
                    <FileText className="h-4 w-4 text-green-500" />
                    <span className="text-sm">Document</span>
                  </Button>
                  <Button
                    variant="ghost"
                    className="flex items-center justify-start gap-2 px-3 py-2 h-auto"
                  >
                    <Mic className="h-4 w-4 text-red-500" />
                    <span className="text-sm">Audio</span>
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          </div>

          <Input
            ref={inputRef}
            name="message"
            aria-label="Message"
            autoComplete="off"
            maxLength={8000}
            placeholder="Type a message…"
            value={message}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            className="flex-1 pl-12 pr-12 py-6 rounded-full bg-muted/50 border-muted focus-visible:ring-1 focus-visible:ring-primary"
          />

          <div className="absolute right-0 flex items-center pr-3">
            <Button
              size="icon"
              aria-label="Send Message"
              onClick={handleSendMessage}
              disabled={!message.trim() || disabled}
              className={`rounded-full h-8 w-8 transition-colors ${
                message.trim() && !disabled
                  ? "bg-primary text-primary-foreground hover:bg-primary/90"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              <Send aria-hidden="true" className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
