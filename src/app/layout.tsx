import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { ApiModeProvider } from "@/lib/ai/api-mode";
import { UiLocaleProvider } from "@/lib/i18n/ui-locale";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "GOTCHA AI Studio — 商業飲品與營業公告 AI 行銷工作室",
  description:
    "Commercial beverage & announcement AI creative studio: 4K transparent cutout, trilingual AI direction, 3-variant 4K safe-margin master graphics, 5s HD video, and multi-format Google Drive delivery.",
  appleWebApp: {
    capable: true,
    title: "GOTCHA AI Studio",
    statusBarStyle: "black-translucent",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="zh-Hant"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          <ApiModeProvider>
            <UiLocaleProvider>{children}</UiLocaleProvider>
          </ApiModeProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
