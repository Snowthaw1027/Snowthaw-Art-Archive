/**
 * Headless Edge CDP 60fps video & diagnostic strip capture for v02_cg_a08 wallpaper (v5).
 * Uses only Node built-ins + installed Microsoft Edge + ffmpeg.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

const ROOT = "<WALLPAPER_WORKSPACE>";
const WALLPAPER_DIR = path.join(ROOT, "wallpaper");
const REVIEW_DIR = path.join(ROOT, "review");
const KEYFRAMES_DIR = path.join(REVIEW_DIR, "keyframes");
const VIDEO_PATH = path.join(REVIEW_DIR, "demo_preview.mp4");
const PREVIEW_JPG = path.join(WALLPAPER_DIR, "preview.jpg");

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const WIDTH = 1672;
const HEIGHT = 942; // even height for yuv420p H.264
const FPS = 60;
const DURATION = 15.0;
const TOTAL_FRAMES = Math.round(FPS * DURATION); // 900 frames

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg"
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || "/").split("?")[0];
      const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
      const filePath = path.join(rootDir, rel);
      if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve);
      this.ws.addEventListener("error", reject);
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === "Runtime.consoleAPICalled") {
        if (msg.params && msg.params.type === "error") {
          const text = (msg.params.args || []).map((a) => a.value || a.description || "").join(" ");
          this.consoleErrors.push(text);
        }
      } else if (msg.method === "Runtime.exceptionThrown") {
        const details = msg.params && msg.params.exceptionDetails;
        this.consoleErrors.push(details ? (details.text + " " + (details.exception && details.exception.description || "")) : "ExceptionThrown");
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws.close();
  }
}

async function launchEdge(port, useSwiftShader = false) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "edge-cdp-"));
  const args = [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    "--force-device-scale-factor=1",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--autoplay-policy=no-user-gesture-required",
    "--use-gl=angle",
    useSwiftShader ? "--use-angle=swiftshader" : "--use-angle=d3d11",
    ...(useSwiftShader ? ["--enable-unsafe-swiftshader"] : []),
    `http://127.0.0.1:${port}/index.html?capture=1`
  ];

  const proc = spawn(EDGE_PATH, args, { stdio: ["ignore", "pipe", "pipe"] });
  const wsUrl = await new Promise((resolve, reject) => {
    let stderrBuf = "";
    const timer = setTimeout(() => reject(new Error("Timed out waiting for Edge DevTools WS:\n" + stderrBuf)), 15000);
    proc.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString();
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Edge exited prematurely (${code}):\n${stderrBuf}`));
    });
  });

  const httpBase = wsUrl.replace(/^ws:/, "http:").replace(/\/devtools\/browser\/.*$/, "");
  const targets = await (await fetch(`${httpBase}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === "page") || targets[0];
  return { proc, pageWsUrl: pageTarget.webSocketDebuggerUrl, userDataDir };
}

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function lerp(a, b, u) {
  return a + (b - a) * u;
}

// Smooth choreographed mouse trajectory over 15s (v5):
// 0.0-5.2s pure idle -> 5.2-11.8s interactive sweeps -> 11.8-15.0s return to idle
function getMouseAtTime(t) {
  if (t < 5.2) return [0, 0];
  if (t < 6.3) {
    const u = smoothstep(5.2, 6.3, t);
    return [lerp(0, -0.88, u), lerp(0, -0.18, u)];
  }
  if (t < 6.6) return [-0.88, -0.18];
  if (t < 8.0) {
    const u = smoothstep(6.6, 8.0, t);
    return [lerp(-0.88, 0.90, u), lerp(-0.18, -0.45, u)];
  }
  if (t < 8.3) return [0.90, -0.45];
  if (t < 9.7) {
    const u = smoothstep(8.3, 9.7, t);
    return [lerp(0.90, -0.78, u), lerp(-0.45, 0.62, u)];
  }
  if (t < 10.8) {
    const u = smoothstep(9.7, 10.8, t);
    return [lerp(-0.78, 0.72, u), lerp(0.62, -0.22, u)];
  }
  if (t < 11.8) {
    const u = smoothstep(10.8, 11.8, t);
    return [lerp(0.72, 0.0, u), lerp(-0.22, 0.0, u)];
  }
  return [0, 0];
}

async function connectAndInit(port, useSwiftShader) {
  const edge = await launchEdge(port, useSwiftShader);
  const cdp = new CDPClient(edge.pageWsUrl);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: 1,
    mobile: false
  });

  const deadline = Date.now() + 10000;
  let ready = false;
  while (Date.now() < deadline) {
    const check = await cdp.send("Runtime.evaluate", {
      expression: "(function(){ return window.__captureReady ? 'READY_PROMISE' : (document.readyState === 'complete' ? 'LOADED_NO_PROMISE' : 'LOADING'); })()",
      returnByValue: true
    });
    const state = check.result && check.result.value;
    if (state === "READY_PROMISE") {
      const res = await cdp.send("Runtime.evaluate", {
        expression: "window.__captureReady",
        awaitPromise: true,
        returnByValue: true
      });
      if (res.result && res.result.value === true) {
        ready = true;
        break;
      }
    } else if (state === "LOADED_NO_PROMISE") {
      await new Promise((r) => setTimeout(r, 250));
      const recheck = await cdp.send("Runtime.evaluate", {
        expression: "!!window.__captureReady",
        returnByValue: true
      });
      if (!recheck.result || !recheck.result.value) {
        break;
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return { edge, cdp, ready };
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    ff.stderr.on("data", (d) => { err += d.toString(); });
    ff.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}:\n${err}`));
    });
  });
}

async function buildTileStrip(inputPaths, filterGraph, outPath) {
  const args = ["-y"];
  for (const p of inputPaths) {
    args.push("-i", p);
  }
  args.push("-filter_complex", filterGraph, "-frames:v", "1", outPath);
  await runFfmpeg(args);
}

async function runCapture() {
  fs.mkdirSync(KEYFRAMES_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wp-strips-"));
  const { server, port } = await startStaticServer(WALLPAPER_DIR);
  let edge = null;
  let cdp = null;

  try {
    let conn = await connectAndInit(port, false);
    edge = conn.edge;
    cdp = conn.cdp;

    let needFallback = !conn.ready;
    if (!needFallback) {
      const testShot = await cdp.send("Page.captureScreenshot", { format: "png" });
      const testBuf = Buffer.from(testShot.data, "base64");
      console.log(`Initial D3D11 test PNG size: ${testBuf.length} bytes`);
      if (testBuf.length < 25000) needFallback = true;
    }

    if (needFallback) {
      console.log("Retrying with SwiftShader WebGL2...");
      try { cdp.close(); } catch {}
      try { edge.proc.kill(); } catch {}
      await new Promise((r) => setTimeout(r, 300));
      conn = await connectAndInit(port, true);
      edge = conn.edge;
      cdp = conn.cdp;
      if (!conn.ready) {
        throw new Error("Capture failed to initialize under both D3D11 and SwiftShader.");
      }
    }

    const ffmpeg = spawn("ffmpeg", [
      "-y",
      "-f", "image2pipe",
      "-vcodec", "png",
      "-r", String(FPS),
      "-i", "-",
      "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709",
      "-c:v", "libx264",
      "-preset", "slow",
      "-crf", "17",
      "-pix_fmt", "yuv420p",
      "-colorspace", "bt709",
      "-color_primaries", "bt709",
      "-color_trc", "iec61966-2-1",
      "-color_range", "tv",
      "-movflags", "+faststart",
      VIDEO_PATH
    ], { stdio: ["pipe", "pipe", "pipe"] });

    let ffErr = "";
    ffmpeg.stderr.on("data", (d) => { ffErr += d.toString(); });

    const dt = 1.0 / FPS;

    // Frame selections for single keyframes & diagnostic strips
    const kfMap = new Map([
      [Math.round(1.0 * FPS), "01_idle.png"],
      [99, "02_blink_half.png"],
      [108, "03_blink_closed.png"],
      [Math.round(6.3 * FPS), "04_mouse_left.png"],
      [Math.round(8.0 * FPS), "05_mouse_right.png"],
      [Math.round(9.55 * FPS), "06_glitch_pulse.png"]
    ]);

    const blinkStripFrames = [95, 99, 103, 108, 114, 119, 124, 130];
    const idleStripFrames = [
      Math.round(0.6 * FPS),
      Math.round(1.8 * FPS),
      Math.round(3.0 * FPS),
      Math.round(4.2 * FPS)
    ];
    const parallaxStripFrames = [
      Math.round(1.0 * FPS),
      Math.round(6.3 * FPS),
      Math.round(8.0 * FPS)
    ];

    const blinkSet = new Set(blinkStripFrames);
    const idleSet = new Set(idleStripFrames);
    const parallaxSet = new Set(parallaxStripFrames);

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const t = f * dt;
      const [mx, my] = getMouseAtTime(t);
      const opts = {};
      if (f === Math.round(1.60 * FPS)) opts.blink = true;
      if (f === Math.round(7.40 * FPS)) opts.blink = true;
      if (f === Math.round(12.60 * FPS)) { opts.blink = true; opts.doubleBlink = true; }
      if (f === Math.round(9.40 * FPS)) opts.glitchPulse = true;

      await cdp.send("Runtime.evaluate", {
        expression: `window.__captureStep(${dt.toFixed(6)}, ${mx.toFixed(5)}, ${my.toFixed(5)}, ${JSON.stringify(opts)})`,
        returnByValue: true
      });

      const shot = await cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true });
      const pngBuf = Buffer.from(shot.data, "base64");

      if (kfMap.has(f)) {
        fs.writeFileSync(path.join(KEYFRAMES_DIR, kfMap.get(f)), pngBuf);
      }
      if (blinkSet.has(f)) {
        fs.writeFileSync(path.join(tmpDir, `blink_${f}.png`), pngBuf);
      }
      if (idleSet.has(f)) {
        fs.writeFileSync(path.join(tmpDir, `idle_${f}.png`), pngBuf);
      }
      if (parallaxSet.has(f)) {
        fs.writeFileSync(path.join(tmpDir, `parallax_${f}.png`), pngBuf);
      }
      if (f === Math.round(1.0 * FPS)) {
        fs.writeFileSync(path.join(tmpDir, "hero_tmp.png"), pngBuf);
      }

      if (!ffmpeg.stdin.write(pngBuf)) {
        await new Promise((res) => ffmpeg.stdin.once("drain", res));
      }

      if ((f + 1) % 150 === 0) {
        console.log(`Captured ${f + 1}/${TOTAL_FRAMES} frames (${((f + 1) / FPS).toFixed(1)}s)...`);
      }
    }

    ffmpeg.stdin.end();
    const exitCode = await new Promise((res) => ffmpeg.on("close", res));
    if (exitCode !== 0) {
      throw new Error(`ffmpeg exited with code ${exitCode}:\n${ffErr}`);
    }

    if (cdp.consoleErrors.length > 0) {
      throw new Error(`Console/WebGL errors detected during capture:\n${cdp.consoleErrors.join("\n")}`);
    }

    // 1. Preview JPG (512x288)
    const tmpHero = path.join(tmpDir, "hero_tmp.png");
    if (fs.existsSync(tmpHero)) {
      await runFfmpeg(["-y", "-i", tmpHero, "-vf", "scale=512:288", "-q:v", "2", PREVIEW_JPG]);
    }

    // 2. strip_blink_closeup.png (8 frames in 4x2 grid, cropped 440x270 around face/eyes at x=715,y=130)
    await buildTileStrip(
      blinkStripFrames.map((f) => path.join(tmpDir, `blink_${f}.png`)),
      `${blinkStripFrames.map((_, i) => `[${i}:v]crop=440:270:715:130[c${i}]`).join(";")};${blinkStripFrames.map((_, i) => `[c${i}]`).join("")}concat=n=8:v=1:a=0,tile=4x2:padding=4:color=0x1e1d26`,
      path.join(KEYFRAMES_DIR, "strip_blink_closeup.png")
    );

    // 3. strip_idle_motion.png (4 frames in 2x2 grid, scaled 836x471)
    await buildTileStrip(
      idleStripFrames.map((f) => path.join(tmpDir, `idle_${f}.png`)),
      `${idleStripFrames.map((_, i) => `[${i}:v]scale=836:471[s${i}]`).join(";")};${idleStripFrames.map((_, i) => `[s${i}]`).join("")}concat=n=4:v=1:a=0,tile=2x2:padding=4:color=0x1e1d26`,
      path.join(KEYFRAMES_DIR, "strip_idle_motion.png")
    );

    // 4. strip_parallax_interactive.png (3 frames in 3x1 strip, scaled 640x360)
    await buildTileStrip(
      parallaxStripFrames.map((f) => path.join(tmpDir, `parallax_${f}.png`)),
      `${parallaxStripFrames.map((_, i) => `[${i}:v]scale=640:360[p${i}]`).join(";")};${parallaxStripFrames.map((_, i) => `[p${i}]`).join("")}concat=n=3:v=1:a=0,tile=3x1:padding=4:color=0x1e1d26`,
      path.join(KEYFRAMES_DIR, "strip_parallax_interactive.png")
    );

    console.log("Demo capture & diagnostic strips complete:", VIDEO_PATH);
    console.log("Zero console/WebGL errors.");
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    if (cdp) try { cdp.close(); } catch {}
    if (edge && edge.proc) {
      try { edge.proc.kill(); } catch {}
      await new Promise((r) => setTimeout(r, 400));
    }
    if (edge && edge.userDataDir) {
      try { fs.rmSync(edge.userDataDir, { recursive: true, force: true }); } catch {}
    }
    server.close();
  }
}

runCapture().catch((err) => {
  console.error(err);
  process.exit(1);
});
