import { createClient } from "@/lib/supabase/server";
import { designFor } from "@/features/templates/instant/model";
function cell(value: unknown) {
  const s = String(value ?? "");
  return (
    '"' +
    (/^[\s\u0000-\u001f]*[=+@-]/.test(s) ? "'" : "") +
    s.replaceAll('"', '""') +
    '"'
  );
}
export async function GET(request: Request) {
  const site = new URL(request.url).searchParams.get("site");
  if (
    !site ||
    !/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(
      site,
    )
  )
    return new Response(null, { status: 400 });
  const db = await createClient();
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error || !user) return new Response(null, { status: 401 });
  const { data } = await db
    .from("sites")
    .select("template_id")
    .eq("user_id", user.id)
    .eq("id", site)
    .maybeSingle();
  if (!data || (!designFor(data.template_id)?.inbox && data.template_id !== "tpl_product_catalogue_v1"))
    return new Response(null, { status: 404 });
  const records = [
    ["Name", "Phone", "Email", "Response", "Submitted (UTC)", "Archived"],
  ];
  for (let start = 0; ; start += 500) {
    const result = await db
      .from("site_enquiries")
      .select("name,phone,email,message,created_at,archived_at")
      .eq("owner_id", user.id)
      .eq("site_id", site)
      .order("created_at")
      .order("id")
      .range(start, start + 499);
    if (result.error || !result.data)
      return new Response(null, { status: 503 });
    for (const r of result.data)
      records.push([
        r.name,
        r.phone,
        r.email,
        r.message,
        r.created_at,
        r.archived_at ? "Yes" : "No",
      ]);
    if (result.data.length < 500) break;
  }
  return new Response(
    "\uFEFF" + records.map((row) => row.map(cell).join(",")).join("\r\n"),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Content-Disposition":
          'attachment; filename="responses-' + site + '.csv"',
      },
    },
  );
}
