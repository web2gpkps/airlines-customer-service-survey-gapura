import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { InstallApp } from "@/components/InstallApp";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
});

export const metadata: Metadata = {
  title: "Airline Customer CSS Survey",
  description: "Dashboard index kepuasan pelanggan maskapai, PT Gapura Angkasa",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${jakarta.variable} ${plexMono.variable}`}>
      <head>
        {/* Simpan dialog pasang bawaan Chrome/Edge (pintasan laptop); bisa tiba sebelum React siap. Dipakai InstallApp. */}
        <script dangerouslySetInnerHTML={{ __html: "addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__installPrompt=e;dispatchEvent(new Event('css:installable'))});addEventListener('appinstalled',function(){window.__installPrompt=null})" }} />
      </head>
      <body className="min-h-dvh">
        {children}
        <InstallApp />
      </body>
    </html>
  );
}
