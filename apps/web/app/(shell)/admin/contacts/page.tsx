import type { Metadata } from "next";
import { SharedDirectory } from "@/components/contacts/shared-directory";

export const metadata: Metadata = { title: "Shared Directory" };

export default function SharedDirectoryPage() {
  return <SharedDirectory />;
}
