"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Bell, MessageCircle, Phone, Settings2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ADMIN_HOME } from "@/lib/navigation";
import { tabFromParam, type ShellTab } from "@/components/calls-chat/shell-tabs";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const itemClass =
  "relative flex size-12 items-center justify-center rounded-xl border border-transparent bg-background/80 text-muted-foreground shadow-xs transition-all duration-200 ease-in-out hover:scale-105 hover:bg-accent hover:text-accent-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const activeClass = "border-primary/30 bg-primary/10 text-primary shadow-md";

type RailItem = {
  name: string;
  href: string;
  icon: LucideIcon;
  isActive: boolean;
  disabled?: boolean;
  prefetch?: boolean;
};

function RailLink({ item }: { item: RailItem }) {
  const Icon = item.icon;
  const content = (
    <>
      {item.isActive && (
        <span className="absolute -top-1 -right-1 size-2.5 rounded-full border-2 border-background bg-primary" />
      )}
      <Icon
        aria-hidden="true"
        className={cn("size-6 transition-all", item.isActive && "scale-110")}
      />
      <span className="sr-only">{item.name}</span>
    </>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {item.disabled ? (
          <span
            role="link"
            aria-disabled="true"
            tabIndex={0}
            className={cn(itemClass, "cursor-not-allowed opacity-50 hover:scale-100")}
          >
            {content}
          </span>
        ) : (
          <Link
            href={item.href}
            prefetch={item.prefetch}
            aria-current={item.isActive ? "page" : undefined}
            className={cn(itemClass, item.isActive && activeClass)}
          >
            {content}
          </Link>
        )}
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={6} className="font-medium">
        {item.disabled ? `${item.name} · Soon` : item.name}
      </TooltipContent>
    </Tooltip>
  );
}

const tabs: { id: ShellTab; name: string; icon: LucideIcon; disabled?: boolean }[] = [
  { id: "chat", name: "Chat", icon: MessageCircle },
  { id: "calls", name: "Calls", icon: Phone },
  { id: "notifications", name: "Notifications", icon: Bell },
];

/** Icon rail of the shell (VGT-114). Tabs live in the URL (`/?tab=`). */
export function AppSideBar({ showAdmin }: { showAdmin: boolean }) {
  const pathname = usePathname();
  const activeTab = tabFromParam(useSearchParams().get("tab"));
  const onAppRoot = pathname === "/";
  const onAdmin = pathname === ADMIN_HOME || pathname.startsWith(`${ADMIN_HOME}/`);

  return (
    <TooltipProvider>
      <nav
        aria-label="App"
        className="flex h-full w-full flex-col items-center gap-4 border-r border-border/40 bg-muted py-4"
      >
        {tabs.map((tab) => (
          <RailLink
            key={tab.id}
            item={{
              name: tab.name,
              href: tab.id === "calls" ? "/" : `/?tab=${tab.id}`,
              icon: tab.icon,
              isActive: onAppRoot && activeTab === tab.id,
              disabled: tab.disabled,
            }}
          />
        ))}
        {showAdmin && (
          <>
            <Separator className="w-8" />
            <RailLink
              item={{
                name: "Admin",
                href: ADMIN_HOME,
                icon: Settings2,
                isActive: onAdmin,
                prefetch: false,
              }}
            />
          </>
        )}
      </nav>
    </TooltipProvider>
  );
}
