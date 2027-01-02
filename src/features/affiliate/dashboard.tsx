import "server-only";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, HandCoins, Link2, UsersRound } from "lucide-react";
import { getAppOrigin } from "@/server/auth/app-url";
import { createServiceClient } from "@/lib/supabase/service";
import { ThemeControl } from "@/features/theme/theme-control";
import { PartnerForm, ShareLink } from "./controls";
import { Earnings } from "./earnings";
import "./affiliate.css";

const labels = {
  invited:"Awaiting purchase", expired:"Expired", holding:"On hold", ready:"Ready to request",
  requested:"Requested", processing:"Processing", paid:"Paid", returned:"Update required",
  reversed:"Refunded", review:"Under review",
};
type Entry = {
  id:string; status:keyof typeof labels; amount:number|null; accepted:string; ready:string|null;
  note:string|null; reference:string|null; state:string|null; requested:string|null;
  upi:string|null; code:string|null; mine:boolean|null; order:string|null;
};
type Dashboard = {code:string|null; count:number; sales:number; ready:number; pending:number; paid:number; rows:Entry[]};

const money=(paise:number)=>new Intl.NumberFormat("en-IN",{
  style:"currency",currency:"INR",minimumFractionDigits:paise%100?2:0,
}).format(paise/100);
const date=(value:string)=>new Date(value).toLocaleString("en-IN",{
  day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit",timeZone:"Asia/Kolkata",
})+" IST";

function Terms() {
  return <ul className="af-terms">
    <li>Invite someone before their first checkout. They sign in and accept one invitation. Self-referrals, spam and misleading promotions are excluded.</li>
    <li>Earn 50% of the amount actually paid on their first verified Live purchase within 30 days of acceptance. Only one commission per referred customer account, even if they buy other templates later. Trials, renewals and Test payments earn nothing.</li>
    <li>After seven days, request each eligible payout by UPI. The owner checks the recipient and transfers manually. Refunds cancel earnings and disputes pause payouts.</li>
    <li>Disclose your commission when sharing. We keep your UPI ID and payment records for payout review. Never share a PIN or OTP.</li>
  </ul>;
}

export function Start({guest=false}:{guest?:boolean}) {
  return <>
    <section className="af-hero">
      <h1>Share a design.<br/>Earn 50% on the first sale.</h1>
      <p>A ₹29 first purchase earns you ₹14.50. A ₹299 first purchase earns you ₹149.50. Your audience pays the same price.</p>
      <p>They must sign in and accept your invite before checkout. Only their first verified Live purchase within 30 days counts.</p>
      <a className="af-btn af-jump" href="#partner-start">Get my referral link</a>
      <p><Link className="af-browse" href="/templates">Explore the designs you can promote →</Link></p>
    </section>
    <div className="af-steps">
      <div><Link2/><h2>Share a link</h2><p>Choose a design and share your personal invitation. Tell your audience you may earn a commission.</p></div>
      <div><UsersRound/><h2>Track referrals</h2><p>See accepted invitations and sales without exposing customer details.</p></div>
      <div><HandCoins/><h2>Get paid by UPI</h2><p>Request a UPI payout after seven days. Each transfer is reviewed manually.</p></div>
    </div>
    <Earnings/>
    <section className="af-card" id="partner-start">
      <h2>Join for free</h2>
      <p>One commission per new customer. Trials, repeat purchases, renewals and Test payments do not earn commission.</p>
      <details><summary>Read the partner terms</summary><Terms/></details>
      {guest ? <Link className="af-btn" href="/login?next=%2Fdashboard%2Faffiliate">Sign in to join for free</Link> : <PartnerForm action="join" label="Create my free referral link">
        <label className="af-check"><input type="checkbox" name="agree" value="yes" required/> I agree to the partner terms.</label>
      </PartnerForm>}
      <Link href="/support">Questions about referrals or payouts?</Link>
    </section>
  </>;
}

function Review({row}:{row:Entry}) {
  const processing=row.status==="processing" && row.mine;
  return <>
    <p>Partner {row.code} · Order {row.order}</p>
    {row.status==="review" && <p>Check refund and capture records before any transfer. Last payout state: {row.state}.</p>}
    {row.status==="requested" && <PartnerForm action="reserve" id={row.id} label="Start review"/>}
    {row.status==="processing" && !row.mine && <p>Another reviewer has this transfer.</p>}
    {processing && <div className="af-review">
      <strong>Send {money(row.amount!)} to {row.upi}</strong>
      <p>Check the recipient name and previous transfers in your UPI app. This page records a transfer you make manually. If the result is uncertain, check your bank before retrying.</p>
      <PartnerForm action="paid" id={row.id} label="Record completed transfer">
        <label>UPI reference<input name="value" required inputMode="numeric" pattern="[0-9]{12}" maxLength={12} placeholder="12 digits"/></label>
        <label className="af-check"><input name="confirmed" type="checkbox" required value="yes"/> I verified the transfer succeeded.</label>
      </PartnerForm>
    </div>}
    {(row.status==="requested" || processing) && <details>
      <summary>Return unpaid request</summary>
      <PartnerForm action="return" id={row.id} label="Return for correction">
        <label>Reason shown to partner<input name="value" required minLength={5} maxLength={180}/></label>
      </PartnerForm>
    </details>}
  </>;
}

function Activity({row,owner}:{row:Entry;owner:boolean}) {
  return <article className="af-entry">
    <div className="af-between">
      <strong>{owner?"Payout":"Referral"} #{row.id.slice(0,8)}</strong>
      {row.amount!==null && <strong>{money(row.amount)}</strong>}
    </div>
    <div className="af-between"><small>{date(row.requested||row.accepted)}</small>
      <span className="af-pill" data-status={row.status}>{labels[row.status]}</span>
    </div>
    {row.reference && <p>UPI reference · {row.reference}</p>}
    {row.note && <p>Reviewer note · {row.note}</p>}
    {owner ? <Review row={row}/> : <>
      {row.status==="holding" && row.ready && <p>Available from {date(row.ready)} if eligible.</p>}
      {row.status==="invited" && <p>Purchase deadline · {date(new Date(Date.parse(row.accepted)+30*86400000).toISOString())}</p>}
      {(row.status==="ready" || row.status==="returned") && <details>
        <summary>Request {money(row.amount!)} by UPI</summary>
        <PartnerForm action="request" id={row.id} label="Submit payout request">
          <label>Your UPI ID<input name="value" placeholder="name@bank" maxLength={165} autoCapitalize="none" required/></label>
          <small>Double-check this ID. You only need your UPI ID to receive money.</small>
        </PartnerForm>
      </details>}
    </>}
  </article>;
}

export async function AffiliateDashboard({actor,page,owner}:{actor:string;page?:string;owner:boolean}) {
  const index=typeof page==="string" && /^[1-9]\d{0,4}$/.test(page)?Number(page)-1:0;
  const path=owner?"/dashboard/owner/affiliates":"/dashboard/affiliate";
  let data:Dashboard|null=null;
  try {
    const result=await createServiceClient().rpc("affiliate_read",{p_actor:actor,p_owner:owner,p_page:index});
    if (!result.error) data=result.data;
  } catch { /* Failed reads must never look like a zero balance. */ }
  return <main className="af">
    {owner && <header className="af-between">
      <Link className="af-back" href="/dashboard/owner"><ArrowLeft/>Owner Console</Link>
      <ThemeControl/>
    </header>}
    {!data ? <div className="af-card" role="alert">Couldn’t load affiliate records. <a href={path}>Try again</a></div>
    : !owner && !data.code ? <Start/> : <>
      <div className="af-between"><h1>{owner?"Affiliate management":"Refer & earn"}</h1>
        <a className="af-back" href={path+"?page="+(index+1)}>Refresh</a>
      </div>
      {owner ? <>
        <div className="af-stats">
          <div><span>Requests to date</span><strong>{data.count}</strong></div>
          <div><span>In progress</span><strong>{money(data.pending)}</strong></div>
          <div><span>Paid out</span><strong>{money(data.paid)}</strong></div>
          <div><span>Partner signup</span><Link className="af-direct" href="/affiliate">Open page ↗</Link></div>
        </div>
        <section className="af-card">
          <h2>How to pay a partner</h2>
          <p>Transfers are manual. This dashboard records the result.</p>
          <ol className="af-payout-guide">
            <li><strong>Start review</strong> to claim the request and reveal the partner’s UPI ID.</li>
            <li><strong>Pay once in your UPI app.</strong> Check the payee and amount first. If the transfer is pending, wait for the bank to confirm it.</li>
            <li><strong>Record completed transfer</strong> with the 12-digit UPI reference after success. Only the reviewer can finish this step.</li>
          </ol>
        </section>
      </>
      : <div className="af-stats">
        {([["Available",money(data.ready)],["Pending",money(data.pending)],["Paid out",money(data.paid)],["Sales / referrals",data.sales+" / "+data.count]] as const)
          .map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}
      </div>}
      {!owner && <ShareLink url={getAppOrigin()+"/invite/"+data.code}/>}
      <section className="af-card">
        <h2>{owner?"Requests and history":"Referral activity"} · {data.count}</h2>
        {!data.count && <p>{owner?"No payout requests yet. After a seven-day hold, partners can request 50% of an eligible first Live purchase. Trials and Test payments do not earn commission.":"Accepted invitations will appear here. Start by sending your link to a business you know."}</p>}
        {data.rows.map(row=><Activity key={row.id+row.status} row={row} owner={owner}/>)}
        <div className="af-between">
          {index>0 && <Link href={path+"?page="+index}>Previous</Link>}
          {(index+1)*20<data.count && <Link href={path+"?page="+(index+2)}>Next <ArrowUpRight/></Link>}
        </div>
      </section>
      {!owner && <details className="af-card"><summary>How earnings and payouts work</summary><Terms/></details>}
    </>}
  </main>;
}
