import type { Presence, UserStatus } from "@tern-secure/realtime/nextjs";
import { cn } from "@/lib/utils";

// Palette classes kept from the original screens; VGT-113 turns them into theme tokens.
const colors: Record<UserStatus, string> = {
  online: "bg-green-500",
  busy: "bg-red-500",
  dnd: "bg-red-500",
  away: "bg-yellow-500",
  offline: "bg-gray-400",
  unknown: "bg-slate-300",
};

/** The colored status dot. Decorative: show or announce `presenceLabel` as well. */
export function PresenceDot({ presence, className }: { presence?: Presence; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("rounded-full", colors[presence?.status ?? "offline"] ?? colors.unknown, className)}
    />
  );
}
