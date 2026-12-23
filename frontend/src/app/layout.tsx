import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ResumeForge AI — Zero-Hallucination ATS Resume Builder",
  description:
    "Analyze and tailor resumes against job descriptions, match GitHub projects, add verified skills, or create a new resume from your details.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
