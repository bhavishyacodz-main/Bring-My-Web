import type { Metadata } from "next";
import { LandingPage } from "@/features/marketing/landing-page";

export const metadata: Metadata = {
  title: "Gym website builder and membership manager",
  description: "Build a gym website, collect enquiries, track payments and manage memberships with BringMyWeb. Edit for free and try publishing for 24 hours.",
};

export default function HomePage() {
  return <LandingPage />;
}
