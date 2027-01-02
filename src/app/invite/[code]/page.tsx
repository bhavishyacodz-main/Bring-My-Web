import { campaignFor, referralDestination } from "@/features/affiliate/campaigns";
import Link from "next/link";
import { ArrowRight, Globe, Inbox, PenTool } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PartnerForm } from "@/features/affiliate/controls";
import "@/features/affiliate/affiliate.css";

export const metadata = { title:"Your BringMyWeb invitation",robots:{index:false,follow:false} };

export default async function Invitation({params,searchParams}:{params:Promise<{code:string}>;searchParams:Promise<{design?:string}>}) {
  const {code}=await params;
  if (!/^[a-f0-9]{16}$/.test(code)) return <main className="af af-invite">
    <h1>Check your invitation link</h1><p>Ask the sender for a fresh link or get started directly.</p>
    <Link className="af-btn" href="/templates">Explore templates</Link>
  </main>;
  const campaign = campaignFor((await searchParams).design);
  const invitation = "/invite/" + code + (campaign ? "?design=" + campaign.slug : "");
  const {data:{user}}=await (await createClient()).auth.getUser();
  return <main className="af af-invite">
    <Link className="af-brand" href="/">BringMyWeb</Link>
    <section className="af-hero">
      <h1>{campaign ? campaign.name : "Create a website you can share."}</h1>
      <p>Start editing for free. Choose a publishing plan when you’re ready.</p>
      {campaign ? <p>{campaign.message}</p> : <div className="af-benefits">
        <span><PenTool/> Personalise a ready-made template</span>
        <span><Globe/> Share one website link</span>
        <span><Inbox/> Manage enquiries from your dashboard</span>
      </div>}
    </section>
    <section className="af-card">
      <h2>{user ? "Use this invitation?" : "You’ve been invited"}</h2>
      <p>If you accept, the partner can see an anonymous referral and may earn 50% of your first purchase within 30 days. Your price stays the same.</p>
      {user ? <PartnerForm action="accept" label={campaign ? "Accept & preview design" : "Accept & explore templates"}>
        {campaign && <input type="hidden" name="design" value={campaign.slug}/>}
        <input type="hidden" name="value" value={code}/>
      </PartnerForm> : <Link className="af-btn" href={"/login?next="+encodeURIComponent(invitation)}>Sign in to accept <ArrowRight/></Link>}
      <Link className="af-direct" href={referralDestination(campaign?.slug)}>Continue without this invitation</Link>
    </section>
  </main>;
}
