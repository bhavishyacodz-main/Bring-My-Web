// Isolated single-session contract. The real two-session race is described in README.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const db = await PGlite.create({ dataDir: "memory://", extensions: { btree_gist } });
try {
  await db.exec(readFileSync(new URL("availability.fixture.sql", import.meta.url), "utf8"));
  const reserve = (site, resource, start = "09:00", end = "11:00") =>
    db.query("insert into demo_allocation values ($1,$2,tstzrange($3,$4,'[)'))", [
      site,
      resource,
      "2026-12-24 " + start + "+05:30",
      "2026-12-24 " + end + "+05:30",
    ]);
  await reserve("A", "Creta B");
  await assert.rejects(reserve("A", "Creta B", "10:59", "12:00"), { code: "23P01" });
  await reserve("A", "Creta B", "11:00", "12:00");
  await reserve("B", "Creta B");
  await reserve("A", "Driver 01");
  await db.exec("begin");
  await reserve("A", "Swift");
  await assert.rejects(reserve("A", "Driver 01"), { code: "23P01" });
  await db.exec("rollback");
  await reserve("A", "Swift");
  await db.exec("update demo_allocation set active=false where resource_id='Swift'");
  await reserve("A", "Swift");
  console.log(
    "PASS resource boundaries, car and driver overlaps, transaction rollback, release and site scoping",
  );
} finally {
  await db.close();
}
