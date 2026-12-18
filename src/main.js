import "./styles.css";
import { App } from "@capacitor/app";
import { House, MapPin, Plus, History, UserRound, createElement } from "lucide";
import { activities } from "./config/fields.js";
import {
  uid,
  clone,
  local,
  dateOnly,
  addDays,
  norm,
  create,
  latest,
  stable,
  snapshot,
  finalise,
  outcome,
  comment,
  followText,
} from "./domain/visit.js";
import {
  init,
  Files,
  native,
  load,
  read,
  save,
  storeFile,
  collect,
  b64,
} from "./database/store.js";
import { esc, btn, fields, select, visitPage } from "./pages/fields.js";
import {
  copyText,
  output,
  stageExport,
  camera,
  importPhoto,
  compress,
  gps,
  openBackup,
} from "./services/device.js";
import { pack, unpack, merge, validate } from "./services/backup.js";
const $ = (s) => document.querySelector(s),
  app = $("#app");
let db,
  row,
  report,
  screen,
  person,
  timer,
  dirty = false,
  busy = false,
  seq = 0,
  prepared,
  restore,
  filter = {};
const content = () => row?.draft;
function toast(message) {
  const node = $("#message");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (node.hidden = true), 5200);
}
function status(s) {
  if ($("#saving")) $("#saving").textContent = s;
}
function fail(error) {
  status("Belum tersimpan");
  toast(error.message || "Gagal. Silakan coba lagi.");
}
async function flush() {
  clearTimeout(timer);
  if (!dirty) return;
  const ticket = seq;
  status("Menyimpan…");
  await save(db);
  if (seq === ticket) {
    dirty = false;
    status("Tersimpan");
  }
}
function changed() {
  dirty = true;
  seq++;
  if (content()) row.draft.updatedAt = new Date().toISOString();
  clearTimeout(timer);
  status("Menyimpan…");
  timer = setTimeout(() => flush().catch(fail), 320);
}
async function commit(next, retain = false) {
  await save(next, retain);
  const before = db;
  db = next;
  dirty = false;
  clearTimeout(timer);
  if (before)
    collect(next, before).catch(() => toast("Pembersihan media ditunda"));
}
const ready = () => db?.profile.name?.trim() && db.profile.code?.trim();
const nav = [
  ["home", "Beranda", House],
  ["locations", "Lokasi", MapPin],
  ["new", "Buat laporan", Plus],
  ["history", "Riwayat", History],
  ["profile", "Profil", UserRound],
];
function show(title, body, keep = false) {
  const top = keep ? window.scrollY : 0;
  app.innerHTML = `<header><div><strong>FIX <em>PARKING</em></strong><span>Field Report</span></div><small>● Lokal</small></header><main>${title ? `<h1>${title}</h1>` : ""}${body}</main>${ready() ? " <nav>" + nav.map(([act, text, icon]) => btn(act, createElement(icon).outerHTML + "<span>" + text + "</span>", "", screen === act ? "current" : act === "new" ? "create" : "")).join("") + "</nav>" : ""}`;
  for (const image of app.querySelectorAll("[data-local]"))
    read(image.dataset.local)
      .then((data) => (image.src = "data:image/jpeg;base64," + b64(data)))
      .catch(() => (image.alt = "Berkas tidak ditemukan"));
  window.scrollTo(0, top);
}
function visitCard(r, summary = false) {
  const v = summary ? latest(r) : r.draft || latest(r);
  return `<article><small>${esc(v.start.slice(0, 10))} · ${(v.rev && !r.draft) || summary ? "Final R" + v.rev : "Draft"}</small><h3>${esc(v.locationName || "Lokasi belum diisi")}</h3>${esc(v.activities.join(" · "))}
 ${summary ? `<p>${esc(outcome(v))}</p><p>${esc(followText(v))}</p>` : ""}
 <div class="row">${r.draft && !summary ? btn("edit", "Lanjutkan", r.id) : ""}${latest(r) ? btn("view", "Buka laporan", r.id) : ""}${screen === "history" && !summary ? btn("delete", "Hapus", r.id, "danger") : ""}</div></article>`;
}
function home() {
  const day = dateOnly(),
    all = db.visits,
    finals = all.map(latest).filter(Boolean),
    today = all.filter((r) => (latest(r) || r.draft).start.startsWith(day));
  const due = (s) => s.due || s.checkDate || "9999";
  const reminders = finals
    .filter((s) => ["Ada", "Menunggu"].includes(s.followType) && !s.done)
    .sort((a, b) => due(a).localeCompare(due(b)));
  const drafts = all
    .filter((r) => r.draft)
    .sort((a, b) =>
      (b.draft.updatedAt || b.draft.start).localeCompare(
        a.draft.updatedAt || a.draft.start,
      ),
    );
  show(
    "",
    `<section class="hero"><small>${new Date().toLocaleDateString("id-ID", { dateStyle: "full" })}</small><h1>Halo, ${esc(db.profile.name.split(" ")[0])}</h1>
 <div class="stats">${[
   [today.length, "Kunjungan"],
   [today.filter(latest).length, "Selesai"],
   [today.filter((r) => !latest(r)).length, "Draft"],
 ]
   .map(([n, t]) => `<div><b>${n}</b>${t}</div>`)
   .join("")}</div></section>
 ${btn("new", "＋ Mulai laporan baru", "", "primary")}
 <h2>Tindak lanjut</h2>${
   reminders
     .slice(0, 8)
     .map((s) =>
       btn(
         "view",
         `<b>${esc(s.locationName)}</b><br>${due(s) <= day ? "Jatuh tempo · " : ""}${esc(followText(s))}`,
         s.id,
         "card",
       ),
     )
     .join("") || "<p>Belum ada jadwal.</p>"
 }
 <h2>Draft terbaru</h2>${
   drafts
     .slice(0, 4)
     .map((r) => visitCard(r))
     .join("") || "<p>Tidak ada draft tertunda.</p>"
 }`,
  );
}
function profile() {
  person = clone(db.profile);
  show(
    "Profil BD",
    `<p>${ready() ? "Identitas berlaku untuk kunjungan baru." : "Isi profil untuk mulai atau pulihkan cadangan."}</p>
 <article id="user">${fields({ name: "Nama BD *", code: "Kode BD *", role: "Jabatan", region: "Wilayah" }, person)}
 ${person.signature ? `<img data-local="${person.signature}" alt="Tanda tangan">${btn("clearSign", "Hapus gambar")}` : ""}
 <label>Gambar tanda tangan (opsional)<input type="file" id="signature" accept="image/*"></label>${btn("saveUser", "Simpan profil", "", "primary")}</article>
 <h2>Cadangan terenkripsi</h2><p>Terakhir diverifikasi di Android · ${esc(db.backupAt || "Belum ada")}</p>
 <p>Simpan salinan di luar HP setiap minggu dan sebelum memperbarui aplikasi. Jika frasa sandi hilang, data tidak bisa dipulihkan.</p>
 <label>Frasa sandi (minimal 10 karakter)<input id="pass" type="password" autocomplete="off"></label>
 ${ready() ? btn("backup", "Buat cadangan") : ""} ${btn("restore", "Pulihkan cadangan")}<div id="restoreOptions"></div>
 <div id="undo"></div><p>FP Field Report 1.0.3 · ${native ? "Android • SQLite" : "Pratinjau web • IndexedDB. Kamera, berbagi, verifikasi simpan dan pemilih Android hanya di APK."}</p>`,
  );
}
function historyPage() {
  show(
    "Riwayat",
    `<label>Cari lokasi, kota, PIC atau kegiatan<input name="search" type="search" value="${esc(filter.search)}"></label>
 <details><summary>Filter dan rekap</summary>${fields({ day: ["Tanggal", "date"] }, filter)}${select("activity", "Kegiatan", filter.activity, activities, "Semua")}${select("state", "Status", filter.state, ["Draft", "Final"], "Semua")}${select("period", "Rekap", filter.period, ["Harian", "Mingguan"], "Daftar")}${btn("reset", "Bersihkan filter")}</details><div id="items"></div>`,
  );
  draw();
}
function draw() {
  const match = (v) =>
    norm(
      [
        v.locationName,
        v.city,
        v.pic,
        ...(v.contacts || []).map((c) => c.name),
        ...(v.activities || []),
      ].join(" "),
    ).includes(norm(filter.search));
  if (screen === "locations") {
    $("#items").innerHTML =
      db.locations
        .filter(match)
        .map((l) =>
          btn(
            "new",
            `<b>${esc(l.locationName)}</b><br>${esc([l.category, l.city, ...(l.contacts || []).map((c) => c.name)].filter(Boolean).join(" · "))}`,
            l.locationId,
            "card",
          ),
        )
        .join("") || "<p>Belum ada lokasi yang cocok.</p>";
    return;
  }
  const day = filter.day || dateOnly();
  const monday = addDays(day, -((new Date(day + "T12:00").getDay() + 6) % 7));
  const recap = filter.period || filter.state === "Final";
  $("#items").innerHTML =
    db.visits
      .slice()
      .reverse()
      .filter((r) => {
        const v = recap ? latest(r) : r.draft || latest(r);
        if (
          !v ||
          !match(v) ||
          (filter.state === "Draft" && !r.draft) ||
          (filter.activity && !v.activities.includes(filter.activity))
        )
          return false;
        const d = v.start.slice(0, 10);
        return filter.period === "Mingguan"
          ? d >= monday && d <= addDays(monday, 6)
          : (!filter.period && !filter.day) || d === day;
      })
      .map((r) => visitCard(r, recap))
      .join("") || "<p>Belum ada kunjungan yang cocok.</p>";
}
function edit(keep = false, open) {
  const state = keep
    ? [...app.querySelectorAll("details[open]")].map((x) => x.dataset.section)
    : null;
  show("", visitPage(content(), db.locations), keep);
  if (state)
    for (const el of app.querySelectorAll("details"))
      el.open =
        state.includes(el.dataset.section) || el.dataset.section === open;
  if (dirty) status("Menyimpan…");
}
function preview(s, final) {
  show(
    final ? "Laporan final" : "Tinjau laporan",
    `<article><small>${final ? esc(s.reportNo) + " · R" + s.rev : "Belum difinalisasi"}</small><h2>${esc(s.locationName)}</h2>
 <p>${esc(s.user.name)} · ${esc(s.start.replace("T", " "))} · ${esc(s.duration ?? "—")} menit</p>
 <p>${esc(s.activities.join(" + "))}</p><p>${esc(outcome(s))}</p><b>${esc(followText(s))}</b>
 <p>${s.photos.filter((p) => p.include).length} foto · ${s.gates?.length || 0} jalur</p></article>
 ${
   final
     ? `${btn("pdf", "Lihat PDF internal", "", "primary")}${btn("pdf", "Lampiran Produksi", "tech", "full")}
 <label>Komentar Fix Jam<textarea id="comment" rows="6">${esc(comment(s))}</textarea></label>
 ${btn("copy", "Salin komentar")} ${btn("revise", row.draft ? "Lanjutkan revisi" : "Buat revisi")}
 <h2>Semua revisi</h2>${row.reports.map((r) => btn("version", "R" + r.rev, r.reportId)).join(" ")}`
     : btn("final", "Finalisasi laporan", "", "primary") +
       btn("back", "Perbaiki isian")
 }`,
  );
}

async function showPdf(tech) {
  const { pdf, filename } = await import("./reports/pdf.js");
  const { bytes, missing, pages } = await pdf(report, tech);
  if (
    missing.length &&
    !confirm(
      "Ada bukti hilang. Lanjutkan dengan catatan? Pilih Batal untuk membuat revisi.",
    )
  )
    return;
  const name = filename(report, tech);
  const staged = native ? await stageExport(name, [bytes]) : null;
  const firstPage = native
    ? await Files.previewPage({
        path: staged,
        index: 0,
        count: pages,
      })
    : null;
  const archive = db.archives.find(
    (a) => a.reportId === report.reportId && a.tech === tech,
  );
  if (!missing.length && !archive?.checked) {
    const path = "reports/" + uid() + ".pdf";
    await storeFile(path, bytes);
    const item = { path, tech, reportId: report.reportId, checked: true };
    const before = db.archives;
    db.archives = [...before.filter((a) => a !== archive), item];
    try {
      await save(db);
    } catch (e) {
      db.archives = before;
      throw e;
    }
    if (archive) await collect(db, { archives: [archive] });
  }
  prepared = { bytes, name, pages, tech, staged };
  screen = "pdf";
  show(
    "Pratinjau PDF",
    `<p>${esc(name)} · ${pages} halaman</p><div class="row">${btn("export", "Simpan sebagai")}${native ? btn("share", "Bagikan") : ""}${btn("back", "Kembali")}</div><section id="reader"><p>Memuat…</p></section>`,
  );
  if (native) return paint(1, firstPage);
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = (
    await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")
  ).default;
  prepared.doc = await pdfjs.getDocument({
    data: bytes.slice(),
    isEvalSupported: false,
  }).promise;
  await paint(1);
}
async function paint(n, rendered) {
  const label = "Halaman " + n + " dari " + prepared.pages;
  const controls = `<div class="row">${n > 1 ? btn("page", "←", n - 1) : ""}${n} / ${prepared.pages}${n < prepared.pages ? btn("page", "→", n + 1) : ""}</div>`;
  if (native) {
    const { png } =
      rendered ||
      (await Files.previewPage({
        path: prepared.staged,
        index: n - 1,
        count: prepared.pages,
      }));
    const img = new Image();
    img.alt = label;
    img.src = "data:image/png;base64," + png;
    await img.decode();
    img.onclick = () => img.classList.toggle("large");
    $("#reader").innerHTML = controls;
    $("#reader").prepend(img);
    return;
  }
  const page = await prepared.doc.getPage(n);
  const vp = page.getViewport({ scale: 1.55 });
  $("#reader").innerHTML = `<canvas aria-label="${label}"></canvas>${controls}`;
  const canvas = $("canvas");
  canvas.width = vp.width;
  canvas.height = vp.height;
  await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp })
    .promise;
  canvas.onclick = () => canvas.classList.toggle("large");
}
function go(next) {
  screen = next;
  if (next === "home") home();
  if (next === "profile") {
    profile();
    load("previous")
      .then((x) => {
        if (x && $("#undo"))
          $("#undo").innerHTML = btn("undo", "Kembali ke salinan lokal");
      })
      .catch(fail);
  }
  if (next === "history") historyPage();
  if (next === "locations") {
    show(
      "Lokasi",
      `<input type="search" name="search" placeholder="Cari lokasi, kota, PIC"><p>Pilih lokasi untuk memulai kunjungan baru.</p>${btn("new", "＋ Lokasi baru")}<div id="items"></div>`,
    );
    draw();
  }
  if (next === "edit") edit();
  if (next === "result") preview(report, true);
}
function handleInput(e) {
  const el = e.target,
    k = el.name;
  if (!k) return;
  if (["locations", "history"].includes(screen)) {
    filter[k] = el.value;
    draw();
    return;
  }
  if (screen !== "edit") return;
  const v = content();
  if (k === "reuse") {
    const loc = db.locations.find((l) => l.locationId === el.value);
    Object.assign(v, stable(loc || { locationId: uid() }));
    changed();
    edit(true);
    return;
  }
  const [group, rid, sub] = k.split(".");
  const target = rid ? v[group].find((r) => r.id === rid) : v;
  const key = sub || k;
  const prior = target[key];
  const caret = el.selectionStart;
  target[key] = el.hasAttribute("data-multi")
    ? [...app.querySelectorAll('[name="' + k + '"]:checked')].map(
        (c) => c.value,
      )
    : el.type === "checkbox"
      ? el.checked
      : el.value;
  if (k === "expiryType") delete v.expiry;
  if (
    k === "start" &&
    v.scheduleType === "Usulan" &&
    prior &&
    el.value &&
    v.due === addDays(prior, 7)
  )
    v.due = addDays(el.value, 7);
  if (k === "start" || k === "end") {
    v.source = "Manual";
    v.gps = { status: "Dilewati" };
    delete v.zone;
    $("#gps-state").textContent = "Waktu manual · GPS dilewati";
    const button = $("[data-a=gps]");
    if (button) button.remove();
  }
  if (k === "followType" && v.followType === "Ada" && !v.due && v.start) {
    v.due = addDays(v.start, 7);
    v.scheduleType = "Usulan";
    v.owner ||= v.user.name;
  }
  changed();
  $("progress").value = [
    v.locationName,
    v.category,
    v.activities.length,
    v.result,
    v.followType,
  ].filter(Boolean).length;
  if (
    el.type === "checkbox" ||
    el.tagName === "SELECT" ||
    (["cost", "revenue"].includes(k) &&
      (!prior !== !el.value ||
        !Number.isFinite(Number(prior)) ||
        !Number.isFinite(Number(el.value))))
  ) {
    edit(true);
    const next = app.querySelector(
      '[name="' +
        k +
        '"]' +
        (el.type === "checkbox"
          ? '[value="' + CSS.escape(el.value) + '"]'
          : ""),
    );
    next?.focus({ preventScroll: true });
    if (caret != null && next?.type === "text")
      next.setSelectionRange(caret, caret);
  }
  if (["locationName", "city"].includes(k))
    $("#duplicates").innerHTML = db.locations.some(
      (l) =>
        l.locationId !== v.locationId &&
        norm(v.locationName) === norm(l.locationName) &&
        norm(v.city) === norm(l.city),
    )
      ? "<aside>Kemungkinan duplikat. Pilih lokasi tersimpan atau lanjutkan sebagai cabang.</aside>"
      : "";
}
async function run(action, id) {
  const v = content();
  if (
    screen === "pdf" &&
    ["profile", "home", "locations", "history", "new"].includes(action)
  ) {
    prepared?.doc?.destroy();
    prepared = null;
  }
  if (dirty) await flush();
  if (["profile", "locations", "home", "history"].includes(action)) {
    filter = {};
    row = null;
    return go(action);
  }
  switch (action) {
    case "saveUser": {
      for (const x of $("#user").querySelectorAll("[name]"))
        person[x.name] = x.value.trim();
      if (!person.name || !/^[A-Za-z0-9_-]{1,16}$/.test(person.code))
        throw Error("Isi nama dan kode BD (huruf, angka, - atau _).");
      const file = $("#signature").files[0];
      if (file) person.signature = await compress(file, true);
      const next = clone(db);
      next.profile = person;
      for (const item of next.visits)
        if (item.draft && (!item.draft.user.name || !item.draft.user.code))
          item.draft.user = clone(person);
      await commit(next);
      row = null;
      return go("home");
    }
    case "clearSign":
      delete person.signature;
      $("#user img")?.remove();
      $("[data-a=clearSign]").remove();
      return;
    case "new": {
      const entry = create(
        db.profile,
        db.locations.find((l) => l.locationId === id),
      );
      const next = clone(db);
      next.visits.push(entry);
      await commit(next);
      row = entry;
      return go("edit");
    }
    case "edit":
      row = db.visits.find((r) => r.id === id);
      return go("edit");
    case "view":
      row = db.visits.find((r) => r.id === id);
      report = latest(row);
      return go("result");
    case "version":
      report = row.reports.find((r) => r.reportId === id);
      return go("result");
    case "revise":
      if (!row.draft) {
        row.draft = clone(report);
        changed();
        await flush();
      }
      return go("edit");
    case "delete": {
      if (!confirm("Hapus kunjungan termasuk semua revisi?")) return;
      const next = clone(db),
        removed = next.visits.find((r) => r.id === id);
      next.visits = next.visits.filter((r) => r.id !== id);
      next.archives = next.archives.filter(
        (a) => !removed.reports.some((s) => s.reportId === a.reportId),
      );
      await commit(next);
      draw();
      return;
    }
    case "reset":
      filter = {};
      return historyPage();
    case "add":
      (v[id] ??= []).push({ id: uid() });
      break;
    case "remove": {
      const [g, key] = id.split(".");
      if (!confirm("Hapus dari draft ini?")) return;
      const old = clone(db);
      v[g] = v[g].filter((x) => x.id !== key);
      for (const x of [
        ...v.photos,
        ...(v.existing || []),
        ...(v.proposed || []),
      ]) {
        if (x.gateId === key) delete x.gateId;
        if (x.equipmentId === key) delete x.equipmentId;
      }
      if (v.pendingGate === key) delete v.pendingGate;
      changed();
      await flush();
      await collect(db, old);
      return edit(true);
    }
    case "up":
    case "down": {
      const i = v.photos.findIndex((p) => p.id === id);
      v.photos.splice(
        i + (action === "up" ? -1 : 1),
        0,
        ...v.photos.splice(i, 1),
      );
      break;
    }
    case "zoom":
      $("#zoom img").src = "data:image/jpeg;base64," + b64(await read(id));
      $("#zoom").showModal();
      return;
    case "purpose":
      v.purpose = v.activities.join(", ");
      break;
    case "suggest":
      v.due = addDays(v.start, 7);
      v.scheduleType = "Usulan";
      break;
    case "end":
      v.end = local();
      break;
    case "gps":
      v.gps = await gps();
      if (v.gps.status !== "Berhasil")
        toast(v.gps.status + ". Coba lagi atau lewati GPS.");
      break;
    case "skip":
      v.gps = { status: "Dilewati" };
      break;
    case "photo": {
      const ctx = {
        visitId: v.id,
        id: uid(),
        origin: id,
        gateId: v.activities.includes("Site survey") ? v.pendingGate || "" : "",
      };
      if (!native)
        return pick("image/*", async (file) => {
          await importPhoto(v, ctx, file);
          changed();
          await flush();
          edit(true);
        });
      db.pending = ctx;
      await save(db);
      try {
        await importPhoto(v, ctx, await camera(id));
      } finally {
        delete db.pending;
        changed();
        await flush();
      }
      break;
    }
    case "review": {
      if (!v.end && v.source !== "Manual") {
        v.end = local();
        changed();
        await flush();
      }
      const errors = {},
        s = snapshot(v, errors);
      if (Object.keys(errors).length) {
        $("#errors").innerHTML = Object.entries(errors)
          .map(([k, m]) => btn("jump", esc(m), k, "danger"))
          .join("");
        $("#errors").scrollIntoView({ block: "center" });
        return;
      }
      screen = "review";
      return preview(s, false);
    }
    case "jump": {
      if (id === "user") return go("profile");
      const input = app.querySelector('[name="' + id + '"]');
      if (input) {
        input.closest("details").open = true;
        input.focus();
        input.scrollIntoView({ block: "center" });
      }
      return;
    }
    case "final": {
      if (screen !== "review" || !v) return;
      const next = clone(db);
      report = finalise(next, row.id);
      await commit(next);
      row = next.visits.find((r) => r.id === row.id);
      return go("result");
    }
    case "pdf":
      return showPdf(id === "tech");
    case "page":
      return paint(Number(id));
    case "export":
    case "share": {
      const done = await output(
        prepared.name,
        [prepared.bytes],
        action === "share",
        prepared.staged,
      );
      if (action === "export")
        toast(
          done ? "PDF tersimpan dan terverifikasi" : "Periksa unduhan browser",
        );
      return;
    }
    case "copy":
      await copyText($("#comment").value);
      toast("Komentar disalin");
      return;
    case "backup": {
      const verified = await output(
        "FP-" + dateOnly() + ".fpb",
        pack(db, $("#pass").value),
      );
      $("#pass").value = "";
      if (verified) {
        db.backupAt = local().replace("T", " ");
        await save(db);
        go("profile");
      }
      toast(verified ? "Cadangan terverifikasi" : "Periksa unduhan browser");
      return;
    }
    case "restore": {
      const pass = $("#pass").value;
      const receive = async (file) => {
        const result = await unpack(file, pass);
        restore = result;
        $("#pass").value = "";
        const { incoming: s } = result;
        $("#restoreOptions").innerHTML =
          `<aside>${esc(s.profile.name)} · ${s.visits.length} kunjungan · ${s.locations.length} lokasi · ${result.manifest.files.length} berkas</aside>${btn("merge", "Gabungkan")} ${btn("replace", "Ganti data", "", "danger")}`;
      };
      if (!native) return pick(".fpb", receive);
      return receive(await openBackup());
    }
    case "merge":
    case "replace": {
      const { incoming, install } = restore;
      const { result, conflicts } = merge(db, incoming);
      const replace = action === "replace";
      if (
        !confirm(
          replace
            ? "Ganti seluruh data aktif? Salinan lokal akan disimpan."
            : "Pertahankan profil aktif dan gabungkan kunjungan. " +
                conflicts.length +
                " konflik UUID akan memakai versi lokal. Lanjutkan?",
        )
      )
        return;
      const next = validate(replace ? incoming : result);
      await install();
      await commit(next, true);
      restore = null;
      row = null;
      go(ready() ? "home" : "profile");
      toast("Pemulihan selesai");
      return;
    }
    case "undo": {
      const previous = await load("previous");
      if (previous && confirm("Kembali ke data sebelum pemulihan terakhir?")) {
        await commit(previous, true);
        location.reload();
      }
      return;
    }
    case "back":
      if ($("#zoom").open) {
        $("#zoom").close();
        return;
      }
      if (screen === "pdf") {
        prepared.doc?.destroy();
        prepared = null;
        return go("result");
      }
      if (screen === "review") return go("edit");
      if (screen === "home" || !ready()) {
        if (native) await App.minimizeApp();
        return;
      }
      if (screen === "edit" && v?.reportId && latest(row)) {
        report = latest(row);
        return go("result");
      }
      row = null;
      return go("home");
    default:
      return;
  }
  changed();
  await flush();
  edit(true);
}
function pick(accept, callback) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.onchange = () => {
    if (input.files[0]) guard(() => callback(input.files[0]));
  };
  input.click();
}
async function guard(work) {
  if (busy) return;
  busy = true;
  app.inert = true;
  const slow = setTimeout(() => ($("#loader").hidden = false), 350);
  try {
    await work();
  } catch (e) {
    fail(e);
  } finally {
    clearTimeout(slow);
    $("#loader").hidden = true;
    busy = false;
    app.inert = false;
  }
}
app.addEventListener("input", handleInput);
app.addEventListener("click", (e) => {
  const el = e.target.closest("button[data-a]");
  if (!el) return;
  guard(() => run(el.dataset.a, el.dataset.id));
});
app.addEventListener(
  "toggle",
  (e) => {
    if (e.target.tagName === "DETAILS" && dirty) flush().catch(fail);
  },
  true,
);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flush().catch(fail);
});
let initialized = false,
  restored;
async function recover(result) {
  if (result.pluginId !== "Camera") return;
  if (!initialized) {
    restored = result;
    return;
  }
  const ctx = db.pending;
  if (!ctx) return;
  row = db.visits.find((r) => r.id === ctx.visitId);
  if (!content()) return;
  go("edit");
  if (result.success) await importPhoto(content(), ctx, result.data);
  delete db.pending;
  changed();
  await flush();
  edit(true);
}
async function boot() {
  if (native) {
    await App.addListener("appRestoredResult", (r) => recover(r).catch(fail));
    await App.addListener("appStateChange", (s) => {
      if (!s.isActive) flush().catch(fail);
    });
    await App.addListener("backButton", () => guard(() => run("back")));
  }
  db = await init();
  initialized = true;
  go(ready() ? "home" : "profile");
  if (restored) await recover(restored);
  else if (db.pending) {
    row = db.visits.find((r) => r.id === db.pending.visitId);
    if (content()) {
      go("edit");
      toast("Draft dipulihkan. Periksa foto terakhir.");
    }
  }
}
boot().catch(() => {
  app.innerHTML =
    '<main><h1>Data lokal tidak dapat dibuka</h1><p>Jangan hapus aplikasi. Periksa ruang kosong lalu coba lagi.</p><button id="retry">Coba lagi</button> ' +
    btn("undo", "Pulihkan salinan lokal") +
    "</main>";
  $("#retry").onclick = () => location.reload();
});
