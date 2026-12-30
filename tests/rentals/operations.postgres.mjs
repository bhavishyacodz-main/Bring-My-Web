import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { setup, provision, rpc, owner, other } from "./database.mjs";
// Exercise sites created before legacy templates left the gallery.
const db = await setup(undefined, { beforeRetirement: true });
try {
  const read = (name) =>
    JSON.parse(
      readFileSync(
        new URL(
          "../../src/features/templates/packages/rent-anything-auto/v1/" + name + ".json",
          import.meta.url,
        ),
        "utf8",
      ),
    );
  const template = (
    await db.query(
      "select publication_status, default_document, validation_schema from public.site_template_registry join public.site_template_schema_registry using(template_id,template_version,content_schema_version) where template_id='tpl_rentanything_auto_v1'",
    )
  ).rows[0];
  assert.equal(template.publication_status, "unpublished");
  // The initial-launch migration intentionally pauses RentAnything. Verify that
  // state above, then temporarily publish it only inside this disposable PGlite
  // database so the independent rental workflow regression suite can exercise
  // its existing RPC behavior. No hosted registry is changed.
  await db.query(
    "update public.site_template_registry set publication_status='published' where template_id='tpl_rentanything_auto_v1'",
  );
  // Restore its commercial plans only in this disposable database so the
  // rental RPC workflow can exercise resource limits while launch remains paused.
  await db.query(
    "update public.commercial_plan_catalog set is_active=true where template_id='tpl_rentanything_auto_v1'",
  );
  assert.deepEqual(template.default_document, read("default-document"));
  const source = read("source-schema");
  // The database intentionally stores only validation fields, not editor or renderer metadata.
  assert.deepEqual(template.validation_schema, {
    packageId: source.packageId, packageVersion: source.packageVersion,
    documentSchemaVersion: source.documentSchemaVersion, registration: source.registration,
    sections: source.sections.map(({type, required, singleton, propsSchema}) => ({type, required, singleton, propsSchema})),
  });
  const id = await provision(db);
  const call = (...args) => rpc(db, id, ...args);
  const token = () => randomBytes(32).toString("hex");
  const one = token(),
    two = token(),
    three = token(),
    four = token();
  const time = (h) => new Date(Date.now() + h * 3600000).toISOString();
  await assert.rejects(call("desk", {}, null, other), /unavailable/);
  await assert.rejects(call("desk", {}, null, null), /unavailable/);
  await assert.rejects(call("desk", {}, one), /Invalid trip/);
  await db.exec("set role authenticated");
  await assert.rejects(db.query("select * from rental.trips"), /permission denied/);
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
  await db.exec("set role authenticated");
  const configured = await db.query(
    "select * from public.rental_configure_access($1,true,false,$2)",
    [id, "fleet@upi"],
  );
  assert.deepEqual(configured.rows[0], {
    self_drive: true,
    chauffeur: false,
    payee: "fleet@upi",
    accepting: true,
  });
  await assert.rejects(
    db.query("select * from public.rental_configure_access($1,true,false,$2)", [id, "invalid-upi"]),
    { code: "22023" },
  );
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [other]);
  await assert.rejects(
    db.query("select * from public.rental_configure_access($1,true,false,$2)", [id, "fleet@upi"]),
    { code: "P0002" },
  );
  await db.exec("reset role");
  await db.query("update rental.access set self_drive=true,chauffeur=true,payee=null where site=$1", [id]);

  const car = {
    kind: "Car",
    label: "Creta",
    unit: "A",
    daily: 2499,
    deposit: 5000,
    km: 250,
    perKm: 8,
    self: true,
    driver: true,
  };
  await call("save", car);
  await call("save", { ...car, unit: "B" });
  await call("save", { kind: "Driver", label: "Pilot", unit: "01" });
  const [a, b, driver] = (await call("desk")).resources;
  const search = { pickup: time(12), dropoff: time(83.999), service: "Self-drive" };
  const info = { ...search, name: "Sample", phone: "9000000001", consent: "yes", car: a.id, fare: 0 };
  await call("intake", { enabled: false });
  await assert.rejects(call("search", search, one), /paused/);
  await call("intake", { enabled: true });
  await db.exec("update rental.access set valid_until=now()-interval '1 hour'");
  await assert.rejects(call("request", info, one), /paused/);
  await db.exec("update rental.access set valid_until=now()+interval '1 day'");
  await call("block", { ...search, resource: a.id, reason: "Service" });
  assert.equal((await call("search", search, one)).length, 1);
  await assert.rejects(call("request", info, one), /search again/);
  await call("unblock", { id: (await call("desk")).calendar[0].id });
  const results = await call("search", search, one);
  assert.equal(results.length, 2);
  assert.equal(results[0].fare, 749700);
  assert.equal(results[0].unit, undefined);
  await assert.rejects(call("request", { ...info, consent: "no" }, one), /contact details/);
  await call("request", info, one);
  await call("request", info, one);
  assert.equal((await call("desk")).trips.length, 1);
  const status = (t) => call("status", {}, t);
  const trip = await status(one);
  assert.equal(trip.fare, 749700);
  assert.equal(trip.deposit, 500000);
  for (const field of ["secret", "phone", "name", "driver", "car"]) assert.equal(trip[field], undefined);
  await assert.rejects(status(two), /unavailable/);
  await assert.rejects(call("offer", { id: trip.id }, one), /Invalid trip/);
  const quote = { id: trip.id, terms: "Meet at station" };
  await call("offer", quote);
  await call("accept", {}, one);
  assert.equal((await status(one)).payee, null);
  const receipt = { id: trip.id, reference: "TEST123456", amount: 12497, checked: "yes" };
  await call("report", receipt, one);
  assert.equal((await status(one)).paid, 0);
  await assert.rejects(call("verify", { ...receipt, amount: 12496 }), /match/);
  await call("verify", receipt);
  await assert.rejects(call("verify", receipt), /unavailable/);
  await assert.rejects(call("pickup", { id: trip.id }), /unavailable/);
  const start = async (id, hours) => {
    await db.query("update rental.trips set pickup=now()-interval '1 minute' where id=$1", [id]);
    await db.query(
      "update rental.calendar set span=tstzrange(now()-interval '1 minute',upper(span)) where trip=$1",
      [id],
    );
    await call("pickup", { id, reading: 28450, checked: "yes", condition: "Full tank" });
    await db.query("update rental.trips set started=now()-$2::interval where id=$1", [id, hours]);
  };
  await start(trip.id, "70 hours");
  await call("return", { id: trip.id, reading: 29300, condition: "Fuel adjustment", charges: 400 });
  assert.equal((await status(one)).refund, 380000);
  await call("dispute", { reason: "Check reading" }, one);
  await assert.rejects(call("settle", { ...receipt, amount: 3800 }), /unavailable/);
  await call("resolve", { id: trip.id, reason: "Reading checked" });
  await assert.rejects(call("settle", { ...receipt, amount: 3800 }), { code: "23505" });
  await call("settle", { ...receipt, amount: 3800, reference: "REFUND001" });
  assert.equal((await status(one)).stage, "Closed");
  console.log(
    "PASS dormant package, publication, access, consent, tenant isolation, privacy, maintenance, request replay, receipt review, dispute and ₹3,800 refund",
  );
  const chauffeur = { ...info, service: "Local", destination: "Station" };
  await call("request", chauffeur, two);
  await call("request", { ...chauffeur, car: b.id }, three);
  const t = await status(two),
    alt = await status(three);
  const offer = {
    ...quote,
    id: t.id,
    driver: driver.id,
    km: 80,
    hours: 8,
    perKm: 15,
    perHour: 200,
    fare: 2400,
  };
  await call("offer", offer);
  await assert.rejects(call("offer", { ...offer, id: alt.id }), { code: "23P01" });
  assert.equal(
    (await call("desk")).calendar.some((x) => x.resource === b.id),
    false,
  );
  await call("accept", {}, two);
  await call("verify", { ...receipt, id: t.id, reference: "DRIVER001", amount: 2400 });
  // Advance the first trip beyond its post-return turnaround before simulating the next pickup.
  await db.query("update rental.trips set finished=now()-interval '2 hours' where id=$1", [trip.id]);
  await db.query("delete from rental.calendar where trip=$1", [trip.id]);
  await start(t.id, "8 hours 50 minutes");
  await call("return", { id: t.id, reading: 28542, charges: 0, condition: "Checked" });
  const returned = await status(two);
  assert.equal(returned.extra + returned.fare, 278000);
  await call("settle", { ...receipt, id: t.id, reference: "EXTRA001", amount: 380 });
  await call("offer", { ...offer, id: alt.id });
  await call("accept", {}, three);
  await call("report", { reference: "LATE001" }, three);
  await db.query("update rental.trips set deadline=now()-interval '1 minute' where id=$1", [alt.id]);
  assert.equal((await status(three)).stage, "Expired");
  await call("verify", { ...receipt, id: alt.id, reference: "LATE001", amount: 2400 });
  assert.equal((await status(three)).refund, 240000);
  await call("request", info, four);
  await call("cancel", {}, four);
  assert.equal((await status(four)).stage, "Cancelled");
  console.log("PASS driver conflict rollback, ₹2,780 fare, late receipt refund, expiry and cancellation");
} catch (e) {
  console.error(e.message, e.where, e.detail);
  process.exitCode = 1;
} finally {
  await db.close();
}
