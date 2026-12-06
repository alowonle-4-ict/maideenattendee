import type { Metadata, Viewport } from "next";

import { Pwa } from "@/components/pwa/pwa";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Maideen LMS",
    template: "%s · Maideen LMS",
  },
  description: "Courses, lessons, assessments and hands-on coding for MaideenAttendee institutions.",
  applicationName: "Maideen LMS",
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "Maideen LMS", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0f172a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        {children}
        <Pwa />
      </body>
    </html>
  );
}
