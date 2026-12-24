/**
 * Generic 60fps Edge CDP video & diagnostic strip capture template for WebGL2 2.5D wallpapers.
 * Requires: Node (WebSocket built-in, v22+), Microsoft Edge, and ffmpeg on PATH.
 *
 * Examples:
 *   # Single-character eye close-up strip:
 *   node capture_template.mjs --wallpaper ./wallpaper --out ./review --width 1920 --height 1080 --eye-crop 440:270:715:130
 *   # Multi-region / dual-character close-up strips (comma-separated or repeated --eye-crop):
 *   node capture_template.mjs --wallpaper ./wallpaper --out ./review --eye-crop c1=400:250:320:140,c2=400:250:1120:160
 *   # Skip close-up strip (e.g., full-body / distant / environmental scenes):
 *   node capture_template.mjs --wallpaper ./wallpaper --out ./review --eye-crop none
 *
 * Note on <video> backgrounds:
 *   If the wallpaper enables a looping <video> background (RIG.backgroundVideo.enabled = true),
 *   make window.__captureStep async so it explicitly seeks video.currentTime to the deterministic
 *   capture clock (e.g., t % video.duration) and awaits the 'seeked' event before drawing.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

function parseEyeCrops(rawSpecs) {
  const crops = [];
  for (const raw of rawSpecs) {
    if (!raw) continue;
    const norm = raw.trim().toLowerCase();
    if (norm === "none" || norm === "off" || norm === "skip") continue;
    for (const part of raw.split(/[;,]/)) {
      const token = part.trim();
      if (!token) continue;
      const low = token.toLowerCase();
      if (low === "none" || low === "off" || low === "skip") continue;
      const eq = token.indexOf("=");
      if (eq > 0) {
        const name = token.slice(0, eq).trim().replace(/[^a-zA-Z0-9_-]/g, "_");
        const crop = token.slice(eq + 1).trim();
        if (crop) crops.push({ name, crop });
      } else {
        crops.push({ name: null, crop: token });
      }
    }
  }
  return crops;
}

function parseArgs(argv) {
  const opts = {
    wallpaper: path.resolve("wallpaper"),
    out: path.resolve("review"),
    width: 1920,
    height: 1080, // even dimensions for H.264 yuv420p
    fps: 60,
    duration: 15.0,
    eyeCropsRaw: [], // pass --eye-crop w:h:x:y, name=w:h:x:y,..., or 'none' to skip
    crownCrop: null, // optional --crown-crop w:h:x:y for downward-mouse (my=+0.75) hairline ghosting check
    blinkStart: 1.60,
    blinkSpan: 0.58,
    edgePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === "--wallpaper" && v) { opts.wallpaper = path.resolve(v); i++; }
    else if (k === "--out" && v) { opts.out = path.resolve(v); i++; }
    else if (k === "--width" && v) { opts.width = parseInt(v, 10); i++; }
    else if (k === "--height" && v) { opts.height = parseInt(v, 10); i++; }
    else if (k === "--fps" && v) { opts.fps = parseInt(v, 10); i++; }
    else if (k === "--duration" && v) { opts.duration = parseFloat(v); i++; }
    else if (k === "--eye-crop" && v) { opts.eyeCropsRaw.push(v); i++; }
    else if (k === "--crown-crop" && v) { opts.crownCrop = v; i++; }
    else if (k === "--blink-start" && v) { opts.blinkStart = parseFloat(v); i++; }
    else if (k === "--blink-span" && v) { opts.blinkSpan = parseFloat(v); i++; }
    else if (k === "--edge-path" && v) { opts.edgePath = v; i++; }
  }
  if (opts.height % 2 !== 0) opts.height += 1;
  if (opts.width % 2 !== 0) opts.width += 1;
  opts.eyeCrops = parseEyeCrops(opts.eyeCropsRaw);
  return opts;
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".mp4": "video/mp4",
  ".webm": "video/webm"
};

function startStaticServer(rootDir, frameHandlerRef, expectedBytes) {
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
            if (expectedBytes && buf.length !== expectedBytes) {
              res.writeHead(400);
              res.end(`Expected ${expectedBytes} bytes, got ${buf.length}`);
              return;
            }
            if (frameHandlerRef.fn) await frameHandlerRef.fn(fIdx, buf);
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
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params && msg.params.type === "error") {
        const text = (msg.params.args || []).map((a) => a.value || a.description || "").join(" ");
        this.consoleErrors.push(text);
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
  close() {
    this.ws.close();
  }
}

async function launchEdge(opts, port, useSwiftShader = false) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "edge-cdp-"));
  const args = [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    `--window-size=${opts.width},${opts.height}`,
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

  const proc = spawn(opts.edgePath, args, { stdio: ["ignore", "pipe", "pipe"] });
  const wsUrl = await new Promise((resolve, reject) => {
    let stderrBuf = "";
    const timer = setTimeout(() => reject(new Error("Timed out waiting for Edge DevTools WS:\n" + stderrBuf)), 15000);
    proc.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString();
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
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

function getMouseAtTime(t) {
  if (t < 5.2) return [0, 0];
  if (t < 6.3) { const u = smoothstep(5.2, 6.3, t); return [lerp(0, -0.88, u), lerp(0, -0.18, u)]; }
  if (t < 6.6) return [-0.88, -0.18];
  if (t < 8.0) { const u = smoothstep(6.6, 8.0, t); return [lerp(-0.88, 0.90, u), lerp(-0.18, -0.45, u)]; }
  if (t < 8.3) return [0.90, -0.45];
  if (t < 9.7) { const u = smoothstep(8.3, 9.7, t); return [lerp(0.90, -0.78, u), lerp(-0.45, 0.75, u)]; }
  if (t < 10.8) { const u = smoothstep(9.7, 10.8, t); return [lerp(-0.78, 0.72, u), lerp(0.75, -0.22, u)]; }
  if (t < 11.8) { const u = smoothstep(10.8, 11.8, t); return [lerp(0.72, 0.0, u), lerp(-0.22, 0.0, u)]; }
  return [0, 0];
}

async function connectAndInit(opts, port, useSwiftShader) {
  const edge = await launchEdge(opts, port, useSwiftShader);
  const cdp = new CDPClient(edge.pageWsUrl);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: opts.width,
    height: opts.height,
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
      if (res.result && res.result.value === true) { ready = true; break; }
    } else if (state === "LOADED_NO_PROMISE") {
      await new Promise((r) => setTimeout(r, 250));
      const recheck = await cdp.send("Runtime.evaluate", { expression: "!!window.__captureReady", returnByValue: true });
      if (!recheck.result || !recheck.result.value) break;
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

async function buildTileStrip(inputPaths, filterGraph, outPath, rawOpts = null) {
  const args = ["-y"];
  for (const p of inputPaths) {
    if (rawOpts) args.push("-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${rawOpts.width}x${rawOpts.height}`);
    args.push("-i", p);
  }
  args.push("-filter_complex", filterGraph, "-frames:v", "1", outPath);
  await runFfmpeg(args);
}

async function runCapture() {
  const opts = parseArgs(process.argv.slice(2));
  const keyframesDir = path.join(opts.out, "keyframes");
  const videoPath = path.join(opts.out, "demo_preview.mp4");
  const previewJpg = path.join(opts.wallpaper, "preview.jpg");
  const totalFrames = Math.round(opts.fps * opts.duration);
  const frameBytes = opts.width * opts.height * 4;

  fs.mkdirSync(keyframesDir, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wp-strips-"));
  const frameHandlerRef = { fn: null };
  const { server, port } = await startStaticServer(opts.wallpaper, frameHandlerRef, frameBytes);
  let edge = null;
  let cdp = null;

  try {
    let conn = await connectAndInit(opts, port, false);
    edge = conn.edge;
    cdp = conn.cdp;

    const checkRawPost = async (client) => {
      const r = await client.send("Runtime.evaluate", {
        expression: "typeof window.__captureStepAndPost === 'function'",
        returnByValue: true
      });
      return Boolean(r.result && r.result.value);
    };

    let useRawPost = conn.ready ? await checkRawPost(cdp) : false;
    let needFallback = !conn.ready;
    if (!needFallback && !useRawPost) {
      const testShot = await cdp.send("Page.captureScreenshot", { format: "png" });
      if (Buffer.from(testShot.data, "base64").length < 25000) needFallback = true;
    }
    if (needFallback) {
      console.log("Retrying with SwiftShader WebGL2...");
      try { cdp.close(); } catch {}
      try { edge.proc.kill(); } catch {}
      await new Promise((r) => setTimeout(r, 300));
      conn = await connectAndInit(opts, port, true);
      edge = conn.edge;
      cdp = conn.cdp;
      if (!conn.ready) throw new Error("Capture failed to initialize under both D3D11 and SwiftShader.");
      useRawPost = await checkRawPost(cdp);
    }

    console.log(useRawPost
      ? "Using deadlock-proof gl.readPixels raw-RGBA loopback pipe..."
      : "Using CDP Page.captureScreenshot pipe (add window.__captureStepAndPost for faster deadlock-proof raw-RGBA capture)...");

    const ffmpegArgs = useRawPost
      ? [
          "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${opts.width}x${opts.height}`, "-r", String(opts.fps), "-i", "-",
          "-vf", "vflip,scale=in_range=full:out_range=tv:out_color_matrix=bt709",
          "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
          "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1",
          "-color_range", "tv", "-movflags", "+faststart", videoPath
        ]
      : [
          "-y", "-f", "image2pipe", "-vcodec", "png", "-r", String(opts.fps), "-i", "-",
          "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709",
          "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
          "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1",
          "-color_range", "tv", "-movflags", "+faststart", videoPath
        ];
    const ffmpeg = spawn("ffmpeg", ffmpegArgs, { stdio: ["pipe", "ignore", "pipe"] });

    let ffErr = "";
    ffmpeg.stderr.on("data", (d) => { ffErr += d.toString(); });

    const dt = 1.0 / opts.fps;
    const bStartFrame = Math.round(opts.blinkStart * opts.fps);
    const bSpanFrames = Math.round(opts.blinkSpan * opts.fps);
    const blinkStripFrames = Array.from({ length: 8 }, (_, i) =>
      Math.max(0, bStartFrame - 1 + Math.round((i / 7) * bSpanFrames))
    );
    const idleStripFrames = [0.6, 1.8, 3.0, 4.2].map((s) => Math.round(s * opts.fps));
    const parallaxStripFrames = [1.0, 6.3, 8.0].map((s) => Math.round(s * opts.fps));
    const crownStripFrames = [1.0, 9.7, 6.3].map((s) => Math.round(s * opts.fps)); // idle, downward my=+0.75, left tilt
    const heroFrame = Math.round(1.0 * opts.fps);

    const hasCloseups = opts.eyeCrops.length > 0;
    const blinkSet = new Set(hasCloseups ? blinkStripFrames : []);
    const idleSet = new Set(idleStripFrames);
    const parallaxSet = new Set(parallaxStripFrames);
    const crownSet = new Set(opts.crownCrop ? crownStripFrames : []);
    const ext = useRawPost ? "rgba" : "png";

    const handleFrameBuffer = async (f, buf) => {
      if (blinkSet.has(f)) fs.writeFileSync(path.join(tmpDir, `blink_${f}.${ext}`), buf);
      if (idleSet.has(f)) fs.writeFileSync(path.join(tmpDir, `idle_${f}.${ext}`), buf);
      if (parallaxSet.has(f)) fs.writeFileSync(path.join(tmpDir, `parallax_${f}.${ext}`), buf);
      if (crownSet.has(f)) fs.writeFileSync(path.join(tmpDir, `crown_${f}.${ext}`), buf);
      if (f === heroFrame) fs.writeFileSync(path.join(tmpDir, `hero_tmp.${ext}`), buf);
      if (!ffmpeg.stdin.write(buf)) {
        await new Promise((res) => ffmpeg.stdin.once("drain", res));
      }
    };
    frameHandlerRef.fn = handleFrameBuffer;

    const startMs = Date.now();
    const frameUrlBase = `http://127.0.0.1:${port}/frame?f=`;
    for (let f = 0; f < totalFrames; f++) {
      const t = f * dt;
      const [mx, my] = getMouseAtTime(t);
      const stepOpts = {};
      if (f === bStartFrame) stepOpts.blink = true;
      if (f === Math.round(7.40 * opts.fps)) stepOpts.blink = true;
      if (f === Math.round(12.60 * opts.fps)) { stepOpts.blink = true; stepOpts.doubleBlink = true; }
      if (f === Math.round(9.40 * opts.fps)) stepOpts.glitchPulse = true;

      if (useRawPost) {
        const evalRes = await cdp.send("Runtime.evaluate", {
          expression: `window.__captureStepAndPost(${dt.toFixed(6)}, ${mx.toFixed(5)}, ${my.toFixed(5)}, ${JSON.stringify(stepOpts)}, "${frameUrlBase}${f}")`,
          awaitPromise: true,
          returnByValue: true
        });
        if (evalRes.exceptionDetails) {
          throw new Error(`Frame ${f} eval error: ${evalRes.exceptionDetails.text}`);
        }
      } else {
        // awaitPromise: true supports both sync and async __captureStep (required when syncing <video>.currentTime)
        await cdp.send("Runtime.evaluate", {
          expression: `window.__captureStep(${dt.toFixed(6)}, ${mx.toFixed(5)}, ${my.toFixed(5)}, ${JSON.stringify(stepOpts)})`,
          awaitPromise: true,
          returnByValue: true
        });
        const shot = await cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true });
        await handleFrameBuffer(f, Buffer.from(shot.data, "base64"));
      }

      if ((f + 1) % 150 === 0) {
        const el = (Date.now() - startMs) / 1000;
        console.log(`Captured ${f + 1}/${totalFrames} frames (${((f + 1) / opts.fps).toFixed(1)}s, ${((f + 1) / Math.max(el, 0.01)).toFixed(1)} fps)...`);
      }
    }

    ffmpeg.stdin.end();
    const exitCode = await new Promise((res) => ffmpeg.on("close", res));
    if (exitCode !== 0) throw new Error(`ffmpeg exited ${exitCode}:\n${ffErr}`);
    if (cdp.consoleErrors.length > 0) {
      throw new Error(`Console/WebGL errors detected:\n${cdp.consoleErrors.join("\n")}`);
    }

    const rawOpts = useRawPost ? { width: opts.width, height: opts.height } : null;
    const flipPrefix = useRawPost ? "vflip," : "";
    const tmpHero = path.join(tmpDir, `hero_tmp.${ext}`);
    if (fs.existsSync(tmpHero)) {
      const heroArgs = useRawPost
        ? ["-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${opts.width}x${opts.height}`, "-i", tmpHero, "-vf", "vflip,scale=512:-2", "-q:v", "2", previewJpg]
        : ["-y", "-i", tmpHero, "-vf", "scale=512:-2", "-q:v", "2", previewJpg];
      await runFfmpeg(heroArgs);
    }

    for (let idx = 0; idx < opts.eyeCrops.length; idx++) {
      const { name, crop } = opts.eyeCrops[idx];
      const filename = (opts.eyeCrops.length === 1 && !name)
        ? "strip_blink_closeup.png"
        : `strip_closeup_${name || (idx + 1)}.png`;
      await buildTileStrip(
        blinkStripFrames.map((f) => path.join(tmpDir, `blink_${f}.${ext}`)),
        `${blinkStripFrames.map((_, i) => `[${i}:v]${flipPrefix}crop=${crop}[c${i}]`).join(";")};${blinkStripFrames.map((_, i) => `[c${i}]`).join("")}concat=n=8:v=1:a=0,tile=4x2:padding=4:color=0x1e1d26`,
        path.join(keyframesDir, filename),
        rawOpts
      );
    }
    await buildTileStrip(
      idleStripFrames.map((f) => path.join(tmpDir, `idle_${f}.${ext}`)),
      `${idleStripFrames.map((_, i) => `[${i}:v]${flipPrefix}scale=836:-2[s${i}]`).join(";")};${idleStripFrames.map((_, i) => `[s${i}]`).join("")}concat=n=4:v=1:a=0,tile=2x2:padding=4:color=0x1e1d26`,
      path.join(keyframesDir, "strip_idle_motion.png"),
      rawOpts
    );
    await buildTileStrip(
      parallaxStripFrames.map((f) => path.join(tmpDir, `parallax_${f}.${ext}`)),
      `${parallaxStripFrames.map((_, i) => `[${i}:v]${flipPrefix}scale=640:-2[p${i}]`).join(";")};${parallaxStripFrames.map((_, i) => `[p${i}]`).join("")}concat=n=3:v=1:a=0,tile=3x1:padding=4:color=0x1e1d26`,
      path.join(keyframesDir, "strip_parallax_interactive.png"),
      rawOpts
    );
    if (opts.crownCrop) {
      await buildTileStrip(
        crownStripFrames.map((f) => path.join(tmpDir, `crown_${f}.${ext}`)),
        `${crownStripFrames.map((_, i) => `[${i}:v]${flipPrefix}crop=${opts.crownCrop}[k${i}]`).join(";")};${crownStripFrames.map((_, i) => `[k${i}]`).join("")}concat=n=3:v=1:a=0,tile=3x1:padding=4:color=0x1e1d26`,
        path.join(keyframesDir, "strip_crown_downward_stress.png"),
        rawOpts
      );
    }

    console.log("Capture & strips complete:", videoPath);
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    if (cdp) try { cdp.close(); } catch {}
    if (edge && edge.proc) { try { edge.proc.kill(); } catch {} await new Promise((r) => setTimeout(r, 400)); }
    if (edge && edge.userDataDir) { try { fs.rmSync(edge.userDataDir, { recursive: true, force: true }); } catch {} }
    server.close();
  }
}

runCapture().catch((err) => {
  console.error(err);
  process.exit(1);
});
