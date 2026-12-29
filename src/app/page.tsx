import type { Metadata } from "next";
import { LandingPage } from "@/features/marketing/landing-page";

export const metadata: Metadata = {
  title: "Create your website for free with BringMyWeb.",
  description: "Create a coaching website with ClassLink. Share your classes, fees and batch times and manage admission enquiries in one private dashboard.",
};

export default function HomePage() {
  return <LandingPage />;
}
