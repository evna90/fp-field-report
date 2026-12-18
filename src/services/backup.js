import { sha, paths, read, storeFile, safePath } from "../database/store.js";
import { clone } from "../domain/visit.js";
import { activities } from "../config/fields.js";
const enc = new TextEncoder(),
  dec = new TextDecoder("utf-8", { fatal: true });
const bytes = (obj) => enc.encode(JSON.stringify(obj));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
function check(ok) {
  if (!ok)
    throw Error("Cadangan rusak, terlalu besar, atau versi tidak didukung");
}
const uint = (n) => {
  const arr = new Uint8Array(4);
  new DataView(arr.buffer).setUint32(0, n);
  return arr;
};
async function cipher(pass, header) {
  if (pass.length < 10)
    throw Error("Gunakan minimal 10 karakter. Simpan frasa sandi terpisah.");
  const secret = await crypto.subtle.importKey(
    "raw",
    enc.encode(pass),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: header.slice(4, 20),
      iterations: 600000,
    },
    secret,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  let seq = 0;
  return async (operation, input) =>
    new Uint8Array(
      await crypto.subtle[operation](
        {
          name: "AES-GCM",
          iv: Uint8Array.of(...header.slice(20), ...uint(seq++)),
          additionalData: header,
        },
        key,
        input,
      ),
    );
}
export async function* pack(state, pass, get = read) {
  const header = Uint8Array.of(...enc.encode("FPB2"), ...random(24)),
    crypt = await cipher(pass, header);
  const data = bytes(state),
    names = ["data.json", ...paths(state)];
  const files = [];
  let size = 0;
  for (const path of names) {
    const buf = path === "data.json" ? data : await get(path);
    size += buf.length;
    check(buf.length <= 32 * 1024 * 1024 && size < 510 * 1024 * 1024);
    files.push({ path, size: buf.length, sha256: await sha(buf) });
  }
  const manifest = bytes({
    format: 2,
    schema: 2,
    created: new Date().toISOString(),
    count: state.visits.length,
    locations: state.locations.length,
    size,
    files,
  });
  yield header;
  for (const name of ["manifest.json", ...names]) {
    const raw =
      name === "manifest.json"
        ? manifest
        : name === "data.json"
          ? data
          : await get(name);
    const payload = await crypt("encrypt", raw);
    yield uint(payload.length);
    yield payload;
  }
}
const validId = (x) =>
  typeof x === "string" &&
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
function ids(list, key = "id") {
  check(
    Array.isArray(list) &&
      list.every((x) => validId(x[key])) &&
      new Set(list.map((x) => x[key])).size === list.length,
  );
}
export function validate(s) {
  check(
    s.schema === 2 &&
      validId(s.profile.id) &&
      Array.isArray(s.archives) &&
      s.counters &&
      typeof s.counters === "object",
  );
  ids(s.visits);
  ids(s.locations, "locationId");
  check(
    typeof s.profile.name === "string" && typeof s.profile.code === "string",
  );
  for (const [key, value] of Object.entries(s.counters))
    check(
      key.startsWith("FP-BD-") && Number.isSafeInteger(value) && value >= 0,
    );
  if (s.pending)
    check(
      validId(s.pending.id) &&
        s.visits.some((x) => x.id === s.pending.visitId && x.draft),
    );
  for (const l of s.locations) ids(l.contacts || []);
  const reportIds = new Set();
  for (const row of s.visits) {
    check(Array.isArray(row.reports) && (row.draft || row.reports.length));
    for (const [i, v] of [...row.reports, row.draft]
      .filter(Boolean)
      .entries()) {
      check(
        typeof v.start === "string" &&
          ((!v.start && v === row.draft) ||
            Number.isFinite(Date.parse(v.start))) &&
          Array.isArray(v.photos),
      );
      check(["Manual", "Otomatis", "Impor v1"].includes(v.source));
      if (v.gps?.status === "Berhasil")
        check(Number.isFinite(v.gps.lat) && Number.isFinite(v.gps.lng));
      check(
        v.id === row.id &&
          validId(v.locationId) &&
          validId(v.user.id) &&
          Array.isArray(v.activities) &&
          v.activities.every((a) => activities.includes(a)),
      );
      if (i < row.reports.length) {
        check(
          v.rev === i + 1 &&
            validId(v.reportId) &&
            !reportIds.has(v.reportId) &&
            typeof v.reportNo === "string",
        );
        reportIds.add(v.reportId);
      }
      for (const k of [
        "photos",
        "contacts",
        "gates",
        "vehicles",
        "existing",
        "proposed",
      ])
        ids(v[k] || []);
      for (const p of [
        ...v.photos,
        ...(v.existing || []),
        ...(v.proposed || []),
      ]) {
        check(!p.gateId || v.gates?.some((g) => g.id === p.gateId));
        check(
          !p.equipmentId ||
            [...(v.existing || []), ...(v.proposed || [])].some(
              (d) => d.id === p.equipmentId,
            ),
        );
      }
      for (const p of v.photos)
        check(p.path?.startsWith("photos/") && p.thumb?.startsWith("photos/"));
    }
  }
  for (const a of s.archives)
    check(reportIds.has(a.reportId) && a.path.startsWith("reports/"));
  paths(s);
  return s;
}
export async function unpack(file, pass) {
  check(file.size <= 512 * 1024 * 1024);
  let pos = 0;
  async function take(n) {
    check(n > 0 && pos + n <= file.size);
    const arr = new Uint8Array(await file.slice(pos, pos + n).arrayBuffer());
    pos += n;
    check(arr.length === n);
    return arr;
  }
  const header = await take(28);
  check(dec.decode(header.slice(0, 4)) === "FPB2");
  const crypt = await cipher(pass, header);
  async function next() {
    const n = new DataView((await take(4)).buffer).getUint32(0);
    check(n <= 32 * 1024 * 1024 + 16);
    try {
      return await crypt("decrypt", await take(n));
    } catch {
      throw Error("Frasa sandi salah atau cadangan rusak");
    }
  }
  const manifest = JSON.parse(dec.decode(await next()));
  check(
    manifest.format === 2 &&
      manifest.schema === 2 &&
      manifest.files[0].path === "data.json" &&
      manifest.files.length <= 50000,
  );
  let incoming,
    total = 0,
    names;
  for (const [i, meta] of manifest.files.entries()) {
    const buf = await next();
    total += buf.length;
    check(buf.length === meta.size && (await sha(buf)) === meta.sha256);
    if (!i) {
      incoming = validate(JSON.parse(dec.decode(buf)));
      names = paths(incoming);
      check(
        names.length + 1 === manifest.files.length &&
          incoming.visits.length === manifest.count &&
          manifest.locations === incoming.locations.length,
      );
    } else {
      check(meta.path === names[i - 1] && safePath(meta.path));
      check(
        meta.path.endsWith(".pdf")
          ? dec.decode(buf.slice(0, 5)) === "%PDF-"
          : buf[0] === 255 &&
              buf[1] === 216 &&
              buf[buf.length - 1] === 217 &&
              buf[buf.length - 2] === 255,
      );
    }
  }
  check(total === manifest.size && pos === file.size);
  // Re-read authenticated frames on demand without retaining the media in memory.
  return {
    incoming,
    manifest,
    async install(get = read, put = storeFile) {
      pos = 28;
      const decrypt = await cipher(pass, header);
      for (const [i, meta] of [null, ...manifest.files].entries()) {
        const n = new DataView((await take(4)).buffer).getUint32(0);
        const buf = await decrypt("decrypt", await take(n));
        if (i < 2) continue;
        let current;
        try {
          current = await get(meta.path);
        } catch (e) {
          if (!/tidak tersedia|not exist|not found|ENOENT/i.test(e.message))
            throw e;
        }
        if (current) {
          if ((await sha(current)) !== meta.sha256)
            throw Error("Konflik berkas media. Data aktif dipertahankan.");
        } else await put(meta.path, buf);
      }
    },
  };
}
export function merge(base, backup) {
  const result = clone(base);
  if (!result.profile.name) result.profile = backup.profile;
  const conflicts = [];
  for (const [type, key] of [
    ["locations", "locationId"],
    ["visits", "id"],
    ["archives", "path"],
  ]) {
    for (const incoming of backup[type]) {
      const item = result[type].find((x) => x[key] === incoming[key]);
      if (
        type === "archives" &&
        !result.visits.some((r) =>
          r.reports.some((x) => x.reportId === incoming.reportId),
        )
      )
        continue;
      if (!item) result[type].push(incoming);
      else if (JSON.stringify(item) !== JSON.stringify(incoming))
        conflicts.push(incoming[key]);
    }
  }
  for (const [k, v] of Object.entries(backup.counters))
    result.counters[k] = Math.max(result.counters[k] || 0, v);
  return { result, conflicts };
}
