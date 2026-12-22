import type { Metadata } from "next";
import { LandingPage } from "@/features/marketing/landing-page";

export const metadata: Metadata = {
  title: "Create your website for free with BringMyWeb.",
  description: "Build and edit a mobile-ready website with BringMyWeb. Choose BioStudio for WhatsApp enquiries or SkillBridge for an education website with an enquiry inbox.",
};

export default function HomePage() {
  return <LandingPage />;
}
