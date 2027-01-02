import PageScrollReset from "@/components/page-scroll-reset";
export const dynamic='force-dynamic';
import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "./globals.css";
import "./interface.css";
import "./premium.css";
import "./tasks.css";
import "./daily.css";
import "./analytics.css";
import {AutoTranslator} from "@/components/i18n";
import SiteFooter from '@/components/site-footer';
import PWARegister from "@/components/pwa-register";
export const metadata: Metadata = {
  title: "ESO Environment & Safety",
  description: "Environment & Safety Opportunity",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
    ],
    apple: { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  },
};
export const viewport:Viewport={themeColor:"#071426",width:"device-width",initialScale:1,viewportFit:"cover"};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body><PageScrollReset/><AutoTranslator/><PWARegister/>{children}<SiteFooter/></body></html>}

