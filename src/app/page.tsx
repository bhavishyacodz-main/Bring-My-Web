import type { Metadata } from "next";
import { LandingPage } from "@/features/marketing/landing-page";

export const metadata: Metadata = {
  title: "Create your website for free with BringMyWeb.",
  description: "Create a birthday surprise, invitation, registration page, résumé, catalogue, biodata or coaching website. Share it with a single link.",
};

export default function HomePage() {
  return <LandingPage />;
}
