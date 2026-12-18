import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  blank,
  create,
  clone,
  finalise,
  uid,
  comment,
  snapshot,
  addDays,
  migrate,
  stable,
} from "../src/domain/visit.js";
import { schema, writes } from "../src/database/schema.js";
import { pack, unpack, merge, validate } from "../src/services/backup.js";
import { activities, categories } from "../src/config/fields.js";
import { blocks } from "../src/reports/pdf.js";
export function sample(extra = {}) {
  const db = blank();
  Object.assign(db.profile, { name: "BD Simulasi", code: "SIM" });
  const row = create(db.profile);
  Object.assign(
    row.draft,
    {
      locationName: "Lokasi Demo",
      category: "Hotel",
      result: "Tidak bertemu",
      reason: "Lokasi tutup",
      followType: "Tidak ada",
      start: "2026-12-17T23:55",
      end: "2026-12-18T00:15",
    },
    extra,
  );
  db.visits.push(row);
  return { db, row, v: row.draft };
}
const survey = { activities: ["Site survey"], surveyType: "Awal" };
test("ID acak UUID v4 saat WebView tidak memiliki randomUUID", (t) => {
  t.mock.method(crypto, "randomUUID", () => {
    throw Error("unused");
  });
  const descriptor = Object.getOwnPropertyDescriptor(crypto, "randomUUID");
  Object.defineProperty(crypto, "randomUUID", {
    value: undefined,
    configurable: true,
  });
  try {
    const ids = new Set(Array.from({ length: 500 }, () => uid()));
    assert.equal(ids.size, 500);
    for (const id of ids)
      assert.match(
        id,
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
      );
  } finally {
    Object.defineProperty(crypto, "randomUUID", descriptor);
  }
});
test("T02 T07 • tidak bertemu menghapus pernyataan dan data nonaktif", () => {
  const { db, row } = sample({
    activities: ["Meeting", "Closing"],
    closing: "Tertulis",
    decision: "sensitif",
    pic: "sensitif",
    revenue: "100",
    gates: [{ id: uid(), name: "sensitif" }],
  });
  const s = finalise(db, row.id);
  assert.doesNotMatch(JSON.stringify(s), /sensitif|Tertulis|revenue/);
  assert.match(comment(s), /Lokasi tutup/);
  assert.doesNotMatch(comment(s), /Disepakati/);
});
test("T03–07 • 121 kombinasi kategori dan aktivitas", () => {
  for (const category of categories)
    for (const a of activities) {
      const { v } = sample({
        ...survey,
        category,
        activities: [a],
        categoryOther: "Stasiun",
        otherActivity: "Tes",
        ambulance: "IGD",
        units: "50",
        eventPower: "PLN",
      });
      const errors = {},
        s = snapshot(v, errors);
      assert.deepEqual(errors, {});
      assert.equal(
        !!s.ambulance,
        a === "Site survey" && category === "Rumah sakit",
      );
      assert.equal(!!s.units, a === "Site survey" && category === "Perumahan");
      assert.equal(!!s.eventPower, a === "Site survey" && category === "Event");
    }
});
test("T04–06 • omzet bersyarat, kontrak parsial, tanggal event", () => {
  const { v } = sample({
    ...survey,
    category: "Perumahan",
    free: "Ya",
    revenue: "600",
  });
  assert.equal(snapshot(v).revenue, undefined);
  Object.assign(v, {
    category: "Rumah sakit",
    manager: "Vendor",
    expiryType: "Bulan dan tahun",
    expiry: "2027-04",
    free: "Tidak",
    revenue: "Belum diketahui",
  });
  assert.equal(snapshot(v).expiry, "2027-04");
  assert.equal(snapshot(v).revenue, "Belum diketahui");
  Object.assign(v, {
    category: "Event",
    eventStart: "2026-12-20",
    eventEnd: "2026-12-19",
    revenue: "0",
  });
  const errors = {};
  assert.equal(snapshot(v, errors).revenue, "0");
  assert.ok(errors.eventEnd && errors.revenuePeriod && errors.revenueSource);
});
test("T12 T19 • salinan final tetap, nomor urut, ketukan ganda dan lintas hari", () => {
  const { db, row, v } = sample();
  const s = finalise(db, row.id);
  assert.equal(finalise(db, row.id), s);
  assert.equal(s.duration, 20);
  assert.equal(s.reportNo, "FP-BD-20261217-SIM-001");
  row.draft = clone(s);
  row.draft.notes = "revisi";
  db.profile.name = "baru";
  const revision = finalise(db, row.id);
  assert.equal(revision.rev, 2);
  assert.equal(s.notes, undefined);
  assert.equal(s.user.name, "BD Simulasi");
  assert.equal(db.visits.length, 1);
  assert.equal(create(db.profile, stable(s)).draft.notes, undefined);
  v.end = "2026-12-17T10:15";
  const errors = {};
  snapshot(v, errors);
  assert.ok(errors.end);
});
test("T17 • H+7, janji H+14, ditunda", () => {
  const { v } = sample({
    result: "Bertemu",
    notes: "Kunjungan",
    followType: "Ada",
    follow: "Hubungi BD",
    scheduleType: "Disepakati",
    due: "2026-12-31",
  });
  assert.equal(addDays(v.start, 7), "2026-12-24");
  assert.match(comment(snapshot(v)), /Disepakati.*2026-12-31/);
  v.followType = "Menunggu";
  v.trigger = "Kontrak berakhir";
  assert.match(comment(snapshot(v)), /DITUNDA.*Kontrak/);
  assert.equal(snapshot(v).due, undefined);
});
test("T18 • daftar izin untuk Produksi", () => {
  const { v } = sample({
    ...survey,
    activities: ["Meeting", "Project handover", "Negosiasi", "Site survey"],
    result: "Bertemu",
    notes: "rahasia",
    position: "rahasia",
    revenue: "7855555",
    budget: "rahasia",
    rating: "rahasia",
    contacts: [
      { id: uid(), name: "rahasia" },
      { id: uid(), name: "Koordinator", coord: true, decision: "rahasia" },
    ],
    gates: [{ id: uid(), direction: "Dua arah", name: "Jalur A" }],
  });
  const txt = JSON.stringify(blocks(snapshot(v), true));
  assert.doesNotMatch(txt, /rahasia|7855555/);
  assert.match(txt, /Koordinator/);
  assert.match(txt, /Jalur A/);
});
test("T13 T14 • enkripsi portabel, integritas dan autentikasi", async () => {
  const { db, v } = sample();
  const path = "photos/" + uid() + ".jpeg",
    thumb = "photos/" + uid() + ".jpeg";
  v.photos.push({ id: uid(), path, thumb });
  const password = "frasa uji sintetis";
  const data = Uint8Array.of(255, 216, 0, 255, 217);
  const file = new Blob(
    await Array.fromAsync(pack(db, password, async () => data)),
  );
  assert.ok(!(await file.text()).includes(v.locationName));
  const { incoming, install } = await unpack(file, password);
  assert.deepEqual(incoming, clone(db));
  const restored = new Map();
  await install(
    async () => null,
    async (k, v) => restored.set(k, v),
  );
  assert.deepEqual(restored.get(path), data);
  assert.equal(restored.size, 2);
  await assert.rejects(unpack(file, "sandi keliru"));
  await assert.rejects(unpack(file.slice(0, -1), password));
  const bad = new Uint8Array(await file.arrayBuffer());
  bad[bad.length - 1] ^= 1;
  await assert.rejects(unpack(new Blob([bad]), password));
  const newer = clone(db);
  newer.schema = 9;
  assert.throws(() => validate(newer));
  v.photos[0].path = "photos/../../file.jpeg";
  assert.throws(() => validate(db));
});
test("T15 • gabung ulang, identitas konflik tidak ditimpa", () => {
  const { db, row } = sample();
  finalise(db, row.id);
  const base = clone(db),
    once = merge(base, clone(db));
  assert.deepEqual(once.conflicts, []);
  assert.deepEqual(merge(once.result, base).result, base);
  row.reports[0].locationName = "Konflik";
  assert.deepEqual(merge(base, db).conflicts, [row.id]);
  assert.equal(base.visits[0].reports[0].locationName, "Lokasi Demo");
});
test("T16 T21 • migrasi v1, foreign key, rollback dan pemulihan generasi SQLite", () => {
  const id = uid(),
    db = migrate({
      profile: { name: "Contoh", code: "BD" },
      visits: [
        {
          id,
          status: "draft",
          start: new Date().toISOString(),
          locationName: "A",
          activities: ["Canvassing"],
          notes: "tetap",
        },
      ],
    });
  assert.equal(db.visits[0].draft.notes, "tetap");
  const sql = new DatabaseSync(":memory:");
  sql.exec("PRAGMA foreign_keys=ON;" + schema.join(";"));
  const apply = (ops) => {
    sql.exec("BEGIN");
    try {
      for (const { statement, values } of ops)
        sql.prepare(statement).run(...values);
      sql.exec("COMMIT");
    } catch (e) {
      sql.exec("ROLLBACK");
      throw e;
    }
  };
  apply(writes(db));
  const { db: second, row } = sample({
    ...survey,
    gates: [{ id: uid(), name: "A" }],
  });
  finalise(second, row.id);
  assert.throws(
    () =>
      apply([
        ...writes(second, true),
        { statement: "INSERT INTO reports SELECT * FROM reports", values: [] },
      ]),
    /UNIQUE/,
  );
  assert.equal(sql.prepare("SELECT id FROM visits").get().id, id);
  apply(writes(second, true));
  apply(writes(second));
  assert.equal(sql.prepare("SELECT count(*) n FROM reports").get().n, 1);
  assert.equal(sql.prepare("SELECT count(*) n FROM gates").get().n, 1);
  assert.deepEqual(
    JSON.parse(
      sql.prepare("SELECT doc FROM generation WHERE slot='previous'").get().doc,
    ),
    clone(db),
  );
  assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(), []);
  sql.close();
});
