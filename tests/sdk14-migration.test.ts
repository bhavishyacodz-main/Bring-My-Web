import { expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
it("enlarges the database check and exposes only subpages from eligible publications", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;
 create table public.studio_designs(package jsonb not null check(jsonb_typeof(package)='object' and octet_length(package::text)<=65536));
 create table public.sites(id uuid primary key,published_version integer);
 create table public.site_publications(site_id uuid,publication_version integer,snapshot jsonb);
 create table public.eligible(site_id uuid,public_slug text,last_modified timestamptz);
 create function public.get_public_site_sitemap() returns table(site_id uuid,public_slug text,last_modified timestamptz) language sql as 'select * from public.eligible';`);
    await db.exec(
      readFileSync(
        new URL(
          "../supabase/migrations/20261231155502_sdk_package_capacity_and_subpage_sitemap.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.query(
      "insert into public.studio_designs(package) values ($1::jsonb)",
      [JSON.stringify({ text: "a".repeat(260000) })],
    );
    await expect(
      db.query(
        "insert into public.studio_designs(package) values ($1::jsonb)",
        [JSON.stringify({ text: "a".repeat(530000) })],
      ),
    ).rejects.toThrow();
    const one = "11111111-1111-4111-8111-111111111111",
      two = "22222222-2222-4222-8222-222222222222";
    for (const id of [one, two]) {
      await db.query("insert into public.sites values ($1,1)", [id]);
      await db.query(
        "insert into public.site_publications values ($1,1,$2::jsonb)",
        [
          id,
          JSON.stringify({
            metadata: {
              studio: {
                pages: [
                  { slug: "about" },
                  { slug: "../private" },
                  { slug: "home" },
                ],
              },
            },
          }),
        ],
      );
    }
    await db.query(
      "insert into public.eligible values ($1,'public-one',now())",
      [one],
    );
    await db.exec("set role anon");
    const result = await db.query(
      "select page_slug,public_slug from public.get_public_site_sitemap_subpages()",
    );
    expect(result.rows).toEqual([
      { page_slug: "about", public_slug: "public-one" },
    ]);
  } finally {
    await db.close();
  }
}, 20000);
