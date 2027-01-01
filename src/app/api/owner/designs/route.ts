import {listingDays} from "@/features/designs/listing-prices";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { readBoundedRequestText } from "@/lib/security/read-bounded-request-text";
import {
  MAX_PACKAGE_REQUEST_BYTES,
  assertPackageSize,
} from "@/features/designs/limits";
import { defaultImageCount } from "@/features/designs/package";
import { validatedStudioPackage } from "@/features/designs/validate-draft";
const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return fail("Invalid origin", 403);
  const client = await createClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user || !isOwnerUserId(user.id) || !(await hasOwnerStepUp(client)))
    return fail("Verify your owner account again.", 403);
  const body = await readBoundedRequestText(req, MAX_PACKAGE_REQUEST_BYTES);
  if (!body.ok) return fail("Maximum request size is 320 KB.", body.status);
  const table = createServiceClient().from("studio_designs");
  try {
    const x = JSON.parse(body.text);
    if(["archive","restore","curate","plans"].includes(x.action)){
      if(typeof x.id!=="string"||!/^[-a-f0-9]{36}$/i.test(x.id))return fail("Invalid listing.");
      const {data,error}=await createServiceClient().rpc("manage_studio_listing",{
        p_actor:user.id,p_id:x.id,p_action:x.action,p_rank:x.rank??null,p_badge:x.badge||null,p_prices:x.action==="plans"?x.prices:null
      });
      if(error||data!==true)return fail("Could not update this version. Check the settings and refresh.",409);
      return Response.json({ok:true});
    }
    if (x.action === "save") {
      assertPackageSize(x.package);
      const p = validatedStudioPackage(x.package);
      assertPackageSize(p);
      if (x.rightsConfirmed !== true) return fail("Confirm that you own or may distribute this design.");
      const author = typeof x.author === "string" ? x.author.trim() : "";
      if (!author || author.length > 80) return fail("Provide a creator name (1–80 characters).");
      if (defaultImageCount(p) && x.imageRightsConfirmed !== true)
        return fail("Confirm permission to reuse the external default images.");
      if (p.menu?.items.some((item) => !item.name.trim() || !item.price))
        return fail("Give each menu item a name and price before saving.");
      const priceOverrides:Record<string,number>={};
      if(x.prices!==undefined){
        if(!x.prices||typeof x.prices!=="object"||Array.isArray(x.prices))return fail("Invalid publishing prices.");
        const {data:available,error:planError}=await createServiceClient().from("commercial_plan_catalog").select("duration_days").eq("template_id","tpl_"+p.base.replaceAll("-","_")+"_v1").eq("is_active",true);
        if(planError)return fail("Could not check available publishing durations.",503);
        for(const [days,price] of Object.entries(x.prices)){
          if(!available?.length||Object.keys(x.prices).length>3||!listingDays.some(d=>String(d)===days)||typeof price!=="number"||!Number.isSafeInteger(price)||price<1||price>10000000)return fail("Choose a valid duration and whole-rupee price.");
          priceOverrides[days]=price;
        }
      }
      const { data, error } = await table
        .insert({
          slug: p.slug,
          package: p,
          created_by: user.id,
          author_name: author,
          rights_confirmed: true,
          price_overrides:priceOverrides,custom_durations:Object.keys(priceOverrides).length>0,
        })
        .select("id")
        .single();
      if (error?.code === "23514")
        return fail(
          "Database rejected the package size or structure. Make sure the latest template SDK migration is applied.",
          409,
        );
      if (error || !data)
        return fail(
          "Could not save the design. Check the package size and connection.",
          503,
        );
      return Response.json({ ok: true, id: data.id });
    } else if (
      (x.action === "list" || x.action === "hide") &&
      typeof x.id === "string"
    ) {
      if (x.action === "list") {
        const { data: existing, error: lookupError } = await table
          .select("package")
          .eq("id", x.id)
          .single();
        if (lookupError || !existing)
          return fail("Design unavailable. Refresh saved versions.", 404);
        validatedStudioPackage(existing.package);
      }
      const { data: changed, error } = await createServiceClient().rpc("owner_set_studio_listing",{
        p_id:x.id,p_listed:x.action==="list",p_actor:user.id,
      });
      if(error || changed!==true) return fail(error?.code==="23505"?"A matching design is already in the gallery. Hide it before publishing a replacement.":error?.code==="22023"?"Save a new version with distribution rights confirmed first.":"Could not update listing.",409);
    } else return fail("Invalid operation");
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Invalid package");
  }
}
