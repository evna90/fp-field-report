import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";

test("web entry and Android project agree on application ID and version", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8"));
  const config = JSON.parse(await readFile("capacitor.config.json", "utf8"));
  const gradle = await readFile("android/app/build.gradle", "utf8");
  const html = await readFile("index.html", "utf8");
  assert.equal(gradle.match(/applicationId\s+"([^"]+)"/)?.[1], config.appId);
  assert.equal(gradle.match(/versionName\s+"([^"]+)"/)?.[1], manifest.version);
  assert.match(html, /<script type="module" src="\/src\/main\.js">/);
  assert.ok((await stat("src/main.js")).isFile());
});
