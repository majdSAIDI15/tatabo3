import type { Metadata, Viewport } from "next";
import { Amiri_Quran, IBM_Plex_Mono, IBM_Plex_Sans_Arabic, Reem_Kufi } from "next/font/google";
import { RegisterServiceWorker } from "@/ui/pwa";
import "./globals.css";

const plex = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});
const kufi = Reem_Kufi({
  subsets: ["arabic", "latin"],
  weight: "variable",
  variable: "--font-kufi",
  display: "swap",
});
const amiri = Amiri_Quran({ subsets: ["arabic"], weight: "400", variable: "--font-amiri", display: "swap" });
const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "مجلس", template: "%s · مجلس" },
  description: "متابعة الحضور والحفظ والتحضير في مجالس تدارس القرآن الكريم",
  applicationName: "مجلس",
  appleWebApp: { capable: true, title: "مجلس", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4efe4" },
    { media: "(prefers-color-scheme: dark)", color: "#111614" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${plex.variable} ${kufi.variable} ${amiri.variable} ${mono.variable}`}
    >
      <body className="min-h-dvh antialiased">
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
