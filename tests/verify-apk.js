// Compare the contents of the actual signed APK to this build, including lazy chunks.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { sep } from "node:path";
const apk =
  process.env.APK || "android/app/build/outputs/apk/debug/app-debug.apk";
const list = execFileSync("unzip", ["-Z1", apk], { encoding: "utf8" })
  .trim()
  .split(/\r?\n/);
const extract = (key) =>
  execFileSync("unzip", ["-p", apk, key], { maxBuffer: 32 * 1024 * 1024 });
const config = JSON.parse(extract("assets/capacitor.config.json"));
assert.equal(config.appId, "id.fixparking.fieldreport");
assert.equal(config.server?.url, undefined);
assert.equal(config.loggingBehavior, "none");
const files = readdirSync("dist", { recursive: true }).filter((x) =>
  statSync("dist/" + x).isFile(),
);
for (const file of files) {
  const key = "assets/public/" + file.split(sep).join("/");
  assert.ok(extract(key).equals(readFileSync("dist/" + file)), file);
}
console.log(files.length, "assets match");
const libs = list.filter((path) =>
  /^lib\/(arm64-v8a|x86_64)\/.*\.so$/.test(path),
);
assert.ok(
  ["arm64-v8a", "x86_64"].every((abi) =>
    libs.includes("lib/" + abi + "/libsqlcipher.so"),
  ),
);
for (const path of libs) {
  const b = extract(path);
  assert.equal(b.readUInt32BE(0), 0x7f454c46);
  assert.equal(b[4], 2); // ELF64
  assert.equal(b[5], 1); // little-endian
  const start = Number(b.readBigUInt64LE(32));
  const entrySize = b.readUInt16LE(54),
    entries = b.readUInt16LE(56);
  let count = 0;
  for (let i = 0; i < entries; i++) {
    const p = start + i * entrySize;
    if (b.readUInt32LE(p) !== 1) continue; // PT_LOAD
    const alignment = b.readBigUInt64LE(p + 48);
    assert.ok(alignment >= 16384n, path + " PT_LOAD alignment " + alignment);
    assert.equal(
      (b.readBigUInt64LE(p + 16) - b.readBigUInt64LE(p + 8)) % 16384n,
      0n,
      path,
    );
    count++;
  }
  assert.ok(count > 0);
}
console.log(libs.length, "64-bit libraries with 16 KiB aligned load segments");
console.log(createHash("sha256").update(readFileSync(apk)).digest("hex"), apk);
