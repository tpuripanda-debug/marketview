import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Marketview — Trading Operations Console",
  description: "Real-time trading operations console: live blotter, depth-of-book, positions and risk.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="h-full bg-term-bg font-mono text-term-text antialiased">{children}</body>
    </html>
  );
}
