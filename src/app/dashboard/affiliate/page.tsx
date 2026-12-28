import { requireUser } from "@/server/auth/require-user";
import { AffiliateDashboard } from "@/features/affiliate/dashboard";

export const metadata = { title:"Refer & earn", robots:{index:false,follow:false} };

export default async function AffiliatePage({searchParams}:{searchParams:Promise<{page?:string}>}) {
  const user = await requireUser("/dashboard/affiliate");
  return <AffiliateDashboard actor={user.id} page={(await searchParams).page} owner={false}/>;
}
