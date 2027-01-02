import Link from "next/link";
import { ThemeControl } from "@/features/theme/theme-control";
import { supportEmail } from "./contact";
import { SupportForm } from "./support-form";
import "./support.css";

export const metadata = { title: "Help & support" };

export default function SupportPage() {
  return <main className="bm-help">
    <header><Link href="/">BringMyWeb</Link><ThemeControl /></header>
    <h1>How can we help?</h1>
    <p>Write to <a href={"mailto:" + supportEmail}>{supportEmail}</a> or prepare a report below. No sign-in required.</p>
    <SupportForm />
    <aside>Need a refund? <Link href="/dashboard/billing">Open Billing &amp; Plans</Link> to request one against your payment. An email alone does not submit a refund request.</aside>
  </main>;
}
