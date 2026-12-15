import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "ECC Fixed-Base Comb Workbench",
    template: "%s - ECC Workbench",
  },
  description: "An ECC scalar multiplication validation workbench with setup-aware fixed-base benchmarks.",
  twitter: {
    card: "summary_large_image",
    title: "ECC Fixed-Base Comb Workbench",
    description: "An ECC scalar multiplication validation workbench with setup-aware fixed-base benchmarks.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
