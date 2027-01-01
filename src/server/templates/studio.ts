import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { parsePackage, type Package } from "@/features/designs/package";
export type Listing = {
  id: string;
  listed: boolean; archived:boolean; custom_durations:boolean; gallery_rank:number|null; gallery_badge:string|null;
  created_at: string;
  package: Package;
  author_name: string;
  rights_confirmed: boolean;
  price_overrides: Record<string,number>;
};
export async function designs(
  history = false,
  id?: string,
): Promise<Listing[]> {
  let query = createServiceClient()
    .from("studio_designs")
    .select("id,listed,created_at,package,author_name,rights_confirmed,price_overrides,archived,custom_durations,gallery_rank,gallery_badge");
  if(!history)query=query.order("gallery_rank",{ascending:true,nullsFirst:false});
  query=query
    .order("created_at", { ascending: false });
  if (!history) query = query.eq("listed", true);
  if (id) query = query.eq("id", id);
  const { data, error } = await query;
  if (error) throw Error("Template library unavailable");
  return (data ?? []).map((row) => ({
    ...row,
    package: parsePackage(row.package),
  }));
}
