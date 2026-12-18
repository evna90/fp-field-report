import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { blank, create, finalise, uid } from "../src/domain/visit.js";
import { pdf } from "../src/reports/pdf.js";
import jpeg from "jpeg-js";
function photo(i) {
  const width = i % 2 ? 960 : 540,
    height = i % 2 ? 540 : 960;
  const data = Buffer.alloc(4 * width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const d = Math.hypot(x - width / 2, y - height / 2);
      const line = Math.abs(d - 160) < 6 || x % 80 < 3 || y % 80 < 3;
      data[p] = line ? 255 : 30 + i * 2;
      data[p + 1] = line ? 212 : 60 + (x % 60);
      data[p + 2] = line ? 100 : 70 + (y % 70);
      data[p + 3] = 255;
    }
  return jpeg.encode({ data, width, height }, 80).data;
}
test("T02 T10 T18 • PDF singkat, 5 dan 30 foto, lampiran Produksi", async (t) => {
  const font = await readFile("public/brand/OpenSans-Regular.ttf");
  const db = blank();
  Object.assign(db.profile, { name: "BD Contoh", code: "SIM" });
  const row = create(db.profile);
  db.visits.push(row);
  const basic = {
    start: "2026-12-17T10:00",
    end: "2026-12-17T10:35",
    locationName: "Lokasi Demo",
    category: "Hotel",
    followType: "Ada",
    due: "2026-12-18",
    follow: "Hubungi bagian umum",
    owner: "BD Contoh",
    result: "Tidak bertemu",
    reason: "PIC tidak ada",
  };
  Object.assign(row.draft, basic);
  const short = finalise(db, row.id);
  const media = new Map();
  const get = async (k) => media.get(k);
  await mkdir("docs/samples", { recursive: true });
  async function run(name, v, tech = false) {
    const start = performance.now();
    const result = await pdf(v, tech, get, font);
    t.diagnostic(
      name +
        " • " +
        result.pages +
        " hlm • " +
        result.bytes.length +
        " byte • " +
        Math.round(performance.now() - start) +
        " ms",
    );
    assert.deepEqual(result.missing, []);
    assert.equal(Buffer.from(result.bytes.slice(0, 5)).toString(), "%PDF-");
    await writeFile("docs/samples/" + name + ".pdf", result.bytes);
    return result.pages;
  }
  assert.equal(await run("Ringkas", short), 1);
  const survey = create(db.profile);
  db.visits.push(survey);
  const gates = Array.from({ length: 55 }, (_, i) => ({
    id: uid(),
    name: "Akses " + (i + 1),
    direction: "Dua arah",
    width: "3,50",
    surface: "Beton",
    drain: "Drainase di sisi timur",
    point: "Titik pemasangan perlu verifikasi teknisi",
  }));
  Object.assign(survey.draft, basic, {
    activities: ["Meeting", "Site survey", "Presentasi"],
    gates,
    surveyType: "Parsial",
    surveyIncomplete: "Area ruang server",
    result: "Bertemu",
    pic: "Kontak Simulasi",
    notes: "Perlu pengecekan teknis",
    rating: "DATA INTERNAL SIMULASI",
    revenue: "987654321",
    revenuePeriod: "Bulanan",
    revenueSource: "Observasi",
    revenueStatus: "Estimasi",
    power: "Ada",
    network: "Belum diperiksa",
    photos: gates.slice(0, 30).map((g, i) => {
      const path = "photos/" + uid() + ".jpeg";
      media.set(path, photo(i));
      return {
        id: uid(),
        path,
        include: true,
        technical: i === 0,
        category: "Masuk",
        origin: "Galeri",
        gateId: g.id,
        caption:
          "Pola sintetis " +
          (i + 1) +
          " — " +
          "Cek dimensi, lebar dan titik masuk. ".repeat(3),
      };
    }),
  });
  const v = finalise(db, survey.id);
  assert.ok((await run("Survei", v)) > 10);
  await run("Produksi", v, true);
  await run("Lima-foto", {
    ...v,
    gates: gates.slice(0, 5),
    photos: v.photos.slice(0, 5),
  });
  const missing = await pdf(
    { ...v, photos: v.photos.slice(0, 1) },
    false,
    async () => {
      throw Error("hilang");
    },
    font,
  );
  assert.equal(missing.missing.length, 1);
});
