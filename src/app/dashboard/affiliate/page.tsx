import Link from "next/link";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { requireUser } from "@/server/auth/require-user";
import { AffiliateDashboard } from "@/features/affiliate/dashboard";

export const metadata = { title:"Refer & earn", robots:{index:false,follow:false} };

export default async function AffiliatePage({searchParams}:{searchParams:Promise<{page?:string}>}) {
  const user = await requireUser("/dashboard/affiliate");
  return (
    <div className="workspace-shell workspace-shell-light">
      <WorkspaceNavigation active="affiliate" accountLabel={user.email ?? "Your account"} />
      <div className="workspace-main">
        <header className="workspace-topbar workspace-topbar-light">
          <span>Affiliate</span>
          {isOwnerUserId(user.id) && <Link className="sites-secondary-button" href="/dashboard/owner/affiliates" prefetch={false}>Affiliate management</Link>}
        </header>
        <AffiliateDashboard actor={user.id} page={(await searchParams).page} owner={false}/>
      </div>
    </div>
  );
}
