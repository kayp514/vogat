import type { Metadata } from "next";
import localFont from "next/font/local";
import { TernSecureProvider } from "@tern-secure/nextjs";
import { AUTH_API_URL } from "@/lib/hosts";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "VogatPBX - Advanced Multi-Domain PBX System",
  description:
    "VogatPBX is a powerful and flexible multi-domain PBX system for modern businesses.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <TernSecureProvider
          appName="VogatPBX"
          ternUIUrl="https://cdn.jsdelivr.net/npm/@tern-secure/auth@1.1.0-canary.v20261229060309/dist/ternsecure.browser.js"
          persistence="browserCookie"
          apiUrl={AUTH_API_URL}
          requiresVerification={false}
        >
          <ThemeProvider
            attribute="class"
            defaultTheme="light"
            enableSystem
            disableTransitionOnChange
          >
            {children}
          </ThemeProvider>
        </TernSecureProvider>
      </body>
    </html>
  );
}
