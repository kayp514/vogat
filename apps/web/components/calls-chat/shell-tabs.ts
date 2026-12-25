export type ShellTab = "chat" | "calls" | "notifications";

/** The `/?tab=` value, or Calls when it is missing or unknown. */
export function tabFromParam(param: string | null): ShellTab {
  if (param === "notifications") return "notifications";
  if (param === "chat") return "chat";
  return "calls";
}
