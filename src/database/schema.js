import { latest, stable } from "../domain/visit.js";
export const schema = [
  "CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied TEXT, result TEXT)",
  "INSERT OR IGNORE INTO schema_migrations VALUES(2,datetime('now'),'ok')",
  "CREATE TABLE IF NOT EXISTS generation(slot TEXT, part INTEGER, doc TEXT NOT NULL, PRIMARY KEY(slot,part))",
  "CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, payload TEXT)",
  "CREATE TABLE IF NOT EXISTS locations(id TEXT PRIMARY KEY, payload TEXT)",
  "CREATE TABLE IF NOT EXISTS contacts(location_id TEXT REFERENCES locations ON DELETE CASCADE,id TEXT, payload TEXT, PRIMARY KEY(location_id,id))",
  "CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users,location_id TEXT REFERENCES locations,status TEXT,start TEXT,updated_at TEXT,payload TEXT)",
  "CREATE INDEX IF NOT EXISTS ix_location ON visits(location_id)",
  "CREATE INDEX IF NOT EXISTS ix_status ON visits(status,start)",
  "CREATE INDEX IF NOT EXISTS ix_date ON visits(start)",
  "CREATE TABLE IF NOT EXISTS visit_activities(visit_id TEXT REFERENCES visits ON DELETE CASCADE,activity_code TEXT, schema_version INTEGER,payload TEXT,PRIMARY KEY(visit_id,activity_code))",
  "CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,visit_id TEXT REFERENCES visits ON DELETE CASCADE,number TEXT,rev INTEGER,snapshot TEXT,UNIQUE(visit_id,rev))",
  ...["surveys", "gates", "equipment", "photos", "follow_ups"].map(
    (t) =>
      "CREATE TABLE IF NOT EXISTS " +
      t +
      "(visit_id TEXT REFERENCES visits ON DELETE CASCADE,id TEXT,gate_id TEXT,payload TEXT,PRIMARY KEY(visit_id,id))",
  ),
];
export function writes(state, previous = false) {
  const ops = [],
    op = (statement, ...values) => ops.push({ statement, values });
  // All writes commit in a single SQLite transaction, including the fallback copy.
  if (previous) {
    op("DELETE FROM generation WHERE slot=?", "previous");
    op(
      "INSERT INTO generation SELECT ?,part,doc FROM generation WHERE slot='active'",
      "previous",
    );
  }
  op("DELETE FROM generation WHERE slot=?", "active");
  const json = JSON.stringify(state);
  let i = 0;
  for (let p = 0; p < json.length;) {
    let end = p + 100000;
    if (/[\uD800-\uDBFF]/.test(json.charAt(end - 1))) end--;
    op(
      "INSERT INTO generation VALUES(?,?,?)",
      "active",
      i++,
      json.slice(p, end),
    );
    p = end;
  }
  for (const t of ["visits", "locations", "users"])
    op("DELETE FROM " + t + " WHERE 1=?", 1);
  const users = new Map([[state.profile.id, state.profile]]);
  const locs = new Map(state.locations.map((l) => [l.locationId, l]));
  for (const row of state.visits) {
    const v = row.draft || latest(row);
    if (!users.has(v.user.id)) users.set(v.user.id, v.user);
    if (!locs.has(v.locationId)) locs.set(v.locationId, stable(v));
  }
  for (const [id, u] of users)
    op("INSERT INTO users VALUES(?,?)", id, JSON.stringify(u));
  for (const [id, l] of locs) {
    op("INSERT INTO locations VALUES(?,?)", id, JSON.stringify(l));
    for (const c of l.contacts || [])
      op("INSERT INTO contacts VALUES(?,?,?)", id, c.id, JSON.stringify(c));
  }
  for (const row of state.visits) {
    const v = row.draft || latest(row),
      id = row.id,
      data = JSON.stringify(v);
    op(
      "INSERT INTO visits VALUES(?,?,?,?,?,?,?)",
      id,
      v.user.id,
      v.locationId,
      row.draft ? "draft" : "final",
      v.startISO || v.start,
      v.updatedAt || v.finalized || "",
      data,
    );
    for (const a of v.activities)
      op("INSERT INTO visit_activities VALUES(?,?,?,?)", id, a, 2, data);
    for (const r of row.reports)
      op(
        "INSERT INTO reports VALUES(?,?,?,?,?)",
        r.reportId,
        id,
        r.reportNo,
        r.rev,
        JSON.stringify(r),
      );
    if (v.activities.includes("Site survey"))
      op("INSERT INTO surveys VALUES(?,?,?,?)", id, id, null, data);
    if (v.followType)
      op("INSERT INTO follow_ups VALUES(?,?,?,?)", id, id, null, data);
    for (const k of ["gates", "photos", "existing", "proposed"])
      for (const r of v[k] || [])
        op(
          "INSERT INTO " +
            (["existing", "proposed"].includes(k) ? "equipment" : k) +
            " VALUES(?,?,?,?)",
          id,
          r.id,
          r.gateId || null,
          JSON.stringify({ ...r, kind: k }),
        );
  }
  return ops;
}
