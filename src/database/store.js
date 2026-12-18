import { Capacitor, registerPlugin } from "@capacitor/core";
import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { openDB } from "idb";
import { blank, migrate, clone } from "../domain/visit.js";
import { schema, writes } from "./schema.js";
export const native = Capacitor.isNativePlatform(),
  Files = registerPlugin("Documents");
let db,
  web,
  queue = Promise.resolve();
export const from64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export function b64(arr) {
  let s = "";
  for (let i = 0; i < arr.length; i += 16384)
    s += String.fromCharCode(...arr.subarray(i, i + 16384));
  return btoa(s);
}
export const sha = async (bytes) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
export function safePath(p) {
  return (
    /^(photos|signatures|reports)\/[a-f\d-]{36}\.(jpeg|pdf)$/.test(p) &&
    p.startsWith("reports/") === p.endsWith(".pdf")
  );
}
function file(path) {
  if (!safePath(path)) throw Error("Nama media ditolak");
  return { directory: Directory.Data, path };
}
export async function read(path) {
  const opts = file(path);
  const data = native
    ? from64((await Filesystem.readFile(opts)).data)
    : await web.get("files", path);
  if (!data?.length) throw Error("Berkas tidak tersedia");
  return data;
}
export async function storeFile(path, bytes) {
  const opts = file(path);
  if (native)
    await Filesystem.writeFile({ ...opts, recursive: true, data: b64(bytes) });
  else await web.put("files", bytes, path);
  if ((await sha(await read(path))) !== (await sha(bytes)))
    throw Error("Verifikasi berkas gagal");
}
export function save(state, recovery = false) {
  const copy = clone(state);
  const job = queue.then(async () => {
    if (native) await db.executeSet(writes(copy, recovery), true);
    else {
      const tx = web.transaction("app", "readwrite");
      if (recovery)
        await tx.store.put(await tx.store.get("active"), "previous");
      await tx.store.put(copy, "active");
      await tx.done;
    }
  });
  queue = job.catch(() => {});
  return job;
}
export async function load(slot = "active") {
  if (!native) return web.get("app", slot);
  const res = await db.query(
    "SELECT doc FROM generation WHERE slot=? ORDER BY part",
    [slot],
  );
  if (res.values?.length)
    return JSON.parse(res.values.map((x) => x.doc).join(""));
}
export async function init() {
  if (native) {
    const sqlite = new SQLiteConnection(CapacitorSQLite);
    await sqlite.checkConnectionsConsistency();
    db = await sqlite.createConnection(
      "fieldreport",
      false,
      "no-encryption",
      1,
      false,
    );
    await db.open();
    await db.execute("PRAGMA foreign_keys=ON;", false);
    await db.execute(schema.join(";\n") + ";");
  } else
    web = await openDB("fp-field-report", 1, {
      upgrade(store) {
        store.createObjectStore("app");
        store.createObjectStore("files");
      },
    });
  const state = await load();
  if (state) {
    if (state.schema !== 2) throw Error("Versi database belum didukung");
    localStorage.setItem("fp-initialized", "1");
    return state;
  }
  if (localStorage.getItem("fp-initialized"))
    throw Error("Data aktif tidak ditemukan. Periksa cadangan.");
  const old = localStorage.getItem("fp-field-report-v1");
  const fresh = old ? migrate(JSON.parse(old)) : blank();
  for (const row of fresh.visits)
    for (const v of [...row.reports, row.draft].filter(Boolean))
      for (const photo of v.photos) {
        if (photo.data) {
          const { compress } = await import("../services/device.js");
          const media = await compress(await (await fetch(photo.data)).blob());
          delete photo.data;
          Object.assign(photo, media, { include: true, origin: "Impor v1" });
        }
      }
  await save(fresh);
  localStorage.setItem("fp-initialized", "1");
  if (old) localStorage.removeItem("fp-field-report-v1");
  return fresh;
}
export function paths(state) {
  const found = new Set();
  function visit(obj) {
    if (obj && typeof obj === "object")
      for (const [k, v] of Object.entries(obj)) {
        if (["signature", "path", "thumb"].includes(k) && v) {
          if (!safePath(v)) throw Error("Path tidak sah");
          found.add(v);
        } else if (typeof v === "object") visit(v);
      }
  }
  visit(state);
  return [...found].sort();
}
export async function collect(state, old) {
  const keep = new Set([...paths(state), ...paths(await load("previous"))]);
  for (const path of paths(old))
    if (!keep.has(path)) {
      try {
        if (native) await Filesystem.deleteFile(file(path));
        else await web.delete("files", path);
      } catch {
        /* keep an orphan on I/O failure */
      }
    }
}
