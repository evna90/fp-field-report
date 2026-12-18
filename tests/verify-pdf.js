// Requires Poppler CLI. Run after npm test.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
for (const [name, count] of Object.entries({
  Survei: 30,
  "Lima-foto": 5,
  Produksi: 1,
  Ringkas: 0,
})) {
  const path = "docs/samples/" + name + ".pdf";
  const pages = execFileSync("pdftotext", ["-layout", path, "-"], {
    encoding: "utf8",
  })
    .split("\f")
    .filter((s) => s.trim());
  assert.ok(pages.length > 0);
  const inspect = (cmd, ...args) =>
    execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  const bounds = inspect("pdftotext", "-bbox", path, "-");
  assert.equal(
    (bounds.match(/<page width="595\.28\d*" height="841\.89\d*">/g) || [])
      .length,
    pages.length,
  );
  for (const [, x, y, right, bottom] of bounds.matchAll(
    /<word xMin="([^"]+)" yMin="([^"]+)" xMax="([^"]+)" yMax="([^"]+)"/g,
  )) {
    assert.ok(
      +x >= 0 && +right <= 595.28 && +y >= 0 && +bottom <= 841.89,
      "Text outside page in " + name,
    );
  }
  assert.match(inspect("pdffonts", path), /OpenSans .*Identity-H\s+yes/);
  const images = inspect("pdfimages", "-list", path)
    .trim()
    .split(/\r?\n/)
    .slice(2);
  assert.equal(images.length, count);
  for (const img of images) {
    const fields = img.trim().split(/\s+/);
    assert.equal(fields[2], "image");
    assert.equal(fields[12], fields[13], "Unequal X/Y resolution " + img);
  }
  pages.forEach((p, i) => {
    assert.ok(
      p.includes("FIX PARKING") &&
        p.includes("INTERNAL") &&
        p.trim().length > 145,
    );
    assert.ok(
      p
        .trim()
        .replace(/\s/g, "")
        .endsWith(i + 1 + "/" + pages.length),
    );
  });
  const text = pages.join("");
  if (name === "Produksi") {
    assert.doesNotMatch(
      text,
      /987654321|SIMULASI|Omzet|Minat|Penilaian internal/,
    );
    assert.match(text, /Akses 55/);
  }
  if (name === "Survei") {
    assert.match(text, /987654321/);
    assert.match(text, /DATA INTERNAL SIMULASI/);
  }
  assert.equal(text.match(/Pola sintetis/g)?.length || 0, count);
  console.log(name, pages.length, "pages OK", count, "photos");
}
