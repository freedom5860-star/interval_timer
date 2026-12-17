// interval_timer 状態遷移テスト
// 実行: npm i puppeteer-core 済みの環境で `node tests/timer-flow.mjs`
// 環境変数: CHROME_PATH（Chrome/Chromium実行ファイル）, TARGET_URL（省略時はローカルのindex.html）
import puppeteer from "puppeteer-core";
import http from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let server = null;
let url = process.env.TARGET_URL;
if (!url) {
  server = http.createServer((req, res) => {
    const p = path.join(root, req.url === "/" ? "index.html" : req.url.split("?")[0]);
    fs.readFile(p, (e, data) => {
      if (e) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "Content-Type": p.endsWith(".html") ? "text/html" : "text/plain" });
      res.end(data);
    });
  });
  await new Promise((r) => server.listen(0, r));
  url = `http://127.0.0.1:${server.address().port}/`;
}
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH,
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844 });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : " " + extra}`);
const waitFor = async (fn, timeout = 8000) => {
  try { await page.waitForFunction(fn, { timeout }); return true; } catch { return false; }
};
const state = () => page.evaluate(() => ({
  status: document.getElementById("status").textContent.trim(),
  time: document.getElementById("timeDisplay").textContent.trim(),
  phase: document.getElementById("timerWrap").classList.contains("phase-2") ? "b" : "a",
  btn: document.getElementById("startButton").textContent.trim(),
}));
async function load(a, b) {
  await page.evaluateOnNewDocument((s) => {
    localStorage.setItem("intervalTimer.settings.v1", JSON.stringify(s));
  }, { a, b });
  await page.goto(url, { waitUntil: "networkidle0" });
  await page.evaluate((s) => localStorage.setItem("intervalTimer.settings.v1", JSON.stringify(s)), { a, b });
  await page.reload({ waitUntil: "networkidle0" });
}

// 1. 連続動作: 2周して3周目に入るまで途切れないこと（サイクル境界の回帰テスト）
await load(2, 1); // 1サイクル = 2+5+1+5 = 13秒
await page.click("#startButton");
const seq = [];
let last = "";
const t0 = Date.now();
while (Date.now() - t0 < 40000) {
  const s = await state();
  const key = `${s.status}:${s.phase}`;
  if (key !== last) { seq.push(key); last = key; }
  if (seq.filter((x) => x === "RUNNING:a").length >= 3) break;
  await sleep(150);
}
const expected = ["RUNNING:a", "TIME UP:a", "RUNNING:b", "TIME UP:b",
                  "RUNNING:a", "TIME UP:a", "RUNNING:b", "TIME UP:b", "RUNNING:a"];
check("2 cycles continuous into 3rd", JSON.stringify(seq) === JSON.stringify(expected), seq.join(" -> "));
await page.click("#stopButton"); await sleep(200);
let s = await state();
check("RESET returns READY", s.status === "READY" && s.btn.includes("START"), JSON.stringify(s));

// 2. 各区間でのPAUSE/RESUME（①計測中・①TIME UP中・②計測中・②TIME UP中）
await load(3, 3);
await page.click("#startButton"); await sleep(400);
await page.click("#startButton"); await sleep(200); // PAUSE in a
s = await state(); const frozen = s.time;
await sleep(1200);
check("pause in a freezes", s.status === "PAUSED" && (await state()).time === frozen);
await page.click("#startButton"); // RESUME
await waitFor(() => document.getElementById("status").textContent === "TIME UP");
await page.click("#startButton"); await sleep(200); // PAUSE in a alert
s = await state();
check("pause in a TIME UP", s.status === "PAUSED" && s.phase === "a", JSON.stringify(s));
await sleep(6000);
s = await state();
check("a TIME UP pause holds >5s", s.status === "PAUSED", JSON.stringify(s));
await page.click("#startButton"); // RESUME alert remainder
await waitFor(() => document.getElementById("status").textContent === "RUNNING" &&
  document.getElementById("timerWrap").classList.contains("phase-2"));
await sleep(400);
await page.click("#startButton"); await sleep(200); // PAUSE in b
s = await state();
check("pause in b", s.status === "PAUSED" && s.phase === "b", JSON.stringify(s));
await page.click("#startButton"); // RESUME
await waitFor(() => document.getElementById("status").textContent === "TIME UP");
await page.click("#startButton"); await sleep(200); // PAUSE in b alert
s = await state();
check("pause in b TIME UP", s.status === "PAUSED" && s.phase === "b", JSON.stringify(s));
await page.click("#startButton"); // RESUME
await waitFor(() => document.getElementById("status").textContent === "RUNNING" &&
  !document.getElementById("timerWrap").classList.contains("phase-2"));
check("b TIME UP resume starts a", (await state()).status === "RUNNING");
await page.click("#stopButton"); await sleep(200);

// 3. 長時間離れた場合の着地（a=3,b=2,alert=5, cycle=15秒）
await load(3, 2);
await page.click("#startButton"); await sleep(150);
const jump = async (offsetMs) => {
  await page.evaluate((off) => {
    if (!window.__origNow) window.__origNow = Date.now;
    const orig = window.__origNow;
    Date.now = () => orig() + off;
    document.dispatchEvent(new Event("visibilitychange"));
  }, offsetMs);
  await sleep(300);
  return state();
};
s = await jump(92000); // 92 mod 15 = 2 -> a, 残り1秒
check("92s absence lands a RUNNING 00:01", s.status === "RUNNING" && s.phase === "a" && s.time === "00:01", JSON.stringify(s));
s = await jump(97000); // 97 mod 15 = 7 -> a TIME UP中（3-8秒）
check("97s absence lands a TIME UP", s.status === "TIME UP" && s.phase === "a", JSON.stringify(s));
s = await jump(101000); // 101 mod 15 = 11 -> b TIME UP中（10-15秒）
check("101s absence lands b TIME UP", s.status === "TIME UP" && s.phase === "b", JSON.stringify(s));
s = await jump(109000); // 109 mod 15 = 4 -> a TIME UP直後ではなく a TIME UP中
check("109s absence lands a TIME UP", s.status === "TIME UP" && s.phase === "a", JSON.stringify(s));
await page.evaluate(() => { Date.now = window.__origNow; });
await page.click("#stopButton"); await sleep(200);

check("no page errors", errors.length === 0, errors.join("; "));
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(failed === 0 ? `ALL ${results.length} PASS` : `${failed} FAILED`);
await browser.close();
if (server) server.close();
process.exit(failed === 0 ? 0 : 1);
