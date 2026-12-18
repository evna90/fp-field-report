import {
  sections,
  repeated,
  expand,
  present,
  unknown,
  activities,
  categories,
} from "../config/fields.js";
export const clone = (x) => JSON.parse(JSON.stringify(x));
export function uid() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return Array.from(
    bytes,
    (x, i) =>
      ([4, 6, 8, 10].includes(i) ? "-" : "") + x.toString(16).padStart(2, "0"),
  ).join("");
}
export const norm = (x) =>
  String(x || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const pad = (n) => String(n).padStart(2, "0");
export function local(d = new Date()) {
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export const dateOnly = () => local().slice(0, 10);
export function addDays(date, n) {
  const d = new Date(date.slice(0, 10) + "T12:00");
  d.setDate(d.getDate() + n);
  return local(d).slice(0, 10);
}
export function offset(t) {
  const m = -new Date(t).getTimezoneOffset();
  return (
    (m >= 0 ? "+" : "-") +
    pad(Math.floor(Math.abs(m) / 60)) +
    ":" +
    pad(Math.abs(m) % 60)
  );
}
export const labelDate = (t) =>
  new Date(t.slice(0, 10) + "T12:00").toLocaleDateString("id-ID", {
    dateStyle: "long",
  });
export const latest = (row) => row.reports[row.reports.length - 1];
export const blank = () => ({
  schema: 2,
  profile: { id: uid(), role: "BD" },
  locations: [],
  visits: [],
  counters: {},
  archives: [],
});
export const stable = (v) => ({
  locationId: v.locationId,
  locationName: v.locationName,
  category: v.category,
  categoryOther: v.categoryOther,
  city: v.city,
  province: v.province,
  address: v.address,
  landmark: v.landmark,
  contacts: (v.contacts || []).map((c) => {
    const r = { ...c };
    delete r.coord;
    return r;
  }),
});
export function create(user, loc = {}) {
  const id = uid();
  return {
    id,
    reports: [],
    draft: {
      id,
      user: clone(user),
      start: local(),
      source: "Otomatis",
      locationId: uid(),
      activities: ["Canvassing"],
      gps: { status: "Dilewati" },
      photos: [],
      verify: true,
      scheduleType: "Usulan",
      owner: user.name,
      ...clone(loc),
    },
  };
}
export function snapshot(v, errors = {}) {
  const out = {
    id: v.id,
    user: clone(v.user),
    locationId: v.locationId,
    source: v.source,
    gps: v.gps,
    photos: [],
    activities: v.activities,
  };
  function copy(fields, from, to, prefix = "") {
    for (const [key, [label, type]] of Object.entries(expand(fields, from))) {
      const x = from[key];
      if (label.endsWith("*") && !present(x))
        errors[prefix + key] = label.slice(0, -2) + " wajib diisi";
      if (!present(x)) continue;
      if (
        ["integer", "decimal"].includes(type) &&
        !unknown.includes(x) &&
        (!(type === "integer" ? /^\d+$/ : /^\d+([.,]\d+)?$/).test(x) ||
          Number(x) > Number.MAX_SAFE_INTEGER)
      )
        errors[prefix + key] = "Gunakan angka positif atau nol sesuai satuan";
      to[key] = clone(x);
    }
  }
  for (const [, fields, key] of sections(v)) {
    copy(fields, v, out);
    if (key)
      out[key] = (v[key] || []).map((r) => {
        const row = { id: r.id };
        if (key === "photos")
          Object.assign(row, {
            path: r.path,
            thumb: r.thumb,
            hash: r.hash,
            size: r.size,
            origin: r.origin,
            imported: r.imported,
          });
        copy(repeated(key, r, v), r, row, key + "." + r.id + ".");
        return row;
      });
  }
  if (!v.activities.includes("Site survey"))
    out.photos = out.photos.filter(
      (p) =>
        !v.photos.find((x) => x.id === p.id && (x.gateId || x.equipmentId)),
    );
  if (!out.signed) delete out.user.signature;
  if (v.source === "Manual") out.gps = { status: "Dilewati" };
  if (!present(v.user.name) || !present(v.user.code))
    errors.user = "Lengkapi profil BD";
  if (!v.activities.length || v.activities.some((x) => !activities.includes(x)))
    errors.activities = "Pilih kegiatan";
  if (!categories.includes(v.category)) errors.category = "Pilih kategori";
  if (out.result !== "Bertemu" && out.scheduleType === "Disepakati")
    errors.scheduleType = "Gunakan Usulan tanpa bukti pertemuan";
  if (!present(out.notes) && !present(out.reason))
    errors.notes = "Catat hasil atau pilih alasan";
  if (
    !out.end ||
    !Number.isFinite(Date.parse(v.end)) ||
    Date.parse(v.end) < Date.parse(v.start)
  )
    errors.end = "Periksa waktu selesai";
  if (v.start && out.end && !errors.end) {
    out.zone = v.zone || offset(v.start);
    out.startISO = v.start + out.zone;
    out.endISO = v.end + out.zone;
    out.duration = Math.round(
      (Date.parse(out.endISO) - Date.parse(out.startISO)) / 60000,
    );
  }
  for (const [a, b] of [
    ["eventStart", "eventEnd"],
    ["costFrom", "costTo"],
    ["revenueFrom", "revenueTo"],
  ])
    if (out[b] < out[a]) errors[b] = "Tanggal akhir mendahului tanggal awal";
  for (const k of ["gates", "vehicles", "existing", "proposed"])
    for (const r of out[k] || []) {
      const name =
        k === "gates" ? "name" : k === "vehicles" ? "kind" : "device";
      if (!r[name])
        errors[k + "." + r.id + "." + name] =
          "Lengkapi atau hapus baris kosong";
    }
  if (reasonText(out) === out.notes) delete out.notes;
  if (!out.reason && out.result === "Tidak bertemu" && !present(out.notes))
    errors.notes = "Catat alasan atau observasi";
  return out;
}
export function finalise(state, id) {
  const row = state.visits.find((x) => x.id === id);
  if (!row.draft) return latest(row);
  const errors = {},
    s = snapshot(row.draft, errors);
  if (Object.keys(errors).length) throw Error(Object.values(errors)[0]);
  const prefix =
    "FP-BD-" +
    s.start.slice(0, 10).replace(/-/g, "") +
    "-" +
    s.user.code.replace(/[^A-Za-z0-9_-]/g, "") +
    "-";
  const old = latest(row);
  if (!old) state.counters[prefix] = (state.counters[prefix] || 0) + 1;
  Object.assign(s, {
    reportNo:
      old?.reportNo || prefix + String(state.counters[prefix]).padStart(3, "0"),
    rev: row.reports.length + 1,
    reportId: uid(),
    finalized: new Date().toISOString(),
    template: 1,
  });
  const loc = stable(s);
  const i = state.locations.findIndex((l) => l.locationId === loc.locationId);
  if (i < 0) state.locations.push(loc);
  else state.locations[i] = loc;
  row.reports.push(s);
  delete row.draft;
  return s;
}
export function followText(s) {
  if (s.followType === "Menunggu")
    return ["DITUNDA", s.trigger, s.checkDate && "Cek ulang " + s.checkDate]
      .filter(Boolean)
      .join(" · ");
  if (s.followType === "Ada")
    return (
      (s.scheduleType === "Disepakati" ? "Disepakati" : "BD merencanakan") +
      " — " +
      [s.follow, s.owner, s.due, s.done && "Selesai"]
        .filter(Boolean)
        .join(" · ")
    );
  return s.follow || "Tidak ada";
}
function reasonText(s) {
  return s.reason === "Lainnya" ? s.reasonOther : s.reason;
}
export const outcome = (s) =>
  [s.result, reasonText(s), s.notes].filter(Boolean).join(" · ");
export function comment(s) {
  return [
    labelDate(s.start) +
      " — " +
      s.activities.join(", ") +
      " ke " +
      s.locationName,
    s.result === "Bertemu" && s.pic && "Bertemu " + s.pic,
    (s.result !== "Bertemu" || !s.pic) && s.result,
    reasonText(s),
    s.notes,
    s.obstacle && "Kendala — " + s.obstacle,
    s.followType !== "Tidak ada" && followText(s),
  ]
    .filter(Boolean)
    .join(". ");
}
export function migrate(data) {
  const db = blank();
  Object.assign(db.profile, data.profile);
  for (const l of data.locations || [])
    db.locations.push({
      locationId: l.id || uid(),
      locationName: l.name,
      city: l.city,
      category: l.category,
      contacts: l.pic ? [{ id: uid(), name: l.pic }] : [],
    });
  for (const v of data.visits || []) {
    const loc = db.locations.find(
      (l) => l.locationName === v.locationName && l.city === v.city,
    );
    const row = create(db.profile, loc);
    row.id = v.id;
    const d = Object.assign(row.draft, v, {
      start: local(new Date(v.start)),
      end: v.end ? local(new Date(v.end)) : "",
      source: "Impor v1",
      followType: v.follow ? "Ada" : "Tidak ada",
      photos: (v.photos || []).map((p) => ({
        ...p,
        imported: p.capturedAt || "",
        category: p.category === "lainnya" ? "Lainnya" : p.category,
        categoryOther:
          p.category === "lainnya" ? "Dokumentasi versi lama" : p.categoryOther,
      })),
    });
    d.agenda = v.meetingAgenda || v.agenda;
    delete d.meetingAgenda;
    if (v.gps?.status === "berhasil")
      d.gps = {
        ...v.gps,
        status: "Berhasil",
        time: v.gps.timestamp
          ? new Date(v.gps.timestamp).toISOString()
          : "Waktu tidak diketahui",
      };
    if (v.status === "final") {
      row.reports.push({
        ...d,
        reportId: uid(),
        rev: 1,
        template: 1,
        finalized: v.end,
      });
      delete row.draft;
    }
    db.visits.push(row);
  }
  return db;
}
