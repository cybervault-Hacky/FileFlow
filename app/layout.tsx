import type { Metadata } from "next";
// Self-hosted fonts (Fontsource) — avoids a build-time Google Fonts fetch and
// keeps typography identical in every environment.
import "@fontsource-variable/inter";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "./globals.css";
import SmoothScroll from "@/components/animations/SmoothScroll";
import PageTransition from "@/components/animations/PageTransition";
import MotionPreference from "@/components/animations/MotionPreference";
import AuthProvider from "@/components/auth/AuthProvider";

export const metadata: Metadata = {
  title: "FileFlow — Every file. One simple workflow.",
  description:
    "Convert, compress and organize your files with tools designed to make work effortless. Image converter, compressor, resizer, PDF merger and splitter.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SmoothScroll>
          <MotionPreference>
            <AuthProvider>
              <PageTransition>{children}</PageTransition>
            </AuthProvider>
          </MotionPreference>
        </SmoothScroll>
      </body>
    </html>
  );
}
