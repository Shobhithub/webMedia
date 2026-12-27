import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = {
  title: "webMedia — Private Messaging & Calls",
  description:
    "Private real-time messaging, media sharing, and secure voice/video calls.",
  applicationName: "webMedia",
};

export const viewport: Viewport = {
  themeColor: "#0b1220",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased">
        <TooltipProvider delayDuration={200}>
          {children}
          {isSupabaseConfigured() ? (
            <Toaster position="top-center" richColors closeButton />
          ) : null}
        </TooltipProvider>
      </body>
    </html>
  );
}
