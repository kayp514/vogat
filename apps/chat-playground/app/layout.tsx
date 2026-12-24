import type { ReactNode } from "react";

export const metadata = { title: "Chat playground" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui", margin: 16 }}>{children}</body>
    </html>
  );
}
