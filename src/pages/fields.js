import {
  sections,
  expand,
  repeated,
  groupNames,
  plans,
  unknown,
} from "../config/fields.js";
import { norm } from "../domain/visit.js";
export const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const btn = (action, label, arg = "", cls = "") =>
  `<button type="button" class="${cls}" data-a="${action}" data-id="${esc(arg)}">${label}</button>`;
export function select(key, label, value, items, empty = "Pilih") {
  return `<label>${esc(label)}<select name="${key}"><option value="">${empty}</option>${items
    .map((item) => {
      const [id, text] = Array.isArray(item) ? item : [item, item];
      return `<option value="${esc(id)}" ${value === id ? "selected" : ""}>${esc(text)}</option>`;
    })
    .join("")}</select></label>`;
}
export function fields(spec, row, v = row, prefix = "") {
  return Object.entries(expand(spec, row))
    .map(([k, [label, type, items]]) => {
      const key = prefix + k,
        x = row[k] ?? "";
      const check = (name, active, id) =>
        `<label class="choice"><input name="${key}" type="checkbox" value="${esc(id)}" ${active ? "checked" : ""} ${items ? "data-multi" : ""}>${esc(name)}</label>`;
      if (type === "multi")
        return `<fieldset><legend>${label}</legend>${items.map((n) => check(n, x.includes(n), n)).join("")}</fieldset>`;
      if (type === "check") return check(label, x, "yes");
      if (type === "gate")
        return select(
          key,
          label,
          x,
          (v.gates || []).map((g, i) => [g.id, g.name || "Jalur " + (i + 1)]),
          "Seluruh lokasi",
        );
      if (type === "device")
        return select(
          key,
          label,
          x,
          [...(v.existing || []), ...(v.proposed || [])].map((d) => [
            d.id,
            [d.device, d.model, d.status].filter(Boolean).join(" · "),
          ]),
        );
      if (type.includes("|")) return select(key, label, x, type.split("|"));
      const numeric = ["decimal", "integer"].includes(type);
      const input =
        type === "area"
          ? `<textarea name="${key}" rows="3">${esc(x)}</textarea>`
          : `<input name="${key}" type="${numeric ? "text" : type}" value="${esc(x)}" ${numeric ? 'list="unknown" inputmode="decimal" placeholder="Angka atau pilih status"' : ""} maxlength="${k === "code" ? 16 : 2000}">`;
      return `<label>${label}${input}</label>`;
    })
    .join("");
}
export function visitPage(v, locations) {
  const duplicates = locations.filter(
    (l) =>
      l.locationId !== v.locationId &&
      norm(l.locationName) === norm(v.locationName) &&
      norm(l.city) === norm(v.city),
  );
  const active = v.activities.includes("Site survey");
  const status =
    v.gps?.status === "Berhasil"
      ? `${v.gps.lat.toFixed(5)}, ${v.gps.lng.toFixed(5)} · ${v.gps.accuracy == null ? "akurasi tidak diketahui" : "±" + Math.round(v.gps.accuracy) + " m"}`
      : v.gps?.status;
  const extra = {
    "Waktu dan lokasi": `<p>Waktu ${esc(v.source.toLowerCase())}. Perubahan manual melewati GPS.</p>${btn("end", "Selesai sekarang")} ${v.source === "Manual" ? "" : btn("gps", "Ambil koordinat")} ${btn("skip", "Lewati GPS")}<p id="gps-state">GPS · ${esc(status)}</p>`,
    "Kegiatan dan hasil": btn("purpose", "Gunakan kegiatan sebagai tujuan"),
    "Produk dan skema": `<aside>${Object.entries(plans)
      .map(([k, p]) => `<p>${k} · ${p}</p>`)
      .join("")}</aside>`,
    "Tindak lanjut":
      v.followType === "Ada"
        ? btn("suggest", "Usulkan H+7 dari kunjungan")
        : v.followType === "Menunggu"
          ? "<aside>DITUNDA · Tentukan pemicu atau tanggal cek ulang.</aside>"
          : "",
    Dokumentasi: `<p>Hindari wajah, data medis dan dokumen sensitif. Waktu dicatat saat impor.</p>${active ? fields({ pendingGate: ["Jalur untuk foto berikutnya", "gate"] }, v) : ""}<div class="row">${btn("photo", "Kamera", "Kamera")}${btn("photo", "Galeri", "Galeri")}</div>`,
    Infrastruktur: "<p>Perlu pemeriksaan Produksi sebelum instalasi.</p>",
  };
  const list = sections(v);
  return `<div class="bar"><b>${v.reportId ? "Revisi" : "Kunjungan"} · ${list.length} bagian</b><small id="saving" role="status">Tersimpan</small></div><progress max="5" value="${[v.locationName, v.category, v.activities.length, v.result, v.followType].filter(Boolean).length}"></progress>
 <datalist id="unknown">${unknown.map((n) => `<option>${n}</option>`).join("")}</datalist>
 <div id="errors"></div>${
   locations.length
     ? select(
         "reuse",
         "Pakai lokasi tersimpan",
         locations.some((l) => l.locationId === v.locationId)
           ? v.locationId
           : "",
         locations.map((l) => [
           l.locationId,
           l.locationName + " · " + (l.city || "—"),
         ]),
         "Lokasi baru",
       )
     : ""
 }
 <div id="duplicates">${duplicates.length ? "<aside>Kemungkinan duplikat. Pilih lokasi tersimpan atau lanjutkan sebagai cabang.</aside>" : ""}</div>
 ${list
   .map(
     (
       [name, spec, group],
       i,
     ) => `<details data-section="${name}" ${i < 2 || name === "Tindak lanjut" ? "open" : ""}><summary>${name} ${group ? " · " + (v[group]?.length || 0) : ""}</summary>
 ${fields(spec, v)}${extra[name] || ""}
 ${
   !group
     ? ""
     : (v[group] || [])
         .map(
           (r, j) => `<article>
 <b>${groupNames[group]} ${j + 1}</b>
 ${group === "photos" ? `<button data-a="zoom" data-id="${r.path}"><img data-local="${r.thumb}" alt="Buka foto"></button><p>${esc(r.origin)} · ${esc(r.imported)}</p>${j ? btn("up", "Naik", r.id) : ""}${j < v.photos.length - 1 ? btn("down", "Turun", r.id) : ""}` : ""}
 ${fields(repeated(group, r, v), r, v, group + "." + r.id + ".")}
 ${btn("remove", "Hapus " + groupNames[group], group + "." + r.id, "danger")}</article>`,
         )
         .join("") +
       (group === "photos"
         ? ""
         : btn("add", "＋ Tambah " + groupNames[group], group))
 }
 </details>`,
   )
   .join("")}
 ${btn("review", "Tinjau dan finalisasi", "", "primary")}${btn("home", "Simpan draft dan kembali", "", "full")}`;
}
