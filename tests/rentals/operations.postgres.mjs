// Only for a freshly initialized disposable PostgreSQL cluster. No remote URLs.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { Client } = createRequire(import.meta.url)("pg");
const connect = async () => {
  const c = new Client({
    host: "127.0.0.1",
    port: 55789,
    database: "postgres",
    user: "postgres",
    password: "",
  });
  await c.connect();
  return c;
};
const db = await connect(),
  A = await connect(),
  B = await connect(),
  C = await connect();
const owner = randomUUID(),
  renter = randomUUID(),
  other = randomUUID();
const time = (h) => new Date(Date.now() + h * 3600000).toISOString();
const doc = (name) =>
  JSON.parse(
    readFileSync(
      "src/features/templates/packages/rent-anything-auto/v1/" + name + ".json",
      "utf8",
    ),
  );
const schema = doc("source-schema");
try {
  assert.equal(
    (await db.query("select current_setting('rental.test_only',true) as test"))
      .rows[0].test,
    "yes",
  );
  await db.query("insert into auth.users values ($1),($2),($3)", [
    owner,
    renter,
    other,
  ]);
  for (const [c, id] of [
    [A, owner],
    [B, renter],
    [C, other],
  ]) {
    await c.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    await c.query("set role authenticated");
  }
  const create = () =>
    A.query(
      "select * from public.create_site_draft('Car rental','rental','tpl_rentanything_auto_v1','1.0.0',1)",
    );
  await assert.rejects(create);
  await db.query(
    "insert into public.site_template_schema_registry(template_id,template_version,content_schema_version,validation_schema) values ($1,'1.0.0',1,$2)",
    [
      schema.packageId,
      { sections: schema.sections, registration: schema.registration },
    ],
  );
  await db.query(
    "insert into public.site_template_registry(template_id,template_version,content_schema_version,publication_status,default_document) values ($1,'1.0.0',1,'published',$2)",
    [schema.packageId, doc("default-document")],
  );
  const site = (await create()).rows[0].id;
  await A.query("select * from public.publish_site_snapshot($1,0,null)", [
    site,
  ]);
  await db.query(
    "insert into rental.settings(site,expires,self_drive,chauffeur,paused) values ($1,$2,true,true,false)",
    [site, time(600)],
  );
  const run = async (c, action = "read", data = {}) =>
    (
      await c.query("select public.rental_desk($1,$2,$3) as desk", [
        site,
        action,
        { token: randomUUID(), checked:action==="verify", ...data },
      ])
    ).rows[0].desk;
  await assert.rejects(C.query("select * from rental.trips"));
  await assert.rejects(
    run(B, "settings", { paused: true, terms: "Do not permit" }),
  );
  for (const label of ["Creta", "Swift", "Driver"])
    await run(A, "resource", {
      kind: label === "Driver" ? "driver" : "car",
      label,
      rate: 249900,
      deposit: 500000,
      start: time(-90),
      end: time(500),
    });
  const [car, driver, swift] = (await run(A)).resources.map((r) => r.id);
  if(process.env.RENTAL_BROWSER==="1"){await (await import("./desk.browser.mjs")).verifyDesk({site,owner:A,renter:B});process.exitCode=0;} else {
  const data = {
    car,
    contact: "Synthetic",
    phone: "0000000000",
    start: time(48),
    end: time(120),
    mode: "self",
    revision: 1,
  };
  data.end = new Date(Date.parse(data.start) + 72 * 3600000).toISOString();
  const request = async (c, opts = {}) => {
    const prev = (await run(c)).trips.map((z) => z.id);
    return (await run(c, "request", { ...data, ...opts })).trips.find(
      (z) => !prev.includes(z.id),
    );
  };
  await assert.rejects(request(B, { fare: 1 }));
  const first = await request(B),
    second = await request(C);
  assert.equal(first.fare, 749700);
  assert.equal((await run(C)).trips.length, 1);
  await assert.rejects(run(C, "cancel", { trip: first.id }));
  await A.query("begin");
  const offer = async (c, trip) =>
    run(c, "offer", { trip, driver, amount: 240000 });
  await offer(A, first.id);
  const D = await connect();
  try {
    await D.query("select set_config('request.jwt.claim.sub',$1,false)", [
      owner,
    ]);
    await D.query("set role authenticated");
    const race = async (id) => {
      const loss = assert.rejects(offer(D, id), { code: "23P01" });
      await new Promise((r) => setTimeout(r, 80));
      await A.query("commit");
      await loss;
    };
    await race(second.id);
    const trip = first.id;
    await run(B, "accept", { trip, terms: first.terms });
    const payment = {
      trip,
      reference: "FIXTURE1",
      amount: 1249700,
      token: randomUUID(),
    };
    await run(B, "report", payment);
    await run(B, "report", payment);
    await run(A, "verify", payment);
    await run(A, "verify", payment);
    await assert.rejects(run(A, "verify", { ...payment, token: randomUUID() }));
    assert.equal((await run(B)).trips[0].entries.length, 2);
    await db.query(
      "update rental.trips set pickup=pickup-interval '49 hours',finish=finish-interval '49 hours' where id=$1",
      [trip],
    );
    await run(A, "pickup", { trip, km: 100, note: "Intact", checked: true });
    await assert.rejects(
      run(A, "return", { trip, km: 50, fuel: 0, note: "Review" }),
    );
    const returned = (
      await run(A, "return", { trip, km: 950, fuel: 40000, note: "Intact" })
    ).trips.find((z) => z.id === trip);
    assert.equal(returned.deposit - returned.extra, 380000);
    const refund = {
      trip,
      amount: 380000,
      reference: "REFUND1",
      checked: true,
    };
    await run(A, "refund", refund);
    await assert.rejects(run(A, "refund", refund));
    const local = { mode: "local", destination: "Station" };
    const x = await request(B, local),
      y = await request(C, { ...local, car: swift });
    await A.query("begin");
    await offer(A, x.id);
    await race(y.id);
    assert.equal(
      (
        await db.query("select count(*) from rental.blocks where trip=$1", [
          y.id,
        ])
      ).rows[0].count,
      "0",
    );
    await db.query("update rental.trips set deadline=now() where id=$1", [
      x.id,
    ]);
    await offer(A, y.id);
    await run(B, "report", { trip: x.id, amount: 240000, reference: "LATE01" });
    await run(A, "verify", { trip: x.id, amount: 240000, reference: "LATE01" });
    await run(C, "accept", { trip: y.id, terms: y.terms });
    await assert.rejects(
      run(C, "report", { trip: y.id, amount: 240000, reference: "LATE01" }),
    );
    const pay = { trip: y.id, amount: 240000, reference: "EARLY01" };
    await run(C, "report", pay);
    await run(A, "verify", pay);
    await db.query(
      "update rental.trips set pickup=now()-interval '8 hours 59 minutes' where id=$1",
      [y.id],
    );
    await run(A, "pickup", {
      trip: y.id,
      km: 1000,
      note: "Checked",
      checked: true,
    });
    await db.query("update rental.settings set expires=now() where site=$1", [
      site,
    ]);
    await assert.rejects(request(B));
    const done = await run(A, "return", {
      trip: y.id,
      km: 1092,
      fuel: 0,
      note: "Checked",
    });
    const final = done.trips.find((z) => z.id === y.id);
    assert.equal(final.fare + final.extra, 278000);
    assert.equal(done.trips.find((z) => z.id === x.id).state, "expired");
    console.log(
      "PASS unpublished gate, site creation, publication, role isolation, car and driver races, rollback, payment retries, late receipt, expiry, ₹3800 refund and ₹2780 local trip",
    );
  } finally {
    await D.end();
  }
  }
} finally {
  await Promise.all([A, B, C, db].map((c) => c.end()));
}
