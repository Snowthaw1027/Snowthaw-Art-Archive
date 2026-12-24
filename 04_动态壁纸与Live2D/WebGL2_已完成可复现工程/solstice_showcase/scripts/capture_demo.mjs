/**
 * Deadlock-proof 22s 60fps raw-RGBA gl.readPixels loopback capture for solstice_showcase.
 * Streams 1672x942 RGBA directly from WebGL2 -> HTTP POST /frame -> ffmpeg rawvideo.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

const PROJECT_DIR = "<WALLPAPER_WORKSPACE>\\projects\\solstice_showcase";
const WALLPAPER_DIR = path.join(PROJECT_DIR, "wallpaper");
const OUT_DIR = path.join(PROJECT_DIR, "review");
const KF_DIR = path.join(OUT_DIR, "keyframes");
const VIDEO_PATH = path.join(OUT_DIR, "demo_preview.mp4");
const PREVIEW_JPG = path.join(WALLPAPER_DIR, "preview.jpg");
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const WIDTH = 1672;
const HEIGHT = 942; // even height for H.264 yuv420p (1:1 to 1672x941 CG)
const FRAME_BYTES = WIDTH * HEIGHT * 4;
const FPS = 60;
const DURATION = 22.0;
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
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "edge-solstice-"));
  const args = [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu-sandbox",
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
  if (t < 11.2) return [0, 0];
  if (t < 12.1) { const u = smoothstep(11.2, 12.1, t); return [lerp(0, -0.86, u), lerp(0, -0.10, u)]; }
  if (t < 12.9) { const u = smoothstep(12.1, 12.9, t); return [lerp(-0.86, 0.10, u), lerp(-0.10, 0.75, u)]; }
  if (t < 13.5) return [0.10, 0.75];
  if (t < 14.2) { const u = smoothstep(13.5, 14.2, t); return [lerp(0.10, 0.88, u), lerp(0.75, -0.32, u)]; }
  if (t < 15.4) { const u = smoothstep(14.2, 15.4, t); return [lerp(0.88, 0.0, u), lerp(-0.32, 0.0, u)]; }
  if (t < 19.2) {
    const u = smoothstep(15.4, 19.2, t);
    return [lerp(-0.64, 0.50, u), lerp(0.08, -0.06, Math.sin(u * Math.PI))];
  }
  if (t < 20.55) return [0, 0];
  if (t < 21.25) { const u = smoothstep(20.55, 21.25, t); return [lerp(0.0, 0.08, u), lerp(0.0, 0.75, u)]; }
  if (t < 21.90) { const u = smoothstep(21.25, 21.90, t); return [lerp(0.08, 0.0, u), lerp(0.75, 0.0, u)]; }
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "solstice-raw-"));

  // Keyframe indices for 8 diagnostic strips + hero preview.jpg
  const idleFrames     = [0.6, 2.7, 8.3, 10.6].map((s) => Math.round(s * FPS));
  const morphFrames    = [3.45, 4.35, 5.20, 5.80, 6.35, 6.95, 7.55, 8.20].map((s) => Math.round(s * FPS));
  const parallaxFrames = [11.95, 13.20, 14.15].map((s) => Math.round(s * FPS));
  const c1BlinkFrames  = Array.from({ length: 8 }, (_, i) => Math.round((1.35 + (i / 7) * 0.56) * FPS));
  const c2BlinkFrames  = Array.from({ length: 8 }, (_, i) => Math.round((8.85 + (i / 7) * 0.62) * FPS));
  const lensFrames     = [16.3, 17.4, 18.5].map((s) => Math.round(s * FPS));
  const v2FeatFrames   = [3.65, 4.55, 10.25, 11.15].map((s) => Math.round(s * FPS));
  const v22CrownFrames = [20.95, 13.20, 2.68, 10.35].map((s) => Math.round(s * FPS));
  const heroFrame      = Math.round(6.15 * FPS); // dramatic mid-shatter dual-form hero!
  const saveSet = new Set([...idleFrames, ...morphFrames, ...parallaxFrames, ...c1BlinkFrames, ...c2BlinkFrames, ...lensFrames, ...v2FeatFrames, ...v22CrownFrames, heroFrame]);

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
    if (saveSet.has(fIdx)) fs.writeFileSync(path.join(tmpDir, `f_${fIdx}.rgba`), buf);
    if (!ffmpeg.stdin.write(buf)) await new Promise((r) => ffmpeg.stdin.once("drain", r));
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

      // 0.0 - 3.1s: C1 pure idle (full unclipped ahoge, lamp sway, star arc连线!) + Slow Blink #1
      if (f === 0) { opts.setMode = 0; opts.setAnnotations = 1; opts.forceMorph = 0.0; }
      if (f === Math.round(1.38 * FPS)) opts.blink = true;
      if (f === Math.round(2.15 * FPS)) opts.triggerStarArc = true;
      if (f === Math.round(2.75 * FPS)) opts.tapStar = true;

      // 3.1 - 8.1s: 3-Tap Cloche Fracture Ritual (Stage 1 hairline -> Stage 2 spiderweb+dim -> Stage 3 shatter!)
      if (f === Math.round(3.15 * FPS)) { opts.tapCloche = true; } // Stage 1: hairline cracks
      if (f === Math.round(4.05 * FPS)) { opts.tapCloche = true; } // Stage 2: full spiderweb cracks + dim lamp
      if (f === Math.round(4.95 * FPS)) { opts.tapCloche = true; } // Stage 3: 0.12s inhale + Voronoi shatter

      // 8.1 - 12.2s: C2 stillness vs. live blue-sky shards + Slow Blink #2 + vulnerable dissoc + quote
      if (f === Math.round(8.88 * FPS)) opts.blink = true;
      if (f === Math.round(9.75 * FPS)) { opts.vulnerable = true; opts.showQuote = 0; opts.setAnnotations = 2; }
      if (f === Math.round(10.85 * FPS)) { opts.showQuote = 4; }
      if (f === Math.round(11.60 * FPS)) { opts.vulnerable = false; }

      // 12.2 - 15.6s: Multi-direction parallax sweep in C2 + smooth "碎镜重圆" return to C1
      if (f === Math.round(14.20 * FPS)) { opts.morphTo = 0.0; opts.origin = [0.83, 0.24]; opts.duration = 1.40; opts.setCrack = 0.0; }

      // 15.6 - 19.2s: Edo Kiriko Prism Cluster Lens sweep (1 main + 2 micro-splinters + face feather!)
      if (f >= Math.round(15.60 * FPS) && f < Math.round(19.20 * FPS)) {
        opts.setMode = 1;
        opts.forceMorph = 0.0;
        const u = smoothstep(15.6, 19.2, t);
        opts.lensCenter = [lerp(0.20, 0.72, u), lerp(0.54, 0.34, Math.sin(u * Math.PI))];
      } else if (f === Math.round(19.20 * FPS)) {
        opts.setMode = 0;
        opts.setAnnotations = 1;
        opts.forceMorph = 0.0;
        opts.tapEars = true;
      }

      // 19.2 - 22.0s: C1 settle + Double Slow-Blink + downward parallax crown test
      if (f === Math.round(19.75 * FPS)) { opts.blink = true; opts.doubleBlink = true; }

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
    await new Promise((resolve, reject) => {
      ffmpeg.on("close", (code) => code === 0 ? resolve() : reject(new Error(`ffmpeg video failed ${code}:\n${ffErr}`)));
    });

    if (cdp.consoleErrors.length) {
      throw new Error("Console/WebGL errors detected:\n" + cdp.consoleErrors.join("\n"));
    }

    // Hero preview.jpg (mid-shatter dramatic dual-form showcase!)
    await runFfmpeg([
      "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${WIDTH}x${HEIGHT}`,
      "-i", path.join(tmpDir, `f_${heroFrame}.rgba`),
      "-vf", "vflip,scale=1280:-1", "-q:v", "2", PREVIEW_JPG
    ]);

    const fPath = (idx) => path.join(tmpDir, `f_${idx}.rgba`);

    // 1. strip_idle_motion.png (2x2: C1 early, C1 late, C2 early, C2 late)
    await buildRawTileStrip(
      idleFrames.map(fPath),
      "[0:v]vflip,scale=836:471[a];[1:v]vflip,scale=836:471[b];[2:v]vflip,scale=836:471[c];[3:v]vflip,scale=836:471[d];[a][b][c][d]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0",
      path.join(KF_DIR, "strip_idle_motion.png")
    );
    // 2. strip_morph_sequence.png (4x2 progressive shatter)
    await buildRawTileStrip(
      morphFrames.map(fPath),
      morphFrames.map((_, i) => `[${i}:v]vflip,scale=640:360[v${i}]`).join(";") +
      ";[v0][v1][v2][v3][v4][v5][v6][v7]xstack=inputs=8:layout=0_0|640_0|1280_0|1920_0|0_360|640_360|1280_360|1920_360",
      path.join(KF_DIR, "strip_morph_sequence.png")
    );
    // 3. strip_parallax_interactive.png (3x1: Center, Left, Upper-Right)
    await buildRawTileStrip(
      parallaxFrames.map(fPath),
      "[0:v]vflip,scale=640:360[a];[1:v]vflip,scale=640:360[b];[2:v]vflip,scale=640:360[c];[a][b][c]hstack=inputs=3",
      path.join(KF_DIR, "strip_parallax_interactive.png")
    );
    // 4. strip_blink_c1_closeup.png (4x2 eye crop 340x220 at x=835, y=210)
    await buildRawTileStrip(
      c1BlinkFrames.map(fPath),
      c1BlinkFrames.map((_, i) => `[${i}:v]vflip,crop=340:220:835:210,scale=425:275[v${i}]`).join(";") +
      ";[v0][v1][v2][v3][v4][v5][v6][v7]xstack=inputs=8:layout=0_0|425_0|850_0|1275_0|0_275|425_275|850_275|1275_275",
      path.join(KF_DIR, "strip_blink_c1_closeup.png")
    );
    // 5. strip_blink_c2_closeup.png (4x2 eye crop 340x220 at x=835, y=210)
    await buildRawTileStrip(
      c2BlinkFrames.map(fPath),
      c2BlinkFrames.map((_, i) => `[${i}:v]vflip,crop=340:220:835:210,scale=425:275[v${i}]`).join(";") +
      ";[v0][v1][v2][v3][v4][v5][v6][v7]xstack=inputs=8:layout=0_0|425_0|850_0|1275_0|0_275|425_275|850_275|1275_275",
      path.join(KF_DIR, "strip_blink_c2_closeup.png")
    );
    // 6. strip_lens_demo.png (3x1 crystal prism cluster sweep)
    await buildRawTileStrip(
      lensFrames.map(fPath),
      "[0:v]vflip,scale=640:360[a];[1:v]vflip,scale=640:360[b];[2:v]vflip,scale=640:360[c];[a][b][c]hstack=inputs=3",
      path.join(KF_DIR, "strip_lens_demo.png")
    );
    // 7. strip_v2_features.png (2x2: Stage 1 crack, Stage 2 crack+dim, C2 vuln+quote+label, C2 live shards)
    await buildRawTileStrip(
      v2FeatFrames.map(fPath),
      "[0:v]vflip,scale=836:471[a];[1:v]vflip,scale=836:471[b];[2:v]vflip,scale=836:471[c];[3:v]vflip,scale=836:471[d];[a][b][c][d]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0",
      path.join(KF_DIR, "strip_v2_features.png")
    );
    // 8. strip_v22_crown_and_fx.png (2x2: C1 my=+0.75 crown, C2 my=+0.75 crown, C1 star-arc+Kiriko, C2 vermilion shreds)
    await buildRawTileStrip(
      v22CrownFrames.map(fPath),
      "[0:v]vflip,crop=680:380:670:0,scale=836:468[a];[1:v]vflip,crop=680:380:670:0,scale=836:468[b];[2:v]vflip,scale=836:468[c];[3:v]vflip,scale=836:468[d];[a][b][c][d]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0",
      path.join(KF_DIR, "strip_v22_crown_and_fx.png")
    );

    console.log("SUCCESS: demo_preview.mp4 + preview.jpg + 8 diagnostic strips saved.");
  } finally {
    try { if (cdp) cdp.close(); } catch {}
    try { if (edge) edge.proc.kill(); } catch {}
    try { server.close(); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => { console.error(err); process.exit(1); });
