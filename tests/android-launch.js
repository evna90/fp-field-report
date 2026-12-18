// Read-only check of our debug APK after "adb shell am start" on an isolated AVD.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
const serial = process.argv[2];
assert.match(
  serial || "",
  /^emulator-\d+$/,
  "Specify the test emulator serial",
);
const app = "id.fixparking.fieldreport";
function adb(...args) {
  return execFileSync(process.env.ADB || "adb", ["-s", serial, ...args], {
    encoding: "utf8",
    timeout: 30000,
  }).trim();
}
function evaluate(url) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => done(null), 12000);
    function done(result) {
      clearTimeout(timer);
      resolve(result);
      if (ws.readyState < 2) ws.close();
    }
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          id: 1,
          method: "Runtime.evaluate",
          params: {
            expression:
              "({android:window.Capacitor && window.Capacitor.getPlatform()==='android',ready:!!document.querySelector('#app #user, #app section.hero, #app #saving'),error:!!document.getElementById('retry')})",
            returnByValue: true,
          },
        }),
      );
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id === 1) done(msg.result?.result?.value);
    };
    ws.onerror = () => done(null);
    ws.onclose = () => done(null);
  });
}
async function check() {
  assert.equal(
    adb("shell", "settings", "get", "global", "airplane_mode_on"),
    "1",
    "Enable airplane mode on the test emulator",
  );
  assert.ok(
    ["0", "2"].includes(adb("shell", "settings", "get", "global", "wifi_on")),
    "Disable Wi-Fi",
  );
  const deadline = Date.now() + 300000;
  let port;
  try {
    const pid = adb("shell", "pidof", app);
    assert.match(pid, /^\d+$/);
    port = adb(
      "forward",
      "tcp:0",
      "localabstract:webview_devtools_remote_" + pid,
    );
    assert.match(port, /^\d+$/);
    console.log(serial, "airplane mode, app process", pid);
    while (Date.now() < deadline) {
      const activity = adb("shell", "dumpsys", "activity", "activities");
      if (
        activity
          .split("\n")
          .some(
            (x) =>
              x.includes(app + "/.RecoveryActivity") &&
              /ResumedActivity|topResumedActivity|mResumedActivity|mFocusedApp|Hist.*#0/.test(
                x,
              ),
          )
      )
        throw Error("Android RecoveryActivity displayed after renderer loss");
      const targets = await fetch("http://127.0.0.1:" + port + "/json/list", {
        signal: AbortSignal.timeout(9000),
      })
        .then((r) => r.json())
        .catch(() => []);
      const page = targets.find(
        (p) => p.url === "https://localhost/" && p.title === "FP Field Report",
      );
      if (page) {
        const result = await evaluate(page.webSocketDebuggerUrl);
        if (result?.error) throw Error("Local data could not open");
        if (result?.ready && result.android) {
          console.log("PASS: native Capacitor and application UI ready");
          return;
        }
      }
      if (adb("shell", "pidof", app) !== pid)
        throw Error("Android app process stopped or changed");
      await delay(4500);
    }
    throw Error("Native app UI not available after five minutes");
  } finally {
    if (port) adb("forward", "--remove", "tcp:" + port);
  }
}
check().catch((e) => {
  console.error(serial, e.message);
  process.exitCode = 1;
});
