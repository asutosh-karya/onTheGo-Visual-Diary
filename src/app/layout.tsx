import type { Metadata, Viewport } from "next";
import { Caveat, IBM_Plex_Mono, Inter, Newsreader } from "next/font/google";
import { PreferencesProvider } from "@/components/PreferencesProvider";
import "./globals.css";

// CSS variable names must match `fontFamily` entries in tailwind.config.ts.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
});

const caveat = Caveat({
  subsets: ["latin"],
  variable: "--font-hand",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Keepsake — On-The-Go Visual Diary",
  description:
    "Capture fleeting moments in under 15 seconds with Polaroid memories, thoughts, locations, and 30-second song clips.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#FBF5EE",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${newsreader.variable} ${caveat.variable} ${ibmPlexMono.variable}`}
    >
      <body className="min-h-dvh font-sans antialiased selection:bg-amber-200/70">
        <PreferencesProvider>{children}</PreferencesProvider>
      </body>
    </html>
  );
}
