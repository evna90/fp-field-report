import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
let browser;
const apk =
  process.env.APK || "android/app/build/outputs/apk/debug/app-debug.apk";
before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
});
after(() => browser.close());
async function open(t, width = 360) {
  const ctx = await browser.newContext({
    offline: true,
    viewport: { width, height: 760 },
    timezoneId: "Asia/Jakarta",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const errors = [];
  const p = await ctx.newPage();
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => d.accept());
  await p.route("**/*", async (r) => {
    const url = new URL(r.request().url());
    if (url.origin !== "https://localhost") {
      errors.push(url.origin);
      return r.abort();
    }
    const name = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (name === "favicon.ico") return r.fulfill({ status: 204 });
    const body = execFileSync("unzip", ["-p", apk, "assets/public/" + name], {
      maxBuffer: 5000000,
    });
    assert.deepEqual(body, await readFile("dist/" + name));
    return r.fulfill({
      body,
      contentType: {
        html: "text/html",
        js: "text/javascript",
        mjs: "text/javascript",
        css: "text/css",
        ttf: "font/ttf",
      }[name.split(".").at(-1)],
    });
  });
  t.after(async () => {
    await ctx.close();
    assert.deepEqual(errors, []);
  });
  await p.goto("https://localhost/");
  await p.waitForSelector("#user");
  const input = (k) => p.locator('[name="' + k + '"]').first();
  const act = async (a) => {
    await p
      .locator('[data-a="' + a + '"]')
      .first()
      .click();
    await p.waitForFunction(() => !document.querySelector("#app").inert);
  };
  const start = async () => {
    await input("name").fill("BD Contoh");
    await input("code").fill("BD01");
    await act("saveUser");
    await act("new");
  };
  return { p, act, input, start };
}
test("T01 T02 T12 T19 T20 • offline, autosave, revisi, PDF dan salin", async (t) => {
  const { p, act, input, start } = await open(t, 320);
  await start();
  await act("review");
  assert.match(await p.innerText("#errors"), /lokasi/);
  await input("locationName").pressSequentially("Demo");
  await input("category").selectOption("Hotel");
  await input("result").selectOption("Tidak bertemu");
  await input("reason").selectOption("Lokasi tutup");
  await input("followType").selectOption("Tidak ada");
  await act("home");
  await p.reload();
  await act("edit");
  assert.equal(await input("locationName").inputValue(), "Demo");
  await act("review");
  await p.evaluate(() => {
    const b = document.querySelector("[data-a=final]");
    b.click();
    b.click();
  });
  await p.waitForSelector("#comment");
  assert.match(await p.inputValue("#comment"), /Lokasi tutup/);
  await p.fill("#comment", "Teks uji");
  await act("copy");
  assert.equal(
    await p.evaluate(() => navigator.clipboard.readText()),
    "Teks uji",
  );
  await act("pdf");
  await p.waitForSelector("canvas");
  const down = p.waitForEvent("download");
  await act("export");
  const data = await readFile(await (await down).path());
  assert.equal(data.subarray(0, 5).toString(), "%PDF-");
  const txt = execFileSync("pdftotext", ["-layout", "-", "-"], {
    input: data,
    encoding: "utf8",
  });
  assert.match(txt, /Lokasi tutup/);
  assert.match(txt, /Demo/);
  assert.match(txt, /BD Contoh/);
  await act("back");
  await act("revise");
  await input("notes").fill("revisi kedua");
  await act("review");
  await act("final");
  assert.equal(await p.locator("[data-a=version]").count(), 2);
  await act("version");
  assert.doesNotMatch(await p.inputValue("#comment"), /revisi kedua/);
  await act("locations");
  assert.equal(await p.locator("#items button").count(), 1);
  await act("new");
  assert.equal(await input("notes").inputValue(), "");
});
test("T03 T04 T07 T22 • tiga kegiatan, perumahan, foto dan tampilan sempit", async (t) => {
  const { p, act, input, start } = await open(t, 320);
  await start();
  await input("category").selectOption("Perumahan");
  await input("result").selectOption("Bertemu");
  for (const name of ["Meeting", "Site survey", "Presentasi"])
    await p.locator('[value="' + name + '"]').check();
  assert.equal(await p.locator("[name=pic]").count(), 1);
  await p.locator("summary").filter({ hasText: "Operasional" }).click();
  await input("free").selectOption("Ya");
  assert.equal(await p.locator("[name=revenue]").count(), 0);
  await p.locator("summary").filter({ hasText: "Akses fisik" }).click();
  await p.locator("[data-a=add][data-id=gates]").click();
  await p.locator('[name^="gates."][name$=".name"]').fill("Pintu A");
  await p.locator("summary").filter({ hasText: "Dokumentasi" }).click();
  const chooser = p.waitForEvent("filechooser");
  await act("photo");
  await (
    await chooser
  ).setFiles("android/app/src/main/res/mipmap-hdpi/ic_launcher.png");
  await p.waitForSelector("[data-a=zoom] img[src]");
  await p.locator('[value="Site survey"]').uncheck();
  assert.equal(await p.locator("[name=free]").count(), 0);
  await p.evaluate(() => {
    document.documentElement.style.fontSize = "21px";
    document.querySelectorAll("details").forEach((x) => (x.open = true));
  });
  for (const width of [320, 360, 390, 430]) {
    await p.setViewportSize({ width, height: 480 });
    assert.equal(
      await p.evaluate(() => document.body.scrollWidth <= innerWidth),
      true,
    );
  }
  await act("home");
  await p.reload();
  await act("edit");
  assert.equal(await p.locator("[data-a=zoom]").count(), 1);
});
test("T14 T15 T21 • pulihkan cadangan dan salinan lokal", async (t) => {
  const { p, act, start, input } = await open(t);
  await start();
  await input("locationName").fill("Demo");
  await act("profile");
  const pass = "frasa sintetis";
  await p.fill("#pass", pass);
  const download = p.waitForEvent("download");
  await act("backup");
  const path = await (await download).path();
  await act("history");
  await act("delete");
  await act("profile");
  for (const mode of ["replace", "merge"]) {
    await p.fill("#pass", pass);
    const chooser = p.waitForEvent("filechooser");
    await act("restore");
    await (await chooser).setFiles(path);
    await act(mode);
    await act("history");
    assert.equal(await p.locator("[data-a=edit]").count(), 1);
    await act("profile");
  }
  await act("undo");
  await p.waitForSelector(".hero");
});
test("T08 T11 • GPS ditolak dan transaksi gagal tidak menghapus draft", async (t) => {
  const { p, act, start, input } = await open(t);
  await start();
  await input("locationName").fill("Sebelum gagal");
  await act("gps");
  assert.match(
    await p.innerText("#gps-state"),
    /ditolak|tidak tersedia|Timeout/,
  );
  await p.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    window.undoFailure = () => (IDBObjectStore.prototype.put = original);
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "app")
        throw new DOMException("Kapasitas penuh", "QuotaExceededError");
      return original.apply(this, args);
    };
  });
  await input("locationName").fill("Sesudah coba lagi");
  await act("home");
  assert.match(await p.innerText("#saving"), /Belum tersimpan/);
  assert.match(await p.innerText("#message"), /Kapasitas penuh/);
  assert.equal(await input("locationName").inputValue(), "Sesudah coba lagi");
  await p.evaluate(() => window.undoFailure());
  await act("home");
  await p.reload();
  await act("edit");
  assert.equal(await input("locationName").inputValue(), "Sesudah coba lagi");
});
test("T05 T07 T17 • sumber nominal, penghapusan survei dan tindak lanjut", async (t) => {
  const { p, act, start, input } = await open(t);
  await start();
  await input("locationName").fill("Klinik Contoh");
  await input("category").selectOption("Rumah sakit");
  await input("result").selectOption("Bertemu");
  await input("notes").fill("Catatan contoh");
  await p.locator('[value="Site survey"]').check();
  const expand = (s) => p.locator("summary").filter({ hasText: s }).click();
  await expand("Site survey");
  await input("surveyType").selectOption("Parsial");
  await input("surveyIncomplete").fill("Area dalam");
  await input("ambulance").fill("Jalur darurat");
  await expand("Omzet");
  await input("revenue").pressSequentially("50000");
  assert.equal(await input("revenue").inputValue(), "50000");
  await input("followType").selectOption("Ada");
  await input("follow").fill("Kunjungi");
  await act("review");
  assert.match(await p.innerText("#errors"), /Periode/);
  await p.locator('[value="Site survey"]').uncheck();
  await act("review");
  await act("final");
  assert.doesNotMatch(await p.inputValue("#comment"), /50000|Jalur darurat/);
  await act("revise");
  await p.locator('[value="Site survey"]').check();
  assert.equal(await input("revenue").inputValue(), "");
});
test("T16 • profil dan draft dari penyimpanan lama", async (t) => {
  const { p, input, act } = await open(t);
  const image = await readFile(
    "android/app/src/main/res/mipmap-hdpi/ic_launcher.png",
  );
  await p.evaluate(
    async (photo) => {
      const original = await new Promise((resolve) => {
        const req = indexedDB.open("fp-field-report");
        req.onsuccess = () => resolve(req.result);
      });
      const tx = original.transaction("app", "readwrite");
      tx.objectStore("app").clear();
      await new Promise((resolve) => (tx.oncomplete = resolve));
      localStorage.removeItem("fp-initialized");
      localStorage.setItem(
        "fp-field-report-v1",
        JSON.stringify({
          profile: { name: "Lama", code: "BD" },
          locations: [],
          visits: [
            {
              id: crypto.randomUUID(),
              status: "draft",
              activities: ["Meeting"],
              start: new Date().toISOString(),
              locationName: "Lokasi lama",
              meetingAgenda: "Bukti migrasi",
              gps: {
                status: "berhasil",
                lat: -6.25,
                lng: 106.8,
                accuracy: 32,
                timestamp: 1780000000000,
              },
              photos: [
                {
                  id: crypto.randomUUID(),
                  data: photo,
                  category: "lainnya",
                  capturedAt: "2026-05-28T10:00:00Z",
                },
              ],
            },
          ],
        }),
      );
    },
    "data:image/png;base64," + image.toString("base64"),
  );
  await p.reload();
  await act("edit");
  await p.waitForSelector("[data-a=zoom] img[src]", { state: "attached" });
  assert.match(await p.textContent("#gps-state"), /-6.25000, 106.80000.*32 m/);
  assert.equal(await input("agenda").inputValue(), "Bukti migrasi");
  assert.equal(
    await p.evaluate(() => localStorage.getItem("fp-field-report-v1")),
    null,
  );
  await act("profile");
  const pass = "uji migrasi dua penyimpanan";
  await p.fill("#pass", pass);
  const download = p.waitForEvent("download");
  await act("backup");
  const file = await (await download).path();
  const other = await open(t);
  await other.p.fill("#pass", pass);
  const picker = other.p.waitForEvent("filechooser");
  await other.act("restore");
  await (await picker).setFiles(file);
  await other.act("replace");
  await other.act("edit");
  assert.equal(await other.input("agenda").inputValue(), "Bukti migrasi");
  await other.p.waitForSelector("[data-a=zoom] img[src]", {
    state: "attached",
  });
  assert.deepEqual(
    await other.p.locator("[data-a=zoom] img").evaluate(async (img) => {
      await img.decode();
      return img.naturalWidth > 0;
    }),
    true,
  );
});
test("T12 • alasan Lainnya dan PIC lama aman ketika direvisi", async (t) => {
  const { p, input, start, act } = await open(t);
  await start();
  await input("locationName").fill("Kantor Uji");
  await input("category").selectOption("Perkantoran");
  await input("result").selectOption("Tidak bertemu");
  await input("reason").selectOption("Lainnya");
  await input("reasonOther").fill("Libur lokal");
  await input("followType").selectOption("Tidak ada");
  await act("review");
  await act("final");
  assert.match(await p.inputValue("#comment"), /Libur lokal/);
  await act("revise");
  assert.equal(await input("reason").inputValue(), "Lainnya");
  assert.equal(await input("reasonOther").inputValue(), "Libur lokal");
  await input("result").selectOption("Bertemu");
  await input("pic").fill("Peserta Contoh");
  await input("notes").fill("Rapat");
  await act("review");
  await act("final");
  assert.doesNotMatch(await p.inputValue("#comment"), /Libur lokal/);
  await act("version");
  assert.doesNotMatch(await p.inputValue("#comment"), /Peserta Contoh/);
  assert.match(await p.inputValue("#comment"), /Libur lokal/);
  await act("pdf");
  await p.waitForSelector("canvas");
});
