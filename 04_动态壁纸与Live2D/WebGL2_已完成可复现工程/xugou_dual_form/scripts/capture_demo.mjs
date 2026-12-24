/**
 * Deadlock-proof 20s 60fps raw-RGBA gl.readPixels loopback capture for xugou_dual_form.
 * Streams 1672x942 RGBA directly from WebGL2 -> HTTP POST /frame -> ffmpeg rawvideo.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

const PROJECT_DIR = "<WALLPAPER_WORKSPACE>\\projects\\xugou_dual_form";
const WALLPAPER_DIR = path.join(PROJECT_DIR, "wallpaper");
const OUT_DIR = path.join(PROJECT_DIR, "review");
const KF_DIR = path.join(OUT_DIR, "keyframes");
const VIDEO_PATH = path.join(OUT_DIR, "demo_preview.mp4");
const PREVIEW_JPG = path.join(WALLPAPER_DIR, "preview.jpg");
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const WIDTH = 1672;
const HEIGHT = 942; // even height for H.264 yuv420p (native 1:1 to 1672x941 CG)
const FRAME_BYTES = WIDTH * HEIGHT * 4;
const FPS = 60;
const DURATION = 20.0;
const TOTAL_FRAMES = Math.round(FPS * DURATION);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg"
};

function startServer(rootDir, onFrame) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const fullUrl = req.url || "/";
      const [urlPath, queryStr] = fullUrl.split("?");
      if (req.method === "POST" && urlPath === "/frame") {
        const params = new URLSearchParams(queryStr || "");
        const fIdx = parseInt(params.get("f") || "-1", 10);
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", async () => {
          try {
            const buf = Buffer.concat(chunks);
            if (buf.length !== FRAME_BYTES) {
              res.writeHead(400);
              res.end(`Expected ${FRAME_BYTES} bytes, got ${buf.length}`);
              return;
            }
            await onFrame(fIdx, buf);
            res.writeHead(200);
            res.end("ok");
          } catch (err) {
            res.writeHead(500);
            res.end(String(err));
          }
        });
        return;
      }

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
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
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
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params && msg.params.type === "error") {
        this.consoleErrors.push((msg.params.args || []).map((a) => a.value || a.description || "").join(" "));
      } else if (msg.method === "Runtime.exceptionThrown") {
        const d = msg.params && msg.params.exceptionDetails;
        this.consoleErrors.push(d ? `${d.text} ${(d.exception && d.exception.description) || ""}` : "ExceptionThrown");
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
  close() { this.ws.close(); }
}

async function launchEdge(port, useSwiftShader) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "edge-xugou-"));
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
    const timer = setTimeout(() => reject(new Error("Timed out waiting for Edge WS:\n" + stderrBuf)), 15000);
    proc.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString();
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error(`Edge exited ${code}:\n${stderrBuf}`)); });
  });
  const httpBase = wsUrl.replace(/^ws:/, "http:").replace(/\/devtools\/browser\/.*$/, "");
  const targets = await (await fetch(`${httpBase}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === "page") || targets[0];
  return { proc, pageWsUrl: pageTarget.webSocketDebuggerUrl, userDataDir };
}

async function connectAndInit(port, useSwiftShader) {
  const edge = await launchEdge(port, useSwiftShader);
  const cdp = new CDPClient(edge.pageWsUrl);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  const deadline = Date.now() + 18000;
  let ready = false;
  while (Date.now() < deadline) {
    const check = await cdp.send("Runtime.evaluate", {
      expression: "(function(){ return window.__captureReady ? 'READY_PROMISE' : 'WAIT'; })()",
      returnByValue: true
    });
    if (check.result && check.result.value === "READY_PROMISE") {
      const res = await cdp.send("Runtime.evaluate", { expression: "window.__captureReady", awaitPromise: true, returnByValue: true });
      if (res.result && res.result.value === true) { ready = true; break; }
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  return { edge, cdp, ready };
}

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
function lerp(a, b, u) { return a + (b - a) * u; }

function getMouseAtTime(t) {
  if (t < 11.4) return [0, 0];
  if (t < 12.6) { const u = smoothstep(11.4, 12.6, t); return [lerp(0, -0.88, u), lerp(0, -0.15, u)]; }
  if (t < 12.9) return [-0.88, -0.15];
  if (t < 14.3) { const u = smoothstep(12.9, 14.3, t); return [lerp(-0.88, 0.90, u), lerp(-0.15, -0.42, u)]; }
  if (t < 14.6) return [0.90, -0.42];
  if (t < 15.6) { const u = smoothstep(14.6, 15.6, t); return [lerp(0.90, -0.70, u), lerp(-0.42, 0.50, u)]; }
  if (t < 16.4) { const u = smoothstep(15.6, 16.4, t); return [lerp(-0.70, 0.0, u), lerp(0.50, 0.0, u)]; }
  if (t < 18.6) {
    const u = smoothstep(16.4, 18.6, t);
    return [lerp(-0.55, 0.52, u), lerp(-0.10, 0.05, Math.sin(u * Math.PI))];
  }
  return [0, 0];
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    ff.stderr.on("data", (d) => { err += d.toString(); });
    ff.on("close", (code) => code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}:\n${err}`)));
  });
}

async function buildRawTileStrip(rawPaths, filterGraph, outPath) {
  const args = ["-y"];
  for (const p of rawPaths) {
    args.push("-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${WIDTH}x${HEIGHT}`, "-i", p);
  }
  args.push("-filter_complex", filterGraph, "-frames:v", "1", outPath);
  await runFfmpeg(args);
}

async function run() {
  fs.mkdirSync(KF_DIR, { recursive: true });
  // Remove any leftover debug frames from earlier runs
  for (const dbg of ["debug_f36.png", "debug_f101.png", "debug_f36_v2.png"]) {
    const dp = path.join(KF_DIR, dbg);
    if (fs.existsSync(dp)) fs.unlinkSync(dp);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "xugou-raw-"));

  const idleFrames = [0.6, 2.8, 7.8, 10.4].map((s) => Math.round(s * FPS));
  const morphFrames = [4.25, 4.65, 5.05, 5.45, 5.85, 6.25, 6.70, 7.25].map((s) => Math.round(s * FPS));
  const parallaxFrames = [10.4, 12.75, 14.45].map((s) => Math.round(s * FPS));
  const dBlinkFrames = Array.from({ length: 8 }, (_, i) => Math.round((1.36 + (i / 7) * 0.56) * FPS));
  const hBlinkFrames = Array.from({ length: 8 }, (_, i) => Math.round((8.76 + (i / 7) * 0.56) * FPS));
  const lensFrames = [16.9, 17.5, 18.1].map((s) => Math.round(s * FPS));
  const heroFrame = Math.round(5.65 * FPS);
  const saveSet = new Set([...idleFrames, ...morphFrames, ...parallaxFrames, ...dBlinkFrames, ...hBlinkFrames, ...lensFrames, heroFrame]);

  const ffmpeg = spawn("ffmpeg", [
    "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${WIDTH}x${HEIGHT}`, "-r", String(FPS), "-i", "-",
    "-vf", "vflip,scale=in_range=full:out_range=tv:out_color_matrix=bt709",
    "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1",
    "-color_range", "tv", "-movflags", "+faststart", VIDEO_PATH
  ], { stdio: ["pipe", "ignore", "pipe"] });
  let ffErr = "";
  ffmpeg.stderr.on("data", (d) => { ffErr += d.toString(); });

  const onFrame = async (fIdx, buf) => {
    if (saveSet.has(fIdx)) {
      fs.writeFileSync(path.join(tmpDir, `f_${fIdx}.rgba`), buf);
    }
    if (!ffmpeg.stdin.write(buf)) {
      await new Promise((r) => ffmpeg.stdin.once("drain", r));
    }
  };

  const { server, port } = await startServer(WALLPAPER_DIR, onFrame);
  let edge = null, cdp = null;

  try {
    let conn = await connectAndInit(port, false);
    edge = conn.edge; cdp = conn.cdp;
    if (!conn.ready) {
      console.log("Retrying with SwiftShader WebGL2...");
      try { cdp.close(); } catch {}
      try { edge.proc.kill(); } catch {}
      await new Promise((r) => setTimeout(r, 350));
      conn = await connectAndInit(port, true);
      edge = conn.edge; cdp = conn.cdp;
      if (!conn.ready) throw new Error("Failed to initialize WebGL2 under both D3D11 and SwiftShader.");
    }

    const startMs = Date.now();
    const dt = 1.0 / FPS;
    const frameUrlBase = `http://127.0.0.1:${port}/frame?f=`;

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const t = f * dt;
      const [mx, my] = getMouseAtTime(t);
      const opts = {};

      if (f === Math.round(1.40 * FPS)) opts.blink = true;
      if (f === Math.round(4.20 * FPS)) { opts.triggerMorph = true; opts.morphTarget = 1.0; opts.setMode = 0; }
      if (f === Math.round(8.80 * FPS)) opts.blink = true;
      if (f === Math.round(13.00 * FPS)) { opts.triggerMorph = true; opts.morphTarget = 0.0; opts.setMode = 0; }
      if (f >= Math.round(16.40 * FPS) && f < Math.round(18.60 * FPS)) {
        opts.setMode = 1;
        opts.forceMorph = 0.0;
        const u = smoothstep(16.4, 18.6, t);
        opts.lensCenter = [lerp(0.26, 0.72, u), lerp(0.42, 0.36, Math.sin(u * Math.PI))];
      } else if (f === Math.round(18.60 * FPS)) {
        opts.setMode = 0;
        opts.forceMorph = 0.0;
      }
      if (f === Math.round(18.85 * FPS)) { opts.blink = true; opts.doubleBlink = true; }

      const evalRes = await cdp.send("Runtime.evaluate", {
        expression: `window.__captureStepAndPost(${dt.toFixed(6)}, ${mx.toFixed(5)}, ${my.toFixed(5)}, ${JSON.stringify(opts)}, "${frameUrlBase}${f}")`,
        awaitPromise: true,
        returnByValue: true
      });
      if (evalRes.exceptionDetails) {
        throw new Error(`Frame ${f} eval error: ${evalRes.exceptionDetails.text} ${(evalRes.exceptionDetails.exception && evalRes.exceptionDetails.exception.description) || ""}`);
      }
      if (f === 0 || (f + 1) % 120 === 0) {
        const el = (Date.now() - startMs) / 1000;
        console.log(`Captured ${f + 1}/${TOTAL_FRAMES} (${((f + 1) / FPS).toFixed(1)}s) elapsed=${el.toFixed(1)}s (${((f + 1) / Math.max(el, 0.01)).toFixed(1)} fps)`);
      }
    }

    ffmpeg.stdin.end();
    const code = await new Promise((r) => ffmpeg.on("close", r));
    if (code !== 0) throw new Error(`ffmpeg exited ${code}:\n${ffErr}`);
    if (cdp.consoleErrors.length > 0) throw new Error("Console/WebGL errors:\n" + cdp.consoleErrors.join("\n"));

    // Preview thumbnail from dramatic mid-morph dual-form hero frame
    await runFfmpeg([
      "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${WIDTH}x${HEIGHT}`,
      "-i", path.join(tmpDir, `f_${heroFrame}.rgba`),
      "-vf", "vflip,scale=512:-2", "-q:v", "2", PREVIEW_JPG
    ]);

    const eyeCrop = "vflip,crop=460:260:616:177";
    await buildRawTileStrip(
      idleFrames.map((f) => path.join(tmpDir, `f_${f}.rgba`)),
      `${idleFrames.map((_, i) => `[${i}:v]vflip,scale=836:-2[s${i}]`).join(";")};${idleFrames.map((_, i) => `[s${i}]`).join("")}concat=n=4:v=1:a=0,tile=2x2:padding=4:color=0x1b1522`,
      path.join(KF_DIR, "strip_idle_motion.png")
    );
    await buildRawTileStrip(
      morphFrames.map((f) => path.join(tmpDir, `f_${f}.rgba`)),
      `${morphFrames.map((_, i) => `[${i}:v]vflip,scale=640:-2[m${i}]`).join(";")};${morphFrames.map((_, i) => `[m${i}]`).join("")}concat=n=8:v=1:a=0,tile=4x2:padding=4:color=0x1b1522`,
      path.join(KF_DIR, "strip_morph_sequence.png")
    );
    await buildRawTileStrip(
      parallaxFrames.map((f) => path.join(tmpDir, `f_${f}.rgba`)),
      `${parallaxFrames.map((_, i) => `[${i}:v]vflip,scale=640:-2[p${i}]`).join(";")};${parallaxFrames.map((_, i) => `[p${i}]`).join("")}concat=n=3:v=1:a=0,tile=3x1:padding=4:color=0x1b1522`,
      path.join(KF_DIR, "strip_parallax_interactive.png")
    );
    await buildRawTileStrip(
      dBlinkFrames.map((f) => path.join(tmpDir, `f_${f}.rgba`)),
      `${dBlinkFrames.map((_, i) => `[${i}:v]${eyeCrop}[c${i}]`).join(";")};${dBlinkFrames.map((_, i) => `[c${i}]`).join("")}concat=n=8:v=1:a=0,tile=4x2:padding=4:color=0x1b1522`,
      path.join(KF_DIR, "strip_blink_demon_closeup.png")
    );
    await buildRawTileStrip(
      hBlinkFrames.map((f) => path.join(tmpDir, `f_${f}.rgba`)),
      `${hBlinkFrames.map((_, i) => `[${i}:v]${eyeCrop}[c${i}]`).join(";")};${hBlinkFrames.map((_, i) => `[c${i}]`).join("")}concat=n=8:v=1:a=0,tile=4x2:padding=4:color=0x1b1522`,
      path.join(KF_DIR, "strip_blink_human_closeup.png")
    );
    await buildRawTileStrip(
      lensFrames.map((f) => path.join(tmpDir, `f_${f}.rgba`)),
      `${lensFrames.map((_, i) => `[${i}:v]vflip,scale=640:-2[l${i}]`).join(";")};${lensFrames.map((_, i) => `[l${i}]`).join("")}concat=n=3:v=1:a=0,tile=3x1:padding=4:color=0x1b1522`,
      path.join(KF_DIR, "strip_lens_demo.png")
    );

    console.log("Capture & all 6 strips complete:", VIDEO_PATH);
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    if (cdp) try { cdp.close(); } catch {}
    if (edge && edge.proc) { try { edge.proc.kill(); } catch {} await new Promise((r) => setTimeout(r, 400)); }
    if (edge && edge.userDataDir) { try { fs.rmSync(edge.userDataDir, { recursive: true, force: true }); } catch {} }
    server.close();
  }
}

run().catch((err) => { console.error(err); process.exit(1); });
