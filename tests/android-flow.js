// Only run on a fresh, disposable Android emulator in airplane mode.
// This creates synthetic data, stops the app, reopens it and generates a private PDF.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";

const serial = process.argv[2],
  app = "id.fixparking.fieldreport";
assert.match(serial || "", /^emulator-\d+$/);
const adb = (...args) =>
  execFileSync(process.env.ADB || "adb", ["-s", serial, ...args], {
    encoding: "utf8",
    timeout: 90000,
  }).trim();
function evaluate(url, fn) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      ws.close();
      reject(Error("WebView response timeout"));
    }, 180000);
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          id: 1,
          method: "Runtime.evaluate",
          params: {
            expression: "(" + fn.toString() + ")()",
            returnByValue: true,
            awaitPromise: true,
          },
        }),
      );
    ws.onerror = () => reject(Error("WebView disconnected"));
    ws.onclose = () => {
      clearTimeout(timer);
      reject(Error("WebView closed before test finished"));
    };
    ws.onmessage = (e) => {
      const message = JSON.parse(e.data);
      if (message.id !== 1) return;
      clearTimeout(timer);
      const { result, exceptionDetails } = message.result;
      if (exceptionDetails)
        reject(Error(exceptionDetails.exception.description));
      else resolve(result.value);
      ws.close();
    };
  });
}
async function run(test) {
  const pid = adb("shell", "pidof", app);
  assert.match(pid, /^\d+$/);
  const port = adb(
    "forward",
    "tcp:0",
    "localabstract:webview_devtools_remote_" + pid,
  );
  try {
    const deadline = Date.now() + 300000;
    while (Date.now() < deadline) {
      const targets = await fetch("http://127.0.0.1:" + port + "/json/list", {
        signal: AbortSignal.timeout(10000),
      })
        .then((r) => r.json())
        .catch(() => []);
      const page = targets.find(
        (p) => p.url === "https://localhost/" && p.title === "FP Field Report",
      );
      if (page) {
        const ready = await evaluate(
          page.webSocketDebuggerUrl,
          () =>
            !!(
              document.querySelector("#user, section.hero") &&
              window.Capacitor.getPlatform() === "android"
            ),
        );
        if (ready) return await evaluate(page.webSocketDebuggerUrl, test);
      }
      await wait(2000);
    }
    throw Error("App not ready");
  } finally {
    adb("forward", "--remove", "tcp:" + port);
  }
}
assert.equal(
  adb("shell", "settings", "get", "global", "airplane_mode_on"),
  "1",
);
assert.ok(
  ["0", "2"].includes(adb("shell", "settings", "get", "global", "wifi_on")),
);
if (process.argv[3] !== "resume") {
  const state = await run(async function createDraft() {
    const $ = (s) => document.querySelector(s);
    const until = async (f) => {
      const deadline = Date.now() + 65000;
      while (!f()) {
        if (Date.now() > deadline)
          throw Error("Android draft failed: " + $("#message").textContent);
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    };
    if (
      !$("#user") ||
      $("[name=name]").value ||
      $("[name=code]").value ||
      $("nav")
    )
      throw Error("Use an empty test AVD");
    function fill(key, value) {
      const el = $('[name="' + key + '"]');
      el.value = value;
      if (el.value !== value) throw Error("Unknown option " + key);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    fill("name", "BD Latihan");
    fill("code", "QA01");
    $("[data-a=saveUser]").click();
    await until(() => !$("#app").inert && $(".hero"));
    $("[data-a=new]").click();
    await until(() => !$("#app").inert && $("#saving"));
    fill("locationName", "Hotel Uji Offline");
    fill("category", "Hotel");
    fill("result", "Tidak bertemu");
    fill("reason", "Lokasi tutup");
    fill("followType", "Tidak ada");
    await until(() => $("#saving").textContent === "Tersimpan");
    return $("#saving").textContent;
  });
  assert.equal(state, "Tersimpan");
  console.log("PASS profile and draft", state);
  const old = adb("shell", "pidof", app);
  adb("shell", "am", "force-stop", app);
  adb("shell", "am", "start", "-n", app + "/.MainActivity");
  await wait(10000);
  const current = adb("shell", "pidof", app);
  assert.notEqual(old, current);
  console.log("Restarted", old, current);
}
const result = await run(async function resume() {
  const $ = (s) => document.querySelector(s);
  const until = async (f) => {
    const deadline = Date.now() + 100000;
    while (!f()) {
      if (Date.now() > deadline)
        throw Error("Android resume failed: " + $("#message").textContent);
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  };
  const card = Array.from(document.querySelectorAll("article")).find(
    (el) =>
      el.querySelector("h3") &&
      el.querySelector("h3").textContent === "Hotel Uji Offline",
  );
  if (
    !card ||
    (!$(".hero").textContent.includes("Latihan") &&
      !$(".hero").textContent.includes("Halo, BD"))
  )
    throw Error("Synthetic draft not found");
  card.querySelector("[data-a=edit]").click();
  await until(() => !$("#app").inert && $("#saving"));
  if (
    $("[name=reason]").value !== "Lokasi tutup" ||
    $("[name=locationName]").value !== "Hotel Uji Offline"
  )
    throw Error("Draft changed");
  $("[data-a=review]").click();
  await until(() => !$("#app").inert && $("[data-a=final]"));
  const finish = $("[data-a=final]");
  finish.click();
  finish.click();
  await until(() => !$("#app").inert && $("#comment"));
  if (
    document.querySelectorAll("[data-a=version]").length !== 1 ||
    !$("#comment").value.includes("Lokasi tutup")
  )
    throw Error("Invalid snapshot");
  $("[data-a=copy]").click();
  await until(
    () => !$("#app").inert && $("#message").textContent === "Komentar disalin",
  );
  $("[data-a=pdf]").click();
  await until(
    () =>
      !$("#app").inert &&
      $("#reader img") &&
      $("#reader img").naturalHeight > 0,
  );
  const preview = $("#reader img");
  const probe = document.createElement("canvas");
  probe.width = 180;
  probe.height = 255;
  const context = probe.getContext("2d");
  context.drawImage(preview, 0, 0, 180, 255);
  const pixels = context.getImageData(0, 0, 180, 255).data;
  let dark = 0;
  for (let i = 1; i < pixels.length; i += 4) if (pixels[i] < 180) dark++;
  if (dark < 100) throw Error("PDF appears blank");
  preview.scrollIntoView();
  return {
    darkPixels: dark,
    height: $("#reader img").naturalHeight,
    width: $("#reader img").naturalWidth,
  };
});
assert.equal(result.height, 1500);
console.log(
  "PASS draft recovery, final, double tap, copy and Android preview",
  result,
);
