import type { Metadata } from "next";
import { LandingPage } from "@/features/marketing/landing-page";

export const metadata: Metadata = {
  title: "Create your website for free. Get customer enquiries.",
  description: "Build and edit your business website with BringMyWeb, then manage customer enquiries in your workspace.",
};

export default function HomePage() {
  return <LandingPage />;
}
