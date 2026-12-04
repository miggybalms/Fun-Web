import { FaceDetector, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const VISION_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";

const $ = (id) => document.getElementById(id);

const video = $("cam");
const canvas = $("overlay");
const ctx = canvas.getContext("2d");
const stage = $("stage");
const frame = $("frame");
const screen = $("screen");
const blurb = $("blurb");
const startBtn = $("startBtn");
const statusEl = $("status");
const confEl = $("conf");
const confBar = $("confBar");
const countEl = $("count");
const dotEl = $("dot");
const fpsEl = $("fps");
const clockEl = $("clock");
const emfEl = $("emf");
const gainEl = $("gain");
const soundBtn = $("soundBtn");
const nightBtn = $("nightBtn");
const flipBtn = $("flipBtn");
const logList = $("logList");
const logFoot = $("logFoot");
const clearLog = $("clearLog");
const contactsEl = $("contacts");

/* ------------------------------------------------------------------ */
/* state                                                               */
/* ------------------------------------------------------------------ */
const state = {
  live: false,
  detector: null,
  locked: false,
  targets: [],          // smoothed { x, y, w, h, score } in video pixels
  lastVideoTime: -1,
  fps: 0,
  frames: 0,
  fpsStamp: performance.now(),
  sound: true,
  audio: null,
  lastPing: 0,
  confidence: 0,
  view: null,         // on-screen canvas geometry: { w, h, dpr, scale, ox, oy }
  night: false,
  count: 0,           // entities seen last frame
  peak: 0,            // best confidence during the current lock
  lockedAt: 0,
  session: { contacts: 0, peak: 0 },
  stream: null,       // active MediaStream
  facing: "user",    // requested lens: "user" (front) | "environment" (rear)
  mirrored: true,     // front preview is mirrored, rear is not
  switching: false,
  running: false,     // rAF loop alive (paused while the tab is hidden)
  lastDetect: 0,      // ms timestamp of the last face detection pass
  lastDraw: 0,        // ms timestamp of the last overlay repaint
};

/* ------------------------------------------------------------------ */
/* performance profile: stay friendly to weak phones                   */
/* ------------------------------------------------------------------ */
const cores = navigator.hardwareConcurrency || 4;
const memory = navigator.deviceMemory || 4;
const coarse = window.matchMedia?.("(pointer: coarse)")?.matches || false;
const smallScreen = Math.min(window.innerWidth, window.innerHeight) <= 560;
const LOW = cores <= 4 || memory <= 4 || (coarse && smallScreen);

const perf = {
  low: LOW,
  dprCap: LOW ? 1.5 : 2,        // canvas backing scale
  detectMs: LOW ? 90 : 45,      // face detection cadence (~11 / ~22 fps)
  detWidth: LOW ? 256 : 320,    // width of the frame the detector actually sees
  drawMs: LOW ? 33 : 0,         // overlay repaint cadence (30 fps cap when low)
  hudMs: LOW ? 200 : 0,         // how often the DOM readouts get rewritten
};

if (perf.low) document.body.classList.add("lowfx");

/* cached HUD values so we only touch the DOM when something changed */
const hud = { count: -1, conf: -1, status: "", clock: "", locked: null, emf: -1, gain: -1 };
let hudStamp = 0;

/* activity log */
const LOG_LIMIT = 60;

function sessionSummary() {
  const c = state.session.contacts;
  if (!c) return "NO CONTACTS RECORDED";
  return `${c} CONTACT${c === 1 ? "" : "S"} · PEAK ${Math.round(state.session.peak * 100)}%`;
}

function logEvent(kind, text, meta) {
  const li = document.createElement("li");
  li.className = "entry " + kind;

  const time = document.createElement("span");
  time.className = "t";
  time.textContent = new Date().toTimeString().slice(0, 8);

  const msg = document.createElement("span");
  msg.className = "m";
  msg.textContent = text;

  li.append(time, msg);
  if (meta) {
    const extra = document.createElement("span");
    extra.className = "x";
    extra.textContent = meta;
    li.append(extra);
  }

  logList.prepend(li);
  while (logList.children.length > LOG_LIMIT) logList.lastElementChild.remove();
  logFoot.textContent = sessionSummary();
}

function trackContact(score) {
  state.session.contacts++;
  state.session.peak = Math.max(state.session.peak, score);
  contactsEl.textContent = String(state.session.contacts);
}

function clearActivity() {
  logList.replaceChildren();
  state.session.contacts = 0;
  state.session.peak = 0;
  contactsEl.textContent = "0";
  logFoot.textContent = sessionSummary();
}

/* EMF / GAIN pips */
for (const el of [emfEl, gainEl]) {
  for (let i = 0; i < 9; i++) el.appendChild(document.createElement("i"));
}
const emfPips = [...emfEl.children];
const gainPips = [...gainEl.children];

/* ------------------------------------------------------------------ */
/* audio                                                               */
/* ------------------------------------------------------------------ */
function ac() {
  if (!state.audio) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    state.audio = new AC();
  }
  return state.audio;
}

function tone(freq, dur = 0.08, type = "square", vol = 0.05, slideTo = null) {
  if (!state.sound) return;
  const a = ac();
  if (!a) return;
  if (a.state === "suspended") a.resume();
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, a.currentTime);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, a.currentTime + dur);
  gain.gain.setValueAtTime(0.0001, a.currentTime);
  gain.gain.exponentialRampToValueAtTime(vol, a.currentTime + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  osc.connect(gain).connect(a.destination);
  osc.start();
  osc.stop(a.currentTime + dur + 0.02);
}

/* ------------------------------------------------------------------ */
/* layout: keep canvas pixel space equal to the video's                */
/* ------------------------------------------------------------------ */
function layout() {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const W = window.innerWidth;
  const H = window.innerHeight;

  // handset-sized or portrait screens go full-bleed (video cropped to fill),
  // wider screens keep the whole frame visible
  const cover = H >= W || Math.min(W, H) <= 560;
  document.body.classList.toggle("cover", cover);

  let cssW, cssH;
  if (cover) {
    cssW = W;
    cssH = H;
  } else if (vw && vh) {
    const s = Math.min(W / vw, H / vh);
    cssW = Math.round(vw * s);
    cssH = Math.round(vh * s);
  } else {
    cssW = W;
    cssH = H;
  }

  frame.style.width = cssW + "px";
  frame.style.height = cssH + "px";

  const dpr = Math.min(window.devicePixelRatio || 1, perf.dprCap);
  canvas.width = Math.max(1, Math.round(cssW * dpr));
  canvas.height = Math.max(1, Math.round(cssH * dpr));

  // map video pixels onto the displayed area (cover crops, contain is 1:1)
  let scale = 1;
  let ox = 0;
  let oy = 0;
  if (vw && vh) {
    scale = Math.max(cssW / vw, cssH / vh);
    ox = (cssW - vw * scale) / 2;
    oy = (cssH - vh * scale) / 2;
  }

  state.view = { w: cssW, h: cssH, dpr, scale, ox, oy };
}

/* ------------------------------------------------------------------ */
/* detector                                                            */
/* ------------------------------------------------------------------ */
async function createDetector() {
  const fileset = await FilesetResolver.forVisionTasks(VISION_WASM);
  const make = (delegate) =>
    FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: "VIDEO",
      minDetectionConfidence: 0.4,
    });
  try {
    return await make("GPU");
  } catch (err) {
    console.warn("GPU delegate unavailable, falling back to CPU", err);
    return await make("CPU");
  }
}

/* ------------------------------------------------------------------ */
/* camera: front/back lens switching                                   */
/* ------------------------------------------------------------------ */
const LENS = {
  user: { label: "FRONT LENS", hint: "MIRRORING ENGAGED" },
  environment: { label: "REAR LENS", hint: "MIRRORING DISABLED" },
};

function cameraSize() {
  const portrait = window.innerHeight >= window.innerWidth;
  // weak phones get a smaller sensor stream: less decode, less GPU work
  if (perf.low) {
    return portrait
      ? { width: { ideal: 540 }, height: { ideal: 960 } }
      : { width: { ideal: 960 }, height: { ideal: 540 } };
  }
  return portrait
    ? { width: { ideal: 720 }, height: { ideal: 1280 } }
    : { width: { ideal: 1280 }, height: { ideal: 720 } };
}

async function openCamera(facing) {
  const size = cameraSize();
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facing }, ...size },
      audio: false,
    });
  } catch (err) {
    // some handsets reject a facingMode constraint outright — fall back to
    // picking the lens by device id (labels exist once permission is granted)
    if (err?.name !== "OverconstrainedError" && err?.name !== "NotFoundError") throw err;
    const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const cams = devices.filter((d) => d.kind === "videoinput" && d.deviceId);
    if (cams.length < 2) throw err;
    const want = facing === "environment" ? /back|rear|environment/i : /front|user|face/i;
    const match = cams.find((d) => want.test(d.label)) ||
      (facing === "environment" ? cams[cams.length - 1] : cams[0]);
    return await navigator.mediaDevices.getUserMedia({
      video: { deviceId: { exact: match.deviceId }, ...size },
      audio: false,
    });
  }
}

function applyMirror() {
  document.body.classList.toggle("mirrored", state.mirrored);
  flipBtn.textContent = state.mirrored ? "⇄ REAR" : "⇄ FRONT";
  flipBtn.title = state.mirrored ? "Switch to rear camera" : "Switch to front camera";
}

function attachStream(stream, facing) {
  state.stream = stream;
  state.facing = facing;
  // trust the track's own report when the browser gives one
  const actual = stream.getVideoTracks()[0]?.getSettings?.().facingMode;
  state.mirrored = actual ? actual === "user" : facing === "user";
  video.srcObject = stream;
  applyMirror();
}

async function switchLens() {
  if (!state.live || state.switching) return;
  state.switching = true;
  flipBtn.disabled = true;

  const from = state.facing;
  const to = from === "user" ? "environment" : "user";
  setStatus("RE-ALIGNING OPTIC…");

  try {
    // the camera is exclusive on phones: release it before asking for the other
    state.stream?.getTracks().forEach((t) => t.stop());
    state.stream = null;

    const stream = await openCamera(to);
    attachStream(stream, to);
    await video.play();

    // boxes measured on the old lens would land in the wrong place
    state.targets = [];
    state.lastVideoTime = -1;
    state.locked = false;
    state.count = 0;
    state.confidence = 0;
    state.peak = 0;
    layout();

    logEvent("sys", "OPTIC SWITCH → " + LENS[to].label, LENS[to].hint);
    tone(to === "user" ? 520 : 300, 0.1, "sine", 0.05, to === "user" ? 900 : 220);
  } catch (err) {
    console.error(err);
    logEvent("lost", "OPTIC SWITCH FAILED", "NO SECOND LENS AVAILABLE");
    // don't leave the scanner blind: reopen the lens we came from
    try {
      const stream = await openCamera(from);
      attachStream(stream, from);
      await video.play();
      layout();
    } catch (err2) {
      console.error(err2);
      state.live = false;
      document.body.classList.remove("live");
      screen.classList.remove("gone");
      startBtn.disabled = false;
      startBtn.textContent = "TRY AGAIN";
      blurb.classList.add("error");
      blurb.textContent = "The camera could not be re-opened. Reload the page and try again.";
    }
  } finally {
    state.switching = false;
    flipBtn.disabled = false;
  }
}

/* ------------------------------------------------------------------ */
/* boot                                                                */
/* ------------------------------------------------------------------ */
async function start() {
  startBtn.disabled = true;
  startBtn.textContent = "BOOTING SENSOR…";
  blurb.classList.remove("error");
  blurb.textContent = "Calibrating optical sensor and loading presence model…";

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser does not expose a camera API. Try Chrome or Edge.");
    }

    const stream = await openCamera(state.facing);
    attachStream(stream, state.facing);
    await video.play();

    // audio can only start after a user gesture; start() is one
    ac();

    state.detector = await createDetector();

    layout();
    window.addEventListener("resize", layout);
    window.addEventListener("orientationchange", layout);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", layout);
    video.addEventListener("loadedmetadata", layout);

    state.live = true;
    document.body.classList.add("live");
    screen.classList.add("gone");
    soundBtn.hidden = false;
    nightBtn.hidden = false;
    flipBtn.hidden = false;
    setStatus("SCANNING FOR RESIDUAL PRESENCE");
    logEvent("sys", "SENSOR ONLINE", "OPTICAL FACE TRACKING ACTIVE");
    tone(320, 0.12, "sawtooth", 0.05, 880);
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    startBtn.disabled = false;
    startBtn.textContent = "TRY AGAIN";
    blurb.classList.add("error");
    const name = err?.name || "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      blurb.textContent =
        "Camera access was blocked. Allow the camera for this page in your browser's address bar, then try again.";
    } else if (name === "NotFoundError" || name === "OverconstrainedError") {
      blurb.textContent = "No camera was found on this device. Plug one in and try again.";
    } else if (name === "NotReadableError") {
      blurb.textContent = "The camera is busy in another app. Close it and try again.";
    } else {
      blurb.textContent = "Sensor failed to start: " + (err?.message || "unknown error") + ".";
    }
  }
}

function setStatus(text) {
  if (text === hud.status) return;
  hud.status = text;
  statusEl.textContent = text;
}

/* ------------------------------------------------------------------ */
/* main loop                                                           */
/* ------------------------------------------------------------------ */
function loop(now) {
  if (!state.live) return;
  if (document.hidden) {
    state.running = false; // the visibilitychange handler restarts us
    return;
  }
  state.running = true;
  requestAnimationFrame(loop);

  // fps counter
  state.frames++;
  if (now - state.fpsStamp > 500) {
    state.fps = Math.round((state.frames * 1000) / (now - state.fpsStamp));
    fpsEl.textContent = state.fps + " FPS";
    state.frames = 0;
    state.fpsStamp = now;
  }

  if (video.readyState < 2) return;

  // face detection does not need every frame — throttle it
  if (
    state.detector &&
    video.currentTime !== state.lastVideoTime &&
    now - state.lastDetect >= perf.detectMs
  ) {
    state.lastDetect = now;
    state.lastVideoTime = video.currentTime;

    const frame = grabDetectionFrame();
    if (frame) {
      let detections = [];
      try {
        const res = state.detector.detectForVideo(frame.source, now);
        detections = res?.detections || [];
      } catch (err) {
        console.warn("detect error", err);
      }
      applyDetections(detections, now, frame.k);
    }
  }

  // the overlay can repaint slower than the video without looking broken
  if (!perf.low || now - state.lastDraw >= perf.drawMs) {
    state.lastDraw = now;
    draw(now);
  }
}

/* the detector reads a small copy of the frame: much less work per pass */
const det = document.createElement("canvas");
const detCtx = det.getContext("2d", { alpha: false });

function grabDetectionFrame() {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;
  const s = Math.min(1, perf.detWidth / vw);
  const w = Math.max(1, Math.round(vw * s));
  const h = Math.max(1, Math.round(vh * s));
  if (det.width !== w || det.height !== h) {
    det.width = w;
    det.height = h;
  }
  detCtx.drawImage(video, 0, 0, w, h);
  return { source: det, k: vw / w };
}

/* ------------------------------------------------------------------ */
/* tracking: mirror + smooth boxes                                     */
/* ------------------------------------------------------------------ */
function applyDetections(detections, now, k = 1) {
  const vw = video.videoWidth;
  const next = detections.map((d) => {
    const b = d.boundingBox || {};
    const score = d.categories?.[0]?.score ?? 0.5;
    // k scales boxes from the downscaled detection frame back to video pixels
    const w = (b.width || 0) * k;
    const h = (b.height || 0) * k;
    const view = state.view || { scale: 1, ox: 0, oy: 0 };
    // the front lens is previewed mirrored, so flip x into display space;
    // the rear lens is not mirrored. then map video pixels onto the on-screen
    // canvas, since full-bleed screens crop
    const x0 = (b.originX || 0) * k;
    const y0 = (b.originY || 0) * k;
    const mx = state.mirrored ? vw - x0 - w : x0;
    return {
      x: mx * view.scale + view.ox,
      y: y0 * view.scale + view.oy,
      w: w * view.scale,
      h: h * view.scale,
      score,
    };
  });

  // index-based smoothing (fine for one or two faces)
  const smoothed = next.map((box, i) => {
    const prev = state.targets[i];
    if (!prev) return box;
    const k = 0.45;
    return {
      x: prev.x + (box.x - prev.x) * k,
      y: prev.y + (box.y - prev.y) * k,
      w: prev.w + (box.w - prev.w) * k,
      h: prev.h + (box.h - prev.h) * k,
      score: box.score,
    };
  });
  state.targets = smoothed;

  const best = smoothed.reduce((m, b) => Math.max(m, b.score), 0);
  state.confidence = smoothed.length ? best : 0;

  const locked = smoothed.length > 0;
  if (locked && !state.locked) {
    state.lockedAt = now;
    state.peak = best;
    trackContact(best);
    logEvent(
      "acq",
      "ENTITY 01 ACQUIRED · " + Math.round(best * 100) + "%",
      "NEW CONTACT"
    );
    // acquisition chirp
    tone(1400, 0.09, "square", 0.06, 900);
    setTimeout(() => tone(1800, 0.06, "square", 0.04), 90);
  } else if (locked) {
    state.peak = Math.max(state.peak, best);
    for (let i = state.count; i < smoothed.length; i++) {
      const score = smoothed[i].score;
      trackContact(score);
      logEvent(
        "acq",
        "ENTITY " + String(i + 1).padStart(2, "0") + " DETECTED · " + Math.round(score * 100) + "%",
        "NEW CONTACT"
      );
    }
  } else if (state.locked) {
    const held = Math.max(0, (now - state.lockedAt) / 1000).toFixed(1);
    logEvent(
      "lost",
      "SIGNAL LOST",
      "HELD " + held + "S · PEAK " + Math.round(state.peak * 100) + "%"
    );
    state.peak = 0;
    tone(240, 0.16, "sawtooth", 0.05, 120);
  }
  state.locked = locked;
  state.count = smoothed.length;

  if (locked && now - state.lastPing > 900) {
    state.lastPing = now;
    tone(760, 0.05, "sine", 0.035);
  }
}

/* ------------------------------------------------------------------ */
/* drawing                                                            */
/* ------------------------------------------------------------------ */
const GREEN = "#7bffb9";
const AMBER = "#ffc45c";

function draw(now) {
  const view = state.view;
  if (!view) return;
  const vw = view.w;
  const vh = view.h;

  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.clearRect(0, 0, vw, vh);

  const targets = state.targets;
  const u = Math.min(vw, vh) / 480; // ui scale

  if (targets.length === 0) {
    drawIdleReticle(vw, vh, u, now);
  } else {
    targets.forEach((t, i) => drawLock(t, i, u, now));
  }

  // frame corners
  drawFrameCorners(vw, vh, u);

  // HUD sync
  syncHud(now);
}

/* DOM readouts: throttled, and only written when the value changed */
function syncHud(now) {
  if (perf.hudMs && now - hudStamp < perf.hudMs) return;
  hudStamp = now;

  const targets = state.targets;
  const n = targets.length;
  const locked = n > 0;

  if (locked !== hud.locked) {
    hud.locked = locked;
    document.body.classList.toggle("locked", locked);
  }

  if (n !== hud.count) {
    hud.count = n;
    countEl.textContent = String(n);
  }

  const pct = Math.round(state.confidence * 100);
  const shown = locked ? Math.max(8, pct) : -1;
  if (shown !== hud.conf) {
    hud.conf = shown;
    confEl.textContent = locked ? pct + "%" : "--%";
    confBar.style.width = (locked ? Math.max(8, pct) : 0) + "%";
  }

  const time = new Date().toTimeString().slice(0, 8);
  if (time !== hud.clock) {
    hud.clock = time;
    clockEl.textContent = time;
  }

  // EMF reacts to presence, GAIN idles with a little noise
  const lit = Math.round(state.confidence * emfPips.length);
  if (lit !== hud.emf) {
    hud.emf = lit;
    emfPips.forEach((p, i) => p.classList.toggle("on", i < lit));
  }
  const noise = 2 + Math.round(Math.abs(Math.sin(now / 700)) * 2);
  const gainLit = Math.round(noise + lit * 0.3);
  if (gainLit !== hud.gain) {
    hud.gain = gainLit;
    gainPips.forEach((p, i) => p.classList.toggle("on", i < gainLit));
  }

  if (locked) {
    setStatus(n === 1 ? "SIGNAL LOCKED" : n + " SIGNALS LOCKED");
  } else {
    setStatus(state.detector ? "SCANNING FOR RESIDUAL PRESENCE" : "SENSOR WARMING UP…");
  }
}

function drawFrameCorners(vw, vh, u) {
  const len = 34 * u;
  const pad = 10 * u;
  ctx.save();
  ctx.strokeStyle = "rgba(123,255,185,0.65)";
  ctx.lineWidth = 2 * u;
  ctx.shadowColor = GREEN;
  ctx.shadowBlur = 8 * u;
  const pts = [
    [pad, pad, 1, 1],
    [vw - pad, pad, -1, 1],
    [pad, vh - pad, 1, -1],
    [vw - pad, vh - pad, -1, -1],
  ];
  for (const [x, y, sx, sy] of pts) {
    ctx.beginPath();
    ctx.moveTo(x + len * sx, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + len * sy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawIdleReticle(vw, vh, u, now) {
  const cx = vw / 2;
  const cy = vh / 2;
  const r = 48 * u;
  const jitter = Math.sin(now / 320) * 1.5 * u;

  ctx.save();
  ctx.strokeStyle = "rgba(123,255,185,0.42)";
  ctx.lineWidth = 1.5 * u;
  ctx.setLineDash([5 * u, 7 * u]);
  ctx.translate(cx + jitter, cy);
  ctx.rotate(now / 4200);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "rgba(123,255,185,0.75)";
  ctx.lineWidth = 1.5 * u;
  const k = 14 * u;
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * k * 1.9, cy + dy * k * 1.9);
    ctx.lineTo(cx + dx * k * 1.1, cy + dy * k * 1.1);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx - 4 * u, cy); ctx.lineTo(cx + 4 * u, cy);
  ctx.moveTo(cx, cy - 4 * u); ctx.lineTo(cx, cy + 4 * u);
  ctx.stroke();
  ctx.restore();
}

function drawLock(t, index, u, now) {
  const pad = 10 * u;
  let x = t.x - pad;
  let y = t.y - pad;
  let w = t.w + pad * 2;
  let h = t.h + pad * 2;

  // flicker: box twitches occasionally like an unstable reading
  const flick = Math.sin(now / 90 + index * 3) * 1.2 * u;
  x += flick;
  y += Math.cos(now / 77 + index) * 1.2 * u;

  const color = t.score > 0.7 ? GREEN : AMBER;
  const tag = "ENTITY " + String(index + 1).padStart(2, "0");
  const pct = Math.round(t.score * 100);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = perf.low ? 0 : 12 * u;
  ctx.lineWidth = 2 * u;

  // thin full rectangle
  ctx.globalAlpha = 0.55;
  ctx.setLineDash([8 * u, 6 * u]);
  ctx.lineDashOffset = -(now / 40) % (14 * u);
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // corner brackets
  const len = Math.min(28 * u, w * 0.28, h * 0.28);
  ctx.lineWidth = 3 * u;
  const corners = [
    [x, y, 1, 1],
    [x + w, y, -1, 1],
    [x, y + h, 1, -1],
    [x + w, y + h, -1, -1],
  ];
  for (const [px, py, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(px + len * sx, py);
    ctx.lineTo(px, py);
    ctx.lineTo(px, py + len * sy);
    ctx.stroke();
  }

  // center crosshair
  const ccx = x + w / 2;
  const ccy = y + h / 2;
  ctx.lineWidth = 1.5 * u;
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  ctx.moveTo(ccx - 8 * u, ccy); ctx.lineTo(ccx + 8 * u, ccy);
  ctx.moveTo(ccx, ccy - 8 * u); ctx.lineTo(ccx, ccy + 8 * u);
  ctx.stroke();

  // label plate
  ctx.globalAlpha = 1;
  const fs = Math.max(11, 13 * u);
  ctx.font = `700 ${fs}px "Cascadia Mono", Consolas, monospace`;
  const label = `${tag} · ${pct}%`;
  const tw = ctx.measureText(label).width;
  const plateH = fs + 10;
  const plateY = Math.max(y - plateH - 4 * u, 0);
  ctx.fillStyle = "rgba(3,8,10,0.78)";
  ctx.fillRect(x, plateY, tw + 12, plateH);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1 * u;
  ctx.strokeRect(x, plateY, tw + 12, plateH);
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + 6, plateY + plateH / 2 + 0.5);

  // scan bar inside the box, sweeping down
  const barY = y + ((now / 6) % h);
  if (perf.low) {
    // a flat band instead of a fresh gradient every frame
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = GREEN;
    ctx.fillRect(x, barY - 10 * u, w, 20 * u);
    ctx.globalAlpha = 1;
  } else {
    const grad = ctx.createLinearGradient(0, barY - 10 * u, 0, barY + 10 * u);
    grad.addColorStop(0, "rgba(123,255,185,0)");
    grad.addColorStop(0.5, "rgba(123,255,185,0.35)");
    grad.addColorStop(1, "rgba(123,255,185,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(x, barY - 10 * u, w, 20 * u);
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* wiring                                                              */
/* ------------------------------------------------------------------ */
startBtn.addEventListener("click", start);
flipBtn.addEventListener("click", switchLens);

// stop burning battery while the tab sits in the background
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !state.live || state.running) return;
  state.lastVideoTime = -1;
  state.lastDetect = 0;
  state.lastDraw = 0;
  state.frames = 0;
  state.fpsStamp = performance.now();
  requestAnimationFrame(loop);
});

nightBtn.addEventListener("click", () => {
  state.night = !state.night;
  document.body.classList.toggle("night", state.night);
  nightBtn.textContent = state.night ? "◐ NIGHT ON" : "◐ NIGHT VISION";
  nightBtn.classList.toggle("active", state.night);
  logEvent(
    "sys",
    state.night ? "IR ILLUMINATOR ENGAGED" : "IR ILLUMINATOR DISENGAGED",
    state.night ? "LOW-LIGHT AMPLIFICATION ON" : "STANDARD SPECTRUM"
  );
  tone(state.night ? 520 : 300, 0.09, "sine", 0.04, state.night ? 880 : 200);
});

clearLog.addEventListener("click", clearActivity);

soundBtn.addEventListener("click", () => {
  state.sound = !state.sound;
  soundBtn.textContent = state.sound ? "♪ ON" : "♪ OFF";
  soundBtn.style.opacity = state.sound ? "0.7" : "0.35";
});
