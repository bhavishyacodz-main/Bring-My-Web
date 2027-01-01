import Link from "next/link";
import { requireOwnerUser } from "@/server/auth/require-owner";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";
import { createClient } from "@/lib/supabase/server";
import { OwnerMfaGate } from "@/features/billing/owner-mfa-gate";
import { designs } from "@/server/templates/studio";
import { listPublicCommercialPlans } from "@/server/billing/list-commercial-plans";
import { ThemeControl } from "@/features/theme/theme-control";
import { Library } from "@/features/designs/library";
import "@/features/billing/commerce.css";
export const dynamic = "force-dynamic";
export default async function TemplateLibrary() {
  await requireOwnerUser();
  if (!(await hasOwnerStepUp(await createClient()))) return <OwnerMfaGate />;
  const [rows, plans] = await Promise.all([
    designs(true).catch(() => null),
    listPublicCommercialPlans().catch(() => []),
  ]);
  return (
    <main className="owner-console">
      <header className="bm-studio-header">
        <Link href="/dashboard/owner">← Owner console</Link>
        <ThemeControl />
        <h1>Template studio</h1>
      </header>
      {rows ? (
        <Library rows={rows} plans={plans} />
      ) : (
        <p role="alert">
          Unable to load your library. Check the staging migration and server
          connection.
        </p>
      )}
    </main>
  );
}
