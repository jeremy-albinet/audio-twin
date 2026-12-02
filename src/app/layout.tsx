import type { Metadata, Viewport } from "next";
import { DM_Sans, Unbounded } from "next/font/google";
import { Background } from "@/components/Background";
import { DemoBanner, Footer, Header } from "@/components/Chrome";
import { APP_NAME } from "@/lib/constants";
import "./globals.css";

const unbounded = Unbounded({ variable: "--font-unbounded", subsets: ["latin"], weight: ["500", "600", "700", "800"] });
const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: `${APP_NAME}: find your Wrapped audio twin`,
  description:
    "Wrapped told you your audio twin is out there. Upload your twin card, and when your twin does too, we connect you.",
};

export const viewport: Viewport = {
  themeColor: "#0e0e0e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${unbounded.variable} ${dmSans.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <Background />
        <DemoBanner />
        <Header />
        <main className="relative z-10 flex flex-1 flex-col">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
