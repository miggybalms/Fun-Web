/* ============================================================
   DUSK SURVIVORS — a vanilla canvas survival roguelite
   ============================================================ */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  /* ---------------- persistent save ---------------- */
  const SAVE_KEY = "dusksurvivors.save.v1";
  const DEFAULT_SAVE = {
    bestTime: 0,
    bestKills: 0,
    gold: 0,
    muted: false,
    input: "",
    shop: { vit: 0, swift: 0, magnet: 0, power: 0 },
  };

  function cloneSave(source) {
    return {
      ...DEFAULT_SAVE,
      ...source,
      shop: { ...DEFAULT_SAVE.shop, ...(source && source.shop ? source.shop : {}) },
    };
  }

  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return cloneSave({});
      return cloneSave(JSON.parse(raw));
    } catch (err) {
      return cloneSave({});
    }
  }

  let save = loadSave();

  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (err) {
      /* storage full or blocked — the run still works */
    }
  }

  /* ---------------- audio (synthesized, no files) ---------------- */
  const Sound = {
    ac: null,
    master: null,
    lastShot: 0,

    init() {
      if (!this.ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ac = new AC();
        this.master = this.ac.createGain();
        this.master.gain.value = 0.45;
        this.master.connect(this.ac.destination);
      }
      if (this.ac.state === "suspended") this.ac.resume();
    },

    tone(opts) {
      if (!this.ac || save.muted) return;
      const o = this.ac.createOscillator();
      const g = this.ac.createGain();
      const t0 = this.ac.currentTime + (opts.delay || 0);
      const dur = opts.dur || 0.1;
      const vol = opts.vol == null ? 0.15 : opts.vol;

      o.type = opts.type || "square";
      o.frequency.setValueAtTime(opts.freq, t0);
      if (opts.to && opts.to !== opts.freq) {
        o.frequency.exponentialRampToValueAtTime(Math.max(30, opts.to), t0 + dur);
      }
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      o.connect(g);
      g.connect(this.master);
      o.start(t0);
      o.stop(t0 + dur + 0.03);
    },

    shoot() {
      const now = performance.now();
      if (now - this.lastShot < 70) return;
      this.lastShot = now;
      this.tone({ freq: 780, to: 460, dur: 0.055, type: "square", vol: 0.045 });
    },
    hit() {
      this.tone({ freq: 240, to: 150, dur: 0.04, type: "triangle", vol: 0.04 });
    },
    pickup() {
      this.tone({ freq: 680, to: 1180, dur: 0.06, type: "sine", vol: 0.06 });
    },
    level() {
      this.tone({ freq: 440, to: 880, dur: 0.12, type: "square", vol: 0.09 });
      this.tone({ freq: 660, to: 1320, dur: 0.16, type: "square", vol: 0.07, delay: 0.1 });
    },
    hurt() {
      this.tone({ freq: 190, to: 62, dur: 0.2, type: "sawtooth", vol: 0.14 });
    },
    dead() {
      this.tone({ freq: 320, to: 90, dur: 0.5, type: "sawtooth", vol: 0.16 });
      this.tone({ freq: 160, to: 50, dur: 0.7, type: "square", vol: 0.12, delay: 0.12 });
    },
    buy() {
      this.tone({ freq: 620, to: 930, dur: 0.08, type: "triangle", vol: 0.08 });
    },
    shieldHit() {
      this.tone({ freq: 1150, to: 520, dur: 0.11, type: "square", vol: 0.07 });
      this.tone({ freq: 320, to: 180, dur: 0.16, type: "sine", vol: 0.06, delay: 0.02 });
    },
    shieldBack() {
      this.tone({ freq: 520, to: 1020, dur: 0.11, type: "sine", vol: 0.06 });
    },
    pulse() {
      this.tone({ freq: 170, to: 55, dur: 0.28, type: "sine", vol: 0.13 });
      this.tone({ freq: 460, to: 190, dur: 0.17, type: "triangle", vol: 0.055, delay: 0.02 });
    },
    arc() {
      this.tone({ freq: 900, to: 2400, dur: 0.06, type: "square", vol: 0.05 });
      this.tone({ freq: 1800, to: 620, dur: 0.09, type: "sawtooth", vol: 0.035, delay: 0.05 });
    },
    dash() {
      this.tone({ freq: 260, to: 940, dur: 0.14, type: "triangle", vol: 0.08 });
    },
    pierce() {
      this.tone({ freq: 980, to: 120, dur: 0.3, type: "sawtooth", vol: 0.14 });
      this.tone({ freq: 210, to: 68, dur: 0.42, type: "square", vol: 0.1, delay: 0.03 });
    },
    bossWarn() {
      this.tone({ freq: 190, to: 190, dur: 0.28, type: "square", vol: 0.12 });
      this.tone({ freq: 150, to: 150, dur: 0.4, type: "square", vol: 0.11, delay: 0.34 });
      this.tone({ freq: 120, to: 58, dur: 0.55, type: "sawtooth", vol: 0.11, delay: 0.76 });
    },
    beam() {
      this.tone({ freq: 82, to: 128, dur: 0.95, type: "sawtooth", vol: 0.09 });
      this.tone({ freq: 520, to: 210, dur: 1.1, type: "triangle", vol: 0.045, delay: 0.05 });
    },
    slam() {
      this.tone({ freq: 130, to: 38, dur: 0.46, type: "sine", vol: 0.16 });
    },
    hazard() {
      this.tone({ freq: 280, to: 120, dur: 0.16, type: "triangle", vol: 0.06 });
    },
    relicDrop() {
      [440, 660, 880, 1320].forEach((f, i) => {
        this.tone({ freq: f, dur: 0.18, type: "sine", vol: 0.09, delay: i * 0.09 });
      });
    },
    relic() {
      [520, 780, 1040, 1560].forEach((f, i) => {
        this.tone({ freq: f, dur: 0.2, type: "triangle", vol: 0.08, delay: i * 0.07 });
      });
    },
    laser() {
      this.tone({ freq: 300, to: 1450, dur: 0.36, type: "sawtooth", vol: 0.075 });
    },
  };

  /* ---------------- enemy catalogue ---------------- */
  const TYPES = {
    swarmer: { hp: 10, speed: 104, r: 11, dmg: 7, xp: 1, sides: 3, fill: "#3a0c1c", edge: "#ff3d68" },
    brute: { hp: 46, speed: 54, r: 21, dmg: 17, xp: 3, sides: 6, fill: "#1d0f38", edge: "#a979ff" },
    charger: { hp: 28, speed: 62, r: 14, dmg: 12, xp: 2, sides: 4, fill: "#33220a", edge: "#ffb52e" },
    spitter: { hp: 30, speed: 64, r: 15, dmg: 9, xp: 2, sides: 8, fill: "#2a0a2e", edge: "#e77bff" },
    bomber: { hp: 36, speed: 60, r: 17, dmg: 10, xp: 3, sides: 5, fill: "#2e1608", edge: "#ff9a3d" },
    boss: { hp: 900, speed: 46, r: 46, dmg: 26, xp: 0, sides: 7, fill: "#1a0410", edge: "#ff2f5e" },
  };

  /* ---------------- upgrade pool ---------------- */
  const UPGRADES = [
    { id: "rate", name: "OVERCLOCK", icon: "»", desc: "+25% fire rate", max: 8, apply: (p) => { p.fireCd *= 0.8; } },
    { id: "shot", name: "SPLIT SHOT", icon: "⋔", desc: "+1 projectile per volley", max: 5, apply: (p) => { p.proj += 1; } },
    { id: "speed", name: "LIGHT STEP", icon: "➤", desc: "+20% move speed", max: 6, apply: (p) => { p.speed *= 1.2; } },
    { id: "magnet", name: "GRAVITY WELL", icon: "◎", desc: "+35% pickup radius", max: 5, apply: (p) => { p.magnet *= 1.35; } },
    { id: "aura", name: "GARLIC HALO", icon: "◯", desc: "burning ring around you", max: 6, apply: (p) => { p.aura += 1; } },
    { id: "shield", name: "KINETIC SHIELD", icon: "✥", desc: "orbiting plate blocks shots & contact — 1 charge, 6s recharge", max: 4, apply: (p) => { p.shield += 1; const info = shieldInfo(p); p.shieldCharges = info.maxCharges; p.shieldRe = 0; } },
    { id: "cryo", name: "CRYO EMITTER", icon: "❄", desc: "frost aura slows nearby enemies 25–30%", max: 3, apply: (p) => { p.cryo += 1; } },
    { id: "pulse", name: "REPULSOR PULSE", icon: "◉", desc: "shockwave ring every 5s knocks crowds back", max: 4, apply: (p) => { p.pulse += 1; p.pulseT = Math.min(p.pulseT, 0.5); } },
    { id: "arc", name: "CHAIN ARC", icon: "⌁", desc: "weak bolt chains through 3 enemies every 3.5s", max: 4, apply: (p) => { p.arc += 1; p.arcT = Math.min(p.arcT, 0.6); } },
    { id: "thruster", name: "MICRO-THRUSTER", icon: "⇢", desc: "auto dodge-dash every 7s · SPACE or DASH button", max: 3, apply: (p) => { p.thruster += 1; p.dashCd = Math.min(p.dashCd, 1); } },
    { id: "heal", name: "BLOOD TITHE", icon: "+", desc: "+25 max HP, heal 50%", max: 9, apply: (p) => { p.maxHp += 25; p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.5); } },
    { id: "dmg", name: "HARD ROUNDS", icon: "▲", desc: "+30% damage", max: 8, apply: (p) => { p.dmg *= 1.3; } },
    { id: "pierce", name: "RAIL PIERCE", icon: "⇉", desc: "shots pass through +1 enemy", max: 3, apply: (p) => { p.pierce += 1; } },
  ];

  /* ---------------- permanent shop ---------------- */
  const SHOP = [
    { key: "vit", name: "VITALITY", desc: "+10 starting max HP", base: 60 },
    { key: "swift", name: "SWIFTNESS", desc: "+6% starting move speed", base: 70 },
    { key: "magnet", name: "MAGNETISM", desc: "+24 starting pickup radius", base: 50 },
    { key: "power", name: "POWER", desc: "+8% starting weapon damage", base: 80 },
  ];

  function shopCost(item) {
    return Math.round((item.base * Math.pow(1.7, save.shop[item.key] || 0)) / 5) * 5;
  }

  /* ---------------- canvas ---------------- */
  const canvas = $("game");
  const ctx = canvas.getContext("2d", { alpha: false });
  let W = 0;
  let H = 0;
  let DPR = 1;

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
  }
  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", () => setTimeout(resize, 120));

  /* ---------------- state ---------------- */
  const state = { mode: "menu" }; // menu | playing | upgrade | over
  let run = null;
  let hudT = 0;
  let uid = 0;

  const keys = Object.create(null);
  const joy = { active: false, x: 0, y: 0, id: null };

  /* ---------------- element refs ---------------- */
  const el = {
    hud: $("hud"),
    hudLevel: $("hudLevel"),
    hudKills: $("hudKills"),
    hudTime: $("hudTime"),
    hudWave: $("hudWave"),
    xpBar: $("xpBar"),
    hpBar: $("hpBar"),
    hpText: $("hpText"),
    muteBtn: $("muteBtn"),
    startScreen: $("startScreen"),
    upgradeScreen: $("upgradeScreen"),
    overScreen: $("overScreen"),
    cards: $("cards"),
    shop: $("shop"),
    statBestTime: $("statBestTime"),
    statBestKills: $("statBestKills"),
    statGold: $("statGold"),
    overTime: $("overTime"),
    overKills: $("overKills"),
    overLevel: $("overLevel"),
    overGold: $("overGold"),
    overBest: $("overBest"),
    startBtn: $("startBtn"),
    ctrlHint: $("ctrlHint"),
    inputPick: $("inputPick"),
    inputLine: $("inputLine"),
    inputLabel: $("inputLabel"),
    inputChange: $("inputChange"),
    pickTouch: $("pickTouch"),
    pickKeys: $("pickKeys"),
    retryBtn: $("retryBtn"),
    menuBtn: $("menuBtn"),
    stick: $("stick"),
    knob: $("knob"),
    bossBar: $("bossBar"),
    bossName: $("bossName"),
    bossFill: $("bossFill"),
    relicSlot: $("relicSlot"),
    dashBtn: $("dashBtn"),
  };

  /* ---------------- helpers ---------------- */
  const TAU = Math.PI * 2;

  function fmtTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  /* ---------------- run lifecycle ---------------- */
  function newRun() {
    const shop = save.shop || {};
    const maxHp = 100 + (shop.vit || 0) * 10;
    run = {
      time: 0,
      kills: 0,
      wave: 1,
      banner: 2,
      level: 1,
      xp: 0,
      xpNext: 8,
      pendingLevels: 0,
      taken: {},
      spawnT: 0.4,
      goldEarned: 0,
      camX: 0,
      camY: 0,
      shake: 0,
      flash: 0,
      enemies: [],
      bullets: [],
      ebullets: [],
      gems: [],
      relics: [],
      hazards: [],
      rings: [],
      arcs: [],
      parts: [],
      nums: [],
      boss: null,
      bossPending: 0,
      bossCount: 0,
      nextBoss: 120,
      warn: 0,
      pierce: 0,
      player: {
        x: 0,
        y: 0,
        r: 14,
        hp: maxHp,
        maxHp,
        speed: 208 * (1 + (shop.swift || 0) * 0.06),
        magnet: 140 + (shop.magnet || 0) * 24,
        dmg: 1 + (shop.power || 0) * 0.08,
        fireCd: 0.5,
        fireT: 0,
        proj: 1,
        pierce: 0,
        aura: 0,
        auraT: 0,
        shield: 0,
        shieldAng: 0,
        shieldCharges: 0,
        shieldRe: 0,
        shieldFlash: 0,
        cryo: 0,
        pulse: 0,
        pulseT: 0,
        arc: 0,
        arcT: 0,
        thruster: 0,
        dashCd: 0,
        dashT: 0,
        dashVX: 0,
        dashVY: 0,
        relic: 0,
        relicT: 0,
        relicActive: 0,
        relicAng: 0,
        iframe: 0,
        facing: 1,
        hitFlash: 0,
      },
    };
    hudT = 0;
  }

  function startRun() {
    Sound.init();
    newRun();
    state.mode = "playing";
    el.startScreen.hidden = true;
    el.overScreen.hidden = true;
    el.upgradeScreen.hidden = true;
    el.hud.hidden = false;
    syncHud();
  }

  function endRun() {
    state.mode = "over";
    const gained = Math.floor(run.time * 0.55 + run.kills * 0.3);
    save.gold += gained;
    run.goldEarned = gained;

    let record = "";
    if (run.time > save.bestTime) {
      save.bestTime = run.time;
      record = "NEW BEST TIME";
    }
    if (run.kills > save.bestKills) {
      save.bestKills = run.kills;
      record = record ? "NEW BEST TIME + KILLS" : "NEW BEST KILLS";
    }
    persist();

    el.overTime.textContent = fmtTime(run.time);
    el.overKills.textContent = String(run.kills);
    el.overLevel.textContent = String(run.level);
    el.overGold.textContent = String(gained);
    el.overBest.textContent = record;
    el.hud.hidden = true;
    el.bossBar.hidden = true;
    el.dashBtn.hidden = true;
    el.relicSlot.hidden = true;
    el.overScreen.hidden = false;
    renderShop();
    Sound.dead();
  }

  function backToMenu() {
    state.mode = "menu";
    el.overScreen.hidden = true;
    el.upgradeScreen.hidden = true;
    el.startScreen.hidden = false;
    el.hud.hidden = true;
    el.bossBar.hidden = true;
    el.dashBtn.hidden = true;
    el.relicSlot.hidden = true;
    renderMenu();
  }

  /* ---------------- menu / shop ---------------- */
  function renderMenu() {
    el.statBestTime.textContent = fmtTime(save.bestTime);
    el.statBestKills.textContent = String(save.bestKills);
    el.statGold.textContent = String(save.gold);
    el.muteBtn.innerHTML = save.muted ? "SND&#8202;OFF" : "SND&#8202;ON";
    renderShop();
    restoreInputMode();
  }

  /* ---------------- input mode (touch or keyboard) ---------------- */
  function showInputPick() {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    el.pickTouch.classList.toggle("suggest", coarse);
    el.pickKeys.classList.toggle("suggest", !coarse);
    el.inputPick.hidden = false;
    el.inputLine.hidden = true;
    el.startBtn.hidden = true;
    el.ctrlHint.textContent = "\u00a0";
  }

  function applyInputMode(mode) {
    const touch = mode === "touch";
    document.body.classList.toggle("input-touch", touch);
    document.body.classList.toggle("input-keys", !touch);

    joy.active = false;
    joy.x = 0;
    joy.y = 0;
    joy.id = null;
    el.knob.style.transform = "translate(-50%,-50%)";

    el.inputPick.hidden = true;
    el.inputLine.hidden = false;
    el.inputLabel.textContent = touch ? "TOUCHSCREEN" : "KEYBOARD";
    el.startBtn.hidden = false;
    el.ctrlHint.textContent = touch
      ? "left joystick to move \u00b7 upgrades on level up"
      : "WASD / arrows to move \u00b7 upgrades on level up";
  }

  function restoreInputMode() {
    if (save.input === "touch" || save.input === "keyboard") {
      applyInputMode(save.input);
    } else {
      applyInputMode("keyboard");
      showInputPick();
    }
  }

  function pickInput(mode) {
    save.input = mode;
    persist();
    applyInputMode(mode);
    Sound.init();
    Sound.buy();
  }

  function renderShop() {
    el.shop.textContent = "";
    SHOP.forEach((item) => {
      const lvl = save.shop[item.key] || 0;
      const cost = shopCost(item);

      const row = document.createElement("div");
      row.className = "shop-row";

      const label = document.createElement("div");
      const title = document.createElement("span");
      title.className = "s-name";
      title.textContent = item.name;
      const lv = document.createElement("em");
      lv.textContent = "LV " + lvl;
      title.appendChild(lv);
      const desc = document.createElement("span");
      desc.className = "s-desc";
      desc.textContent = item.desc;
      label.append(title, desc);

      const buy = document.createElement("button");
      buy.type = "button";
      buy.className = "buy";
      buy.textContent = cost + " GOLD";
      buy.disabled = save.gold < cost;
      buy.addEventListener("click", () => {
        if (save.gold < cost) return;
        save.gold -= cost;
        save.shop[item.key] = lvl + 1;
        persist();
        Sound.init();
        Sound.buy();
        renderMenu();
      });

      row.append(label, buy);
      el.shop.appendChild(row);
    });
    if (el.statGold) el.statGold.textContent = String(save.gold);
  }

  /* ---------------- level up / upgrades ---------------- */
  function availableUpgrades() {
    return UPGRADES.filter((u) => (run.taken[u.id] || 0) < u.max);
  }

  function openUpgrades() {
    const pool = availableUpgrades();
    if (pool.length === 0) {
      run.pendingLevels = 0;
      state.mode = "playing";
      return;
    }

    state.mode = "upgrade";
    el.cards.textContent = "";

    const picks = [];
    const bag = pool.slice();
    while (picks.length < 3 && bag.length > 0) {
      picks.push(bag.splice(Math.floor(Math.random() * bag.length), 1)[0]);
    }

    picks.forEach((u) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "card";

      const icon = document.createElement("div");
      icon.className = "c-icon";
      icon.textContent = u.icon;

      const name = document.createElement("div");
      name.className = "c-name";
      name.textContent = u.name;

      const desc = document.createElement("div");
      desc.className = "c-desc";
      desc.textContent = u.desc;

      const lv = document.createElement("div");
      lv.className = "c-lv";
      lv.textContent = "LV " + ((run.taken[u.id] || 0) + 1) + "/" + u.max;

      card.append(icon, name, desc, lv);
      card.addEventListener("click", () => chooseUpgrade(u));
      el.cards.appendChild(card);
    });

    el.upgradeScreen.hidden = false;
    Sound.level();
  }

  function chooseUpgrade(u) {
    u.apply(run.player);
    run.taken[u.id] = (run.taken[u.id] || 0) + 1;
    run.pendingLevels -= 1;
    Sound.buy();
    syncHud();

    if (run.pendingLevels > 0 && availableUpgrades().length > 0) {
      openUpgrades();
      return;
    }

    run.pendingLevels = 0;
    el.upgradeScreen.hidden = true;
    state.mode = "playing";
  }

  function gainXp(value) {
    run.xp += value;
    Sound.pickup();
    while (run.xp >= run.xpNext) {
      run.xp -= run.xpNext;
      run.level += 1;
      run.xpNext = Math.round(8 + run.level * 4.5);
      run.pendingLevels += 1;
    }
    syncHud();
    if (run.pendingLevels > 0 && state.mode === "playing") {
      el.upgradeScreen.hidden = true;
      openUpgrades();
    }
  }

  /* ---------------- spawning ---------------- */
  function pickType(wave) {
    const roll = Math.random();
    if (wave >= 4 && roll < 0.12) return "bomber";
    if (wave >= 3 && roll < 0.26) return "spitter";
    if (wave >= 3 && roll < 0.44) return "charger";
    if (wave >= 2 && roll < 0.66) return "brute";
    return "swarmer";
  }

  function spawnEnemy(type) {
    const t = TYPES[type];
    const p = run.player;
    const angle = Math.random() * TAU;
    const ring = Math.hypot(W, H) * 0.55 + 70;
    const hpMul = 1 + (run.wave - 1) * 0.38;
    const spMul = 1 + (run.wave - 1) * 0.05;

    run.enemies.push({
      id: ++uid,
      type,
      x: p.x + Math.cos(angle) * ring,
      y: p.y + Math.sin(angle) * ring,
      r: t.r,
      hp: t.hp * hpMul,
      maxHp: t.hp * hpMul,
      speed: t.speed * spMul,
      dmg: t.dmg,
      xp: t.xp,
      hitCd: 0,
      shieldCd: 0,
      flash: 0,
      dashT: 0,
      windT: 0,
      dashVX: 0,
      dashVY: 0,
      aimA: 0,
      knockX: 0,
      knockY: 0,
      relicCd: 0,
      tele: 0,
      dashCd: rand(1.8, 3.4),
      shootT: rand(1, 2.4),
      rot: Math.random() * TAU,
      dead: false,
    });
  }

  /* ---------------- effects ---------------- */
  function addNumber(x, y, value, color) {
    if (run.nums.length > 60) run.nums.shift();
    run.nums.push({ x, y, text: String(value), color: color || "#d9fbff", life: 0.8, max: 0.8, vy: -48 });
  }

  function burst(x, y, count, color, speed) {
    for (let i = 0; i < count; i++) {
      if (run.parts.length > 260) break;
      const a = Math.random() * TAU;
      const s = rand(speed * 0.3, speed);
      run.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.25, 0.6), max: 0.6, color, size: rand(1.5, 3.4) });
    }
  }

  /* ---------------- combat ---------------- */
  function nearestEnemy(x, y, maxDist) {
    let best = null;
    let bestD = maxDist * maxDist;
    for (let i = 0; i < run.enemies.length; i++) {
      const e = run.enemies[i];
      if (e.dead) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD) {
        bestD = d2;
        best = e;
      }
    }
    return best;
  }

  function damageEnemy(e, amount, showNumber) {
    if (e.dead) return;
    e.hp -= amount;
    e.flash = 0.12;
    if (showNumber) {
      addNumber(e.x + rand(-6, 6), e.y - e.r - 4, Math.round(amount), "#dffbff");
      Sound.hit();
    }
    if (e.hp <= 0) {
      e.dead = true;
      run.kills += 1;
      run.shake = Math.min(14, run.shake + 1.6);
      burst(e.x, e.y, 9, TYPES[e.type].edge, 190);
      if (e.boss) {
        run.boss = null;
        run.relics.push({ x: e.x, y: e.y });
        for (let i = 0; i < 14; i++) {
          const a = Math.random() * TAU;
          const sp = rand(30, 160);
          run.gems.push({
            x: e.x + Math.cos(a) * sp,
            y: e.y + Math.sin(a) * sp,
            v: 5,
            pulled: false,
            sp: 110,
            bob: Math.random() * TAU,
          });
        }
        burst(e.x, e.y, 60, "#ffcf5c", 340);
        run.shake = 26;
        run.nextBoss = run.time + 120;
        Sound.relicDrop();
      } else {
        run.gems.push({
          x: e.x,
          y: e.y,
          v: e.xp,
          pulled: false,
          sp: 110,
          bob: Math.random() * TAU,
        });
      }
    }
  }

  function hurtPlayer(amount, unblockable) {
    const p = run.player;
    if (p.iframe > 0) return;
    if (unblockable && p.shield && p.shieldCharges > 0) {
      p.shieldCharges = 0;
      p.shieldRe = shieldInfo(p).recharge;
      run.pierce = 1.1;
      run.shake = Math.min(24, run.shake + 10);
      burst(p.x, p.y, 16, "#ff4d6d", 240);
      Sound.pierce();
    }
    p.iframe = 0.45;
    p.hitFlash = 0.3;
    p.hp -= amount;
    run.shake = Math.min(20, run.shake + 7);
    run.flash = 0.22;
    addNumber(p.x, p.y - 28, "-" + Math.round(amount), "#ff5c7a");
    Sound.hurt();
    if (p.hp <= 0) {
      p.hp = 0;
      endRun();
    }
  }

  /* ---------------- kinetic shield ---------------- */
  function shieldInfo(p) {
    return {
      count: p.shield >= 5 ? 3 : p.shield >= 3 ? 2 : 1,
      radius: 40,
      spin: 2.0 + p.shield * 1.35,
      orbR: 12 + p.shield * 0.9,
      maxCharges: p.shield >= 4 ? 2 : 1,
      recharge: 6,
    };
  }

  function shieldPoints(p, info) {
    const pts = [];
    for (let i = 0; i < info.count; i++) {
      const a = p.shieldAng + (i * TAU) / info.count;
      pts.push([p.x + Math.cos(a) * info.radius, p.y + Math.sin(a) * info.radius]);
    }
    return pts;
  }

  function breakShieldCharge() {
    const p = run.player;
    if (p.shieldCharges > 0) p.shieldCharges -= 1;
    p.shieldRe = shieldInfo(p).recharge;
    p.shieldFlash = 0.35;
    run.shake = Math.min(18, run.shake + 4);
  }

  function updateShield(dt) {
    const p = run.player;
    if (!p.shield) return;
    const info = shieldInfo(p);
    p.shieldAng = (p.shieldAng + info.spin * dt) % TAU;
    p.shieldFlash = Math.max(0, p.shieldFlash - dt);

    if (p.shieldCharges < info.maxCharges) {
      p.shieldRe -= dt;
      if (p.shieldRe <= 0) {
        p.shieldCharges += 1;
        p.shieldRe = p.shieldCharges < info.maxCharges ? info.recharge : 0;
        p.shieldFlash = 0.3;
        burst(p.x, p.y, 8, "#7df9ff", 150);
        Sound.shieldBack();
      }
    }

    if (p.shieldCharges <= 0) return;
    const pts = shieldPoints(p, info);

    for (let k = 0; k < pts.length; k++) {
      const sx = pts[k][0];
      const sy = pts[k][1];
      for (let i = 0; i < run.enemies.length; i++) {
        const e = run.enemies[i];
        if (e.dead) continue;
        let dx = e.x - sx;
        let dy = e.y - sy;
        const min = info.orbR + e.r;
        const d2 = dx * dx + dy * dy;
        if (d2 > min * min || d2 < 0.0001) continue;
        const d = Math.sqrt(d2);
        // shove the body out of the plate so it can't reach you
        e.x += (dx / d) * (min - d);
        e.y += (dy / d) * (min - d);
        if (e.shieldCd <= 0) {
          e.shieldCd = 0.45;
          damageEnemy(e, 4 + p.shield * 2, true);
          burst(sx, sy, 3, "#7df9ff", 120);
        }
      }
    }
  }

  /* ---------------- geometry ---------------- */
  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  /* ---------------- micro-thruster dash ---------------- */
  function doDash() {
    const p = run.player;
    if (p.thruster <= 0) return;
    let mx = (keys["d"] || keys["arrowright"] ? 1 : 0) - (keys["a"] || keys["arrowleft"] ? 1 : 0);
    let my = (keys["s"] || keys["arrowdown"] ? 1 : 0) - (keys["w"] || keys["arrowup"] ? 1 : 0);
    if (joy.active) {
      mx = joy.x;
      my = joy.y;
    }
    const m = Math.hypot(mx, my);
    if (m < 0.15) {
      mx = p.facing;
      my = 0;
    } else {
      mx /= m;
      my /= m;
    }
    p.dashT = 0.2;
    p.dashVX = mx * 660;
    p.dashVY = my * 660;
    p.iframe = Math.max(p.iframe, 0.42);
    p.dashCd = Math.max(5.2, 7 - (p.thruster - 1) * 0.55);
    burst(p.x, p.y, 6, "#8ffcff", 170);
    Sound.dash();
  }

  function tryDash() {
    if (!run || state.mode !== "playing") return;
    const p = run.player;
    if (p.thruster <= 0 || p.dashT > 0 || p.dashCd > 0.2) return;
    doDash();
  }

  /* ---------------- gadgets ---------------- */
  function updateGadgets(dt) {
    const p = run.player;

    if (p.pulse > 0) {
      p.pulseT -= dt;
      if (p.pulseT <= 0) {
        p.pulseT = Math.max(2.8, 5 - (p.pulse - 1) * 0.4);
        const radius = 128 + p.pulse * 20;
        run.rings.push({ x: p.x, y: p.y, r0: 26, r1: radius, r: 26, life: 0.5, maxLife: 0.5, color: "#7df9ff", w: 7 });
        burst(p.x, p.y, 10, "#7df9ff", 210);
        for (let i = 0; i < run.enemies.length; i++) {
          const e = run.enemies[i];
          if (e.dead) continue;
          const dx = e.x - p.x;
          const dy = e.y - p.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d > radius + e.r) continue;
          const force = e.boss ? 40 : 300;
          e.knockX += (dx / d) * force;
          e.knockY += (dy / d) * force;
          damageEnemy(e, 4 + p.pulse * 2.5, false);
        }
        run.shake = Math.min(16, run.shake + 3);
        Sound.pulse();
      }
    }

    if (p.arc > 0) {
      p.arcT -= dt;
      if (p.arcT <= 0) {
        p.arcT = Math.max(2.9, 3.5 - (p.arc - 1) * 0.15);
        let src = p;
        const zapped = [];
        for (let h = 0; h < 3; h++) {
          const reach = h === 0 ? 300 : 190;
          let best = null;
          let bestD = reach * reach;
          for (let i = 0; i < run.enemies.length; i++) {
            const e = run.enemies[i];
            if (e.dead || zapped.indexOf(e) !== -1) continue;
            const dx = e.x - src.x;
            const dy = e.y - src.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD) {
              bestD = d2;
              best = e;
            }
          }
          if (!best) break;
          zapped.push(best);
          run.arcs.push(makeArc(src.x, src.y, best.x, best.y));
          damageEnemy(best, 5 + p.arc * 3, true);
          src = best;
        }
        if (zapped.length) Sound.arc();
      }
    }

    if (p.thruster > 0 && p.dashT <= 0) {
      p.dashCd -= dt;
      if (p.dashCd <= 0) doDash();
    }
  }

  /* ---------------- transient fx ---------------- */
  function makeArc(x1, y1, x2, y2) {
    const segs = [];
    const n = 5;
    let px = x1;
    let py = y1;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      let nx = x1 + (x2 - x1) * t;
      let ny = y1 + (y2 - y1) * t;
      if (i < n) {
        const off = rand(-11, 11);
        nx += (-(y2 - y1) / n) * (off / 14);
        ny += ((x2 - x1) / n) * (off / 14);
      }
      segs.push([px, py, nx, ny]);
      px = nx;
      py = ny;
    }
    return { segs, life: 0.18, maxLife: 0.18 };
  }

  function updateArcs(dt) {
    for (let i = run.arcs.length - 1; i >= 0; i--) {
      run.arcs[i].life -= dt;
      if (run.arcs[i].life <= 0) run.arcs.splice(i, 1);
    }
  }

  function updateRings(dt) {
    for (let i = run.rings.length - 1; i >= 0; i--) {
      const r = run.rings[i];
      r.life -= dt;
      const k = 1 - Math.max(0, r.life) / r.maxLife;
      r.r = r.r0 + (r.r1 - r.r0) * k;
      if (r.life <= 0) run.rings.splice(i, 1);
    }
  }

  function lobHazard(e) {
    if (run.hazards.length > 22) return;
    run.hazards.push({
      x: run.player.x + rand(-46, 46),
      y: run.player.y + rand(-46, 46),
      r: 62,
      t: 1.2,
      fuse: 1.2,
    });
    Sound.hazard();
  }

  function updateHazards(dt) {
    const p = run.player;
    for (let i = run.hazards.length - 1; i >= 0; i--) {
      const h = run.hazards[i];
      h.t -= dt;
      if (h.t > 0) continue;
      run.hazards.splice(i, 1);
      burst(h.x, h.y, 14, "#ff9a3d", 250);
      run.rings.push({ x: h.x, y: h.y, r0: h.r * 0.35, r1: h.r * 1.3, r: h.r * 0.35, life: 0.3, maxLife: 0.3, color: "#ff9a3d", w: 6 });
      run.shake = Math.min(16, run.shake + 4);
      Sound.slam();
      if (Math.hypot(p.x - h.x, p.y - h.y) < h.r + p.r) hurtPlayer(18);
      if (state.mode !== "playing") return;
    }
  }

  /* ---------------- boss ---------------- */
  function spawnBoss() {
    const p = run.player;
    const angle = Math.random() * TAU;
    const dist = 470;
    run.bossCount += 1;
    const hp = (900 + (run.bossCount - 1) * 650 + run.wave * 40);
    const b = {
      id: ++uid,
      type: "boss",
      boss: true,
      x: p.x + Math.cos(angle) * dist,
      y: p.y + Math.sin(angle) * dist,
      r: TYPES.boss.r,
      hp,
      maxHp: hp,
      speed: TYPES.boss.speed,
      dmg: TYPES.boss.dmg,
      xp: 0,
      hitCd: 0,
      shieldCd: 0,
      flash: 0,
      rot: 0,
      state: "idle",
      warnT: 0,
      atkCd: 2.4,
      pattern: -1,
      aimA: 0,
      beamA: 0,
      beamT: 0,
      beamHitCd: 0,
      slamR: 0,
      slamHit: false,
      knockX: 0,
      knockY: 0,
      dead: false,
    };
    run.enemies.push(b);
    run.boss = b;
    run.nextBoss = run.time + 120;
    run.bossPending = 0;
    run.shake = 18;
    burst(b.x, b.y, 34, "#ff2f5e", 320);
    Sound.slam();
  }

  function updateBoss(dt) {
    const b = run.boss;
    if (!b) return;
    if (b.dead) {
      run.boss = null;
      return;
    }
    const p = run.player;
    const dx = p.x - b.x;
    const dy = p.y - b.y;
    const d = Math.hypot(dx, dy) || 1;
    b.rot += dt * 0.7;
    b.flash = Math.max(0, b.flash - dt);

    if (b.state === "idle") {
      if (d > 235) {
        b.x += (dx / d) * b.speed * dt;
        b.y += (dy / d) * b.speed * dt;
      }
      b.atkCd -= dt;
      if (b.atkCd > 0) return;
      b.pattern = (b.pattern + 1) % 3;
      if (b.pattern === 0) {
        b.state = "beamWarn";
        b.warnT = 0.9;
        b.aimA = Math.atan2(dy, dx);
        Sound.beam();
      } else if (b.pattern === 1) {
        b.state = "slamWarn";
        b.warnT = 0.75;
        Sound.hazard();
      } else {
        b.state = "volleyWarn";
        b.warnT = 0.6;
        Sound.hazard();
      }
      return;
    }

    if (b.warnT > 0) {
      b.warnT -= dt;
      if (d > 235) {
        b.x += (dx / d) * b.speed * 0.25 * dt;
        b.y += (dy / d) * b.speed * 0.25 * dt;
      }
      if (b.warnT > 0) return;

      if (b.state === "beamWarn") {
        b.state = "beam";
        b.beamT = 1.15;
        b.beamA = b.aimA - 0.55;
        b.beamHitCd = 0;
        run.shake = 12;
      } else if (b.state === "slamWarn") {
        b.state = "slam";
        b.slamR = 22;
        b.slamHit = false;
        run.rings.push({ x: b.x, y: b.y, r0: 22, r1: 470, r: 22, life: 0.95, maxLife: 0.95, color: "#ff2f5e", w: 12 });
        run.shake = 16;
        Sound.slam();
      } else {
        b.state = "idle";
        b.atkCd = 2.7;
        for (let i = -2; i <= 2; i++) {
          const a = Math.atan2(dy, dx) + i * 0.19;
          run.ebullets.push({
            x: b.x + Math.cos(a) * b.r,
            y: b.y + Math.sin(a) * b.r,
            vx: Math.cos(a) * 185,
            vy: Math.sin(a) * 185,
            r: 11,
            dmg: 20,
            life: 6,
            unblockable: true,
            heavy: true,
            color: "#ff2f5e",
          });
        }
        Sound.pulse();
      }
      return;
    }

    if (b.state === "beam") {
      b.beamT -= dt;
      b.beamA += dt * 1.05;
      b.beamHitCd = Math.max(0, b.beamHitCd - dt);
      const ex = b.x + Math.cos(b.beamA) * 760;
      const ey = b.y + Math.sin(b.beamA) * 760;
      if (b.beamHitCd <= 0 && distToSegment(p.x, p.y, b.x, b.y, ex, ey) < 18 + p.r) {
        b.beamHitCd = 0.4;
        hurtPlayer(18, true);
        if (state.mode !== "playing") return;
      }
      if (b.beamT <= 0) {
        b.state = "idle";
        b.atkCd = 2.8;
      }
      return;
    }

    if (b.state === "slam") {
      b.slamR += dt * 620;
      if (!b.slamHit && Math.abs(Math.hypot(p.x - b.x, p.y - b.y) - b.slamR) < 26 + p.r) {
        b.slamHit = true;
        hurtPlayer(22, true);
        if (state.mode !== "playing") return;
      }
      if (b.slamR > 470) {
        b.state = "idle";
        b.atkCd = 2.9;
      }
    }
  }

  /* ---------------- relic core / omega laser ---------------- */
  function updateRelics(dt) {
    const p = run.player;

    for (let i = run.relics.length - 1; i >= 0; i--) {
      const r = run.relics[i];
      if (Math.hypot(p.x - r.x, p.y - r.y) < p.r + 26) {
        run.relics.splice(i, 1);
        p.relic = 1;
        p.relicT = 0.6;
        p.relicActive = 0;
        burst(r.x, r.y, 26, "#ffcf5c", 280);
        Sound.relic();
      }
    }

    if (!p.relic) return;

    if (p.relicActive > 0) {
      p.relicActive -= dt;
      p.relicAng += dt * 3.1;
      const ex = p.x + Math.cos(p.relicAng) * 460;
      const ey = p.y + Math.sin(p.relicAng) * 460;
      for (let i = 0; i < run.enemies.length; i++) {
        const e = run.enemies[i];
        if (e.dead) continue;
        if (e.relicCd > 0) continue;
        if (distToSegment(e.x, e.y, p.x, p.y, ex, ey) < 16 + e.r) {
          e.relicCd = 0.18;
          damageEnemy(e, 16, true);
        }
      }
      if (p.relicActive <= 0) p.relicT = 5.5;
    } else {
      p.relicT -= dt;
      if (p.relicT <= 0) {
        p.relicActive = 1.9;
        p.relicAng = Math.random() * TAU;
        Sound.laser();
      }
    }
  }

  function fireWeapon() {
    const p = run.player;
    const target = nearestEnemy(p.x, p.y, 430);
    if (!target) {
      p.fireT = 0;
      return;
    }
    p.fireT = p.fireCd;
    const base = Math.atan2(target.y - p.y, target.x - p.x);
    const n = p.proj;
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * 0.14;
      run.bullets.push({
        x: p.x + Math.cos(a) * 18,
        y: p.y + Math.sin(a) * 18,
        vx: Math.cos(a) * 640,
        vy: Math.sin(a) * 640,
        r: 5,
        dmg: 9 * p.dmg,
        pierce: p.pierce,
        life: 0.66,
        hit: [],
      });
    }
    Sound.shoot();
  }

  function fireEnemyBullet(e) {
    const p = run.player;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    run.ebullets.push({
      x: e.x,
      y: e.y,
      vx: (dx / d) * 168,
      vy: (dy / d) * 168,
      r: 7,
      dmg: e.dmg,
      life: 5,
      color: "#e77bff",
    });
  }

  /* ---------------- update ---------------- */
  function update(dt) {
    const p = run.player;
    run.time += dt;

    const wave = 1 + Math.floor(run.time / 30);
    if (wave !== run.wave) {
      run.wave = wave;
      run.banner = 1.8;
    }

    // ---- boss schedule (2 minute marks)
    if (run.warn > 0) run.warn = Math.max(0, run.warn - dt);
    if (run.bossPending > 0) {
      run.bossPending -= dt;
      if (run.bossPending <= 0) spawnBoss();
    } else if (!run.boss && run.time >= run.nextBoss) {
      run.bossPending = 2.4;
      run.warn = 2.4;
      Sound.bossWarn();
    }

    // ---- input
    let mx = (keys["d"] || keys["arrowright"] ? 1 : 0) - (keys["a"] || keys["arrowleft"] ? 1 : 0);
    let my = (keys["s"] || keys["arrowdown"] ? 1 : 0) - (keys["w"] || keys["arrowup"] ? 1 : 0);
    if (joy.active) {
      mx = joy.x;
      my = joy.y;
    }
    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }
    if (p.dashT > 0) {
      p.dashT -= dt;
      p.x += p.dashVX * dt;
      p.y += p.dashVY * dt;
      if (run.parts.length < 200) {
        run.parts.push({ x: p.x, y: p.y, vx: rand(-20, 20), vy: rand(-20, 20), life: 0.3, max: 0.3, color: "#8ffcff", size: rand(2, 4) });
      }
    } else {
      p.x += mx * p.speed * dt;
      p.y += my * p.speed * dt;
    }
    if (Math.abs(mx) > 0.06) p.facing = mx > 0 ? 1 : -1;

    p.iframe = Math.max(0, p.iframe - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);

    // ---- camera
    const follow = Math.min(1, dt * 11);
    run.camX += (p.x - run.camX) * follow;
    run.camY += (p.y - run.camY) * follow;

    // ---- spawns
    run.spawnT -= dt;
    if (run.spawnT <= 0) {
      const interval = Math.max(0.26, 1.0 - (run.wave - 1) * 0.085);
      run.spawnT = interval * rand(0.8, 1.3);
      if (run.enemies.length < 165) {
        const burstCount = Math.min(4, 1 + Math.floor(run.wave / 5));
        for (let i = 0; i < burstCount; i++) spawnEnemy(pickType(run.wave));
      }
    }

    updateWeapon(dt);
    updateShield(dt);
    updateGadgets(dt);
    updateBullets(dt);
    updateHazards(dt);
    updateEnemies(dt);
    if (state.mode !== "playing") return;
    updateBoss(dt);
    updateEnemyBullets(dt);
    updateGems(dt);
    updateRelics(dt);
    if (state.mode !== "playing") return;
    updateRings(dt);
    updateArcs(dt);
    updateEffects(dt);

    run.shake = Math.max(0, run.shake - dt * 30);
    run.flash = Math.max(0, run.flash - dt);
    run.banner = Math.max(0, run.banner - dt);
    run.pierce = Math.max(0, run.pierce - dt);

    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.1;
      syncHud();
    }
  }

  function updateWeapon(dt) {
    const p = run.player;

    if (p.aura > 0) {
      p.auraT -= dt;
      if (p.auraT <= 0) {
        p.auraT = 0.35;
        const radius = 58 + p.aura * 16;
        for (let i = 0; i < run.enemies.length; i++) {
          const e = run.enemies[i];
          if (e.dead) continue;
          if (Math.hypot(e.x - p.x, e.y - p.y) < radius + e.r) {
            damageEnemy(e, 6 + 4 * p.aura, false);
          }
        }
      }
    }

    p.fireT -= dt;
    if (p.fireT <= 0) fireWeapon();
  }

  function updateBullets(dt) {
    const p = run.player;
    for (let i = run.bullets.length - 1; i >= 0; i--) {
      const b = run.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      let gone = b.life <= 0;
      if (!gone) {
        for (let j = 0; j < run.enemies.length; j++) {
          const e = run.enemies[j];
          if (e.dead || b.hit.indexOf(e) !== -1) continue;
          if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + b.r) {
            b.hit.push(e);
            damageEnemy(e, b.dmg, true);
            burst(b.x, b.y, 3, "#a8f3ff", 110);
            if (b.pierce > 0) b.pierce -= 1;
            else gone = true;
            break;
          }
        }
      }
      if (!gone && Math.hypot(b.x - p.x, b.y - p.y) > 1400) gone = true;
      if (gone) run.bullets.splice(i, 1);
    }
  }

  function updateEnemyBullets(dt) {
    const p = run.player;
    for (let i = run.ebullets.length - 1; i >= 0; i--) {
      const b = run.ebullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      let gone = b.life <= 0;
      if (!gone && !b.unblockable && p.shield && p.shieldCharges > 0) {
        const info = shieldInfo(p);
        const pts = shieldPoints(p, info);
        for (let k = 0; k < pts.length; k++) {
          if (Math.hypot(b.x - pts[k][0], b.y - pts[k][1]) < info.orbR + b.r) {
            breakShieldCharge();
            burst(b.x, b.y, 6, "#7df9ff", 170);
            Sound.shieldHit();
            gone = true;
            break;
          }
        }
      }
      if (!gone && Math.hypot(b.x - p.x, b.y - p.y) < p.r + b.r) {
        hurtPlayer(b.dmg, !!b.unblockable);
        gone = true;
        if (state.mode !== "playing") return;
      }
      if (!gone && Math.hypot(b.x - p.x, b.y - p.y) > 1600) gone = true;
      if (gone) run.ebullets.splice(i, 1);
    }
  }

  function updateEnemies(dt) {
    const p = run.player;
    const list = run.enemies;
    const cryoR = p.cryo ? 95 + p.cryo * 18 : 0;
    const cryoSlow = p.cryo ? Math.min(0.32, 0.25 + (p.cryo - 1) * 0.035) : 0;

    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead) continue;

      e.flash = Math.max(0, e.flash - dt);
      e.hitCd = Math.max(0, e.hitCd - dt);
      e.shieldCd = Math.max(0, e.shieldCd - dt);
      e.relicCd = Math.max(0, e.relicCd - dt);
      e.rot += dt * 1.4;

      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d;
      const ny = dy / d;

      let speed = e.boss ? 0 : e.speed;
      if (cryoR && !e.boss && d < cryoR + e.r) speed *= 1 - cryoSlow;

      if (e.type === "charger") {
        if (e.dashT > 0) {
          e.dashT -= dt;
          e.x += e.dashVX * dt;
          e.y += e.dashVY * dt;
          speed = 0;
          if (run.parts.length < 200 && Math.random() < 0.35) {
            run.parts.push({ x: e.x, y: e.y, vx: rand(-30, 30), vy: rand(-30, 30), life: 0.25, max: 0.25, color: "#ffb52e", size: rand(1.5, 3) });
          }
        } else if (e.windT > 0) {
          e.windT -= dt;
          speed = 0;
          if (e.windT <= 0) {
            e.dashT = 0.36;
            e.dashVX = Math.cos(e.aimA) * 610;
            e.dashVY = Math.sin(e.aimA) * 610;
          }
        } else {
          e.dashCd -= dt;
          if (e.dashCd <= 0 && d < 470) {
            e.windT = 0.7;
            e.aimA = Math.atan2(dy, dx);
            e.dashCd = rand(2.6, 3.8);
          }
        }
      } else if (e.type === "spitter") {
        e.shootT -= dt;
        if (d < 190) speed = -e.speed * 0.8;
        else if (d < 340) speed *= 0.15;
        if (e.tele > 0) {
          e.tele -= dt;
          speed = 0;
          if (e.tele <= 0) {
            e.tele = 0;
            if (d < 520) fireEnemyBullet(e);
            e.shootT = rand(2.3, 3.2);
          }
        } else if (d < 430 && e.shootT <= 0) {
          e.tele = 0.45;
        }
      } else if (e.type === "bomber") {
        e.shootT -= dt;
        if (d < 250) speed = -e.speed * 0.5;
        else if (d < 380) speed *= 0.2;
        if (e.shootT <= 0 && d < 440) {
          e.shootT = rand(2.4, 3.3);
          lobHazard(e);
        }
      }

      if (e.knockX || e.knockY) {
        e.x += e.knockX * dt;
        e.y += e.knockY * dt;
        const decay = Math.max(0, 1 - 7 * dt);
        e.knockX *= decay;
        e.knockY *= decay;
        if (Math.abs(e.knockX) < 2) e.knockX = 0;
        if (Math.abs(e.knockY) < 2) e.knockY = 0;
      }

      e.x += nx * speed * dt;
      e.y += ny * speed * dt;

      const dd = Math.hypot(p.x - e.x, p.y - e.y) || 1;
      if (dd < e.r + p.r + 1 && e.hitCd <= 0) {
        e.hitCd = 0.75;
        if (!e.boss && p.shield && p.shieldCharges > 0) {
          breakShieldCharge();
          burst(e.x, e.y, 7, "#7df9ff", 170);
          Sound.shieldHit();
          e.x += ((e.x - p.x) / dd) * 30;
          e.y += ((e.y - p.y) / dd) * 30;
          e.knockX = ((e.x - p.x) / dd) * 200;
          e.knockY = ((e.y - p.y) / dd) * 200;
          damageEnemy(e, 6, true);
        } else {
          hurtPlayer(e.dmg, !!e.boss);
          if (state.mode !== "playing") return;
        }
      }
    }

    // separation so the horde doesn't stack on one pixel
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dead) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.dead) continue;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const min = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 > min * min || d2 < 0.0001) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) * 0.5;
        dx /= d;
        dy /= d;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      }
    }

    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e.dead) {
        list.splice(i, 1);
      } else if (Math.hypot(e.x - p.x, e.y - p.y) > 2400) {
        list.splice(i, 1);
      }
    }
  }

  function updateGems(dt) {
    const p = run.player;
    for (let i = run.gems.length - 1; i >= 0; i--) {
      const g = run.gems[i];
      const dx = p.x - g.x;
      const dy = p.y - g.y;
      const d = Math.hypot(dx, dy) || 1;

      if (!g.pulled && d < p.magnet) g.pulled = true;
      if (g.pulled) {
        g.sp = Math.min(700, g.sp + 1500 * dt);
        g.x += (dx / d) * g.sp * dt;
        g.y += (dy / d) * g.sp * dt;
      }

      if (d < p.r + 11) {
        const value = g.v;
        run.gems.splice(i, 1);
        gainXp(value);
        if (state.mode !== "playing") return;
      }
    }
  }

  function updateEffects(dt) {
    for (let i = run.parts.length - 1; i >= 0; i--) {
      const part = run.parts[i];
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.vx *= 1 - 3 * dt;
      part.vy *= 1 - 3 * dt;
      part.life -= dt;
      if (part.life <= 0) run.parts.splice(i, 1);
    }
    for (let i = run.nums.length - 1; i >= 0; i--) {
      const n = run.nums[i];
      n.y += n.vy * dt;
      n.vy += 40 * dt;
      n.life -= dt;
      if (n.life <= 0) run.nums.splice(i, 1);
    }
  }

  /* ---------------- HUD ---------------- */
  function syncHud() {
    if (!run) return;
    const p = run.player;
    const hpPct = Math.max(0, Math.min(1, p.hp / p.maxHp)) * 100;
    const xpPct = Math.max(0, Math.min(1, run.xp / run.xpNext)) * 100;

    el.hpBar.style.width = hpPct.toFixed(1) + "%";
    el.xpBar.style.width = xpPct.toFixed(1) + "%";
    el.hpText.textContent = Math.ceil(p.hp) + " / " + Math.round(p.maxHp);
    el.hudLevel.textContent = String(run.level);
    el.hudKills.textContent = run.kills + " KILLS";
    el.hudTime.textContent = fmtTime(run.time);
    el.hudWave.textContent = "WAVE " + run.wave;

    const boss = run.boss;
    if (boss && !boss.dead) {
      el.bossBar.hidden = false;
      el.bossFill.style.width = Math.max(0, (boss.hp / boss.maxHp) * 100).toFixed(1) + "%";
      el.bossName.textContent = "DUSK WARDEN" + (run.bossCount > 1 ? " // " + run.bossCount : "");
    } else {
      el.bossBar.hidden = true;
    }

    el.relicSlot.hidden = !p.relic;
    const canDash = p.thruster > 0;
    el.dashBtn.hidden = !canDash;
    el.dashBtn.classList.toggle("cooling", p.dashCd > 0.2);
  }

  /* ---------------- render ---------------- */
  function poly(x, y, r, sides, rot) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i * TAU) / sides;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawGrid(camX, camY) {
    const TILE = 58;
    const left = camX - W / 2;
    const top = camY - H / 2;
    const x0 = Math.floor(left / TILE) * TILE;
    const y0 = Math.floor(top / TILE) * TILE;

    // scattered dungeon tiles
    for (let x = x0; x < left + W + TILE; x += TILE) {
      for (let y = y0; y < top + H + TILE; y += TILE) {
        const h = ((x / TILE) * 73856093) ^ ((y / TILE) * 19349663);
        const v = (h & 1023) / 1023;
        if (v > 0.963) {
          ctx.fillStyle = "rgba(110,80,255,0.055)";
          ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
        } else if (v < 0.028) {
          ctx.fillStyle = "rgba(99,246,255,0.045)";
          ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
        }
      }
    }

    ctx.strokeStyle = "rgba(96,140,255,0.075)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = x0; x < left + W + TILE; x += TILE) {
      ctx.moveTo(x, top - TILE);
      ctx.lineTo(x, top + H + TILE);
    }
    for (let y = y0; y < top + H + TILE; y += TILE) {
      ctx.moveTo(left - TILE, y);
      ctx.lineTo(left + W + TILE, y);
    }
    ctx.stroke();
  }

  function drawGems() {
    const pulse = 1 + Math.sin(performance.now() / 220) * 0.08;
    for (let i = 0; i < run.gems.length; i++) {
      const g = run.gems[i];
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = "rgba(139,255,176,0.22)";
      ctx.fillRect(-8, -8, 16, 16);
      ctx.fillStyle = "#8bffb0";
      const s = 5 * pulse;
      ctx.fillRect(-s, -s, s * 2, s * 2);
      ctx.restore();
    }
  }

  function drawAura() {
    const p = run.player;
    if (!p.aura) return;
    const radius = 58 + p.aura * 16 + Math.sin(performance.now() / 320) * 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, TAU);
    ctx.fillStyle = "rgba(139,255,176,0.055)";
    ctx.fill();
    ctx.strokeStyle = "rgba(139,255,176,0.34)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawShield() {
    const p = run.player;
    if (!p.shield) return;
    const info = shieldInfo(p);
    const pts = shieldPoints(p, info);
    const active = p.shieldCharges > 0;
    const dim = p.shieldFlash > 0 ? 1 : active ? 0.85 : 0.28;

    ctx.beginPath();
    ctx.arc(p.x, p.y, info.radius, 0, TAU);
    ctx.strokeStyle = "rgba(125,249,255," + (0.08 * dim).toFixed(3) + ")";
    ctx.lineWidth = 1;
    ctx.stroke();

    if (!active) {
      const prog = 1 - Math.max(0, p.shieldRe) / info.recharge;
      ctx.beginPath();
      ctx.arc(p.x, p.y, info.radius + 6, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0, Math.min(1, prog)));
      ctx.strokeStyle = "rgba(125,249,255,0.55)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    for (let i = 0; i < pts.length; i++) {
      const sx = pts[i][0];
      const sy = pts[i][1];

      ctx.beginPath();
      ctx.arc(sx, sy, info.orbR + 9, 0, TAU);
      ctx.fillStyle = "rgba(125,249,255," + (0.09 * dim).toFixed(3) + ")";
      ctx.fill();

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.shieldAng * 2 + i);
      poly(0, 0, info.orbR, 6, 0);
      ctx.globalAlpha = active ? 1 : 0.4;
      ctx.fillStyle = "rgba(13,43,51,0.92)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = p.shieldFlash > 0 ? "#ffffff" : "#7df9ff";
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-info.orbR * 0.55, 0);
      ctx.lineTo(info.orbR * 0.55, 0);
      ctx.strokeStyle = "rgba(216,253,255,0.6)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // charge pips under the player
    for (let i = 0; i < info.maxCharges; i++) {
      ctx.beginPath();
      ctx.arc(p.x - 7 + i * 14, p.y + info.radius + 12, 3, 0, TAU);
      ctx.fillStyle = i < p.shieldCharges ? "#7df9ff" : "rgba(125,249,255,0.2)";
      ctx.fill();
    }
  }

  function drawEnemies() {
    const p = run.player;
    const cryoR = p.cryo ? 95 + p.cryo * 18 : 0;

    for (let i = 0; i < run.enemies.length; i++) {
      const e = run.enemies[i];
      if (e.boss) {
        drawBossBody(e);
        continue;
      }
      const t = TYPES[e.type];

      if (e.type === "spitter") {
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r + 5, 0, TAU);
        ctx.strokeStyle = "rgba(231,123,255,0.32)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (e.type === "charger" && e.windT > 0) {
        const k = 1 - e.windT / 0.7;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(e.aimA) * 430, e.y + Math.sin(e.aimA) * 430);
        ctx.strokeStyle = "rgba(255,70,90," + (0.3 + k * 0.55).toFixed(3) + ")";
        ctx.lineWidth = 1.5 + k * 2.5;
        ctx.setLineDash([10, 8]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (e.type === "spitter" && e.tele > 0) {
        const k = 1 - e.tele / 0.45;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r + 12 + (1 - k) * 18, 0, TAU);
        ctx.strokeStyle = "rgba(231,123,255," + (0.35 + k * 0.5).toFixed(3) + ")";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      poly(e.x, e.y, e.r, t.sides, e.rot);
      ctx.fillStyle = t.fill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = e.flash > 0 ? "#ffffff" : t.edge;
      ctx.stroke();

      if (e.type === "brute" || e.type === "spitter" || e.type === "bomber") {
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * 0.35, 0, TAU);
        ctx.fillStyle = t.edge;
        ctx.globalAlpha = 0.75;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      if (cryoR && Math.hypot(e.x - p.x, e.y - p.y) < cryoR + e.r) {
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r + 3, 0, TAU);
        ctx.strokeStyle = "rgba(160,235,255,0.5)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      if (e.hp < e.maxHp) {
        const w = e.r * 2;
        const pct = Math.max(0, e.hp / e.maxHp);
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w, 3);
        ctx.fillStyle = t.edge;
        ctx.fillRect(e.x - w / 2, e.y - e.r - 9, w * pct, 3);
      }
    }
  }

  function drawBossBody(e) {
    const t = performance.now() / 1000;
    const pulse = 1 + Math.sin(t * 3) * 0.035;

    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r + 26, 0, TAU);
    ctx.fillStyle = "rgba(255,40,80,0.07)";
    ctx.fill();

    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.rot);
    for (let i = 0; i < 8; i++) {
      const a = i * (TAU / 8);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * e.r * 0.85, Math.sin(a) * e.r * 0.85);
      ctx.lineTo(Math.cos(a) * e.r * 1.42, Math.sin(a) * e.r * 1.42);
      ctx.lineWidth = 6;
      ctx.strokeStyle = "rgba(255,45,90,0.42)";
      ctx.stroke();
    }
    poly(0, 0, e.r * pulse, 7, 0);
    ctx.fillStyle = e.flash > 0 ? "#ffe2e8" : "#1a0410";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#ff2f5e";
    ctx.stroke();
    poly(0, 0, e.r * 0.55, 7, Math.PI / 7);
    ctx.fillStyle = "rgba(255,47,94,0.3)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255,185,195,0.65)";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, e.r * 0.2, 0, TAU);
    ctx.fillStyle = "#ffe3e8";
    ctx.fill();
    ctx.restore();
  }

  function drawFrost() {
    const p = run.player;
    if (!p.cryo) return;
    const radius = 95 + p.cryo * 18;
    const t = performance.now() / 700;

    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, TAU);
    ctx.fillStyle = "rgba(120,220,255,0.045)";
    ctx.fill();
    ctx.strokeStyle = "rgba(160,235,255,0.24)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const a = t * 0.6 + (i * TAU) / 8;
      const rr = radius - 7;
      ctx.save();
      ctx.translate(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr);
      ctx.rotate(a + Math.PI / 4);
      ctx.fillStyle = "rgba(195,245,255,0.45)";
      ctx.fillRect(-2, -5, 4, 10);
      ctx.restore();
    }
  }

  function drawHazards() {
    for (let i = 0; i < run.hazards.length; i++) {
      const h = run.hazards[i];
      const k = 1 - Math.max(0, h.t) / h.fuse;
      const pulse = 0.5 + Math.sin(performance.now() / 90) * 0.5;

      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r, 0, TAU);
      ctx.fillStyle = "rgba(255,120,40," + (0.07 + k * 0.15).toFixed(3) + ")";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,150,60," + (0.35 + k * 0.5).toFixed(3) + ")";
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r * Math.min(1, k), 0, TAU);
      ctx.fillStyle = "rgba(255,90,40,0.16)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(h.x, h.y, 6 + pulse * 3, 0, TAU);
      ctx.fillStyle = "rgba(255,170,80,0.85)";
      ctx.fill();
    }
  }

  function drawRings() {
    for (let i = 0; i < run.rings.length; i++) {
      const r = run.rings[i];
      const a = Math.max(0, r.life / r.maxLife);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, TAU);
      ctx.globalAlpha = a * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, r.w * a);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function drawArcs() {
    for (let i = 0; i < run.arcs.length; i++) {
      const arc = run.arcs[i];
      const a = Math.max(0, arc.life / arc.maxLife);
      ctx.globalAlpha = a;
      ctx.strokeStyle = "rgba(125,249,255,0.35)";
      ctx.lineWidth = 7;
      ctx.beginPath();
      for (let k = 0; k < arc.segs.length; k++) {
        const s = arc.segs[k];
        ctx.moveTo(s[0], s[1]);
        ctx.lineTo(s[2], s[3]);
      }
      ctx.stroke();
      ctx.strokeStyle = "#e6fdff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = 0; k < arc.segs.length; k++) {
        const s = arc.segs[k];
        ctx.moveTo(s[0], s[1]);
        ctx.lineTo(s[2], s[3]);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function drawRelics() {
    const t = performance.now() / 1000;
    for (let i = 0; i < run.relics.length; i++) {
      const r = run.relics[i];
      const pulse = 1 + Math.sin(t * 4) * 0.12;

      ctx.beginPath();
      ctx.arc(r.x, r.y, 30 * pulse, 0, TAU);
      ctx.fillStyle = "rgba(255,207,92,0.13)";
      ctx.fill();

      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(t * 1.4);
      poly(0, 0, 15 * pulse, 6, 0);
      ctx.fillStyle = "#2a0c08";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#ffcf5c";
      ctx.stroke();
      poly(0, 0, 7 * pulse, 6, Math.PI / 6);
      ctx.fillStyle = "#ff4d6d";
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(r.x, r.y, 46, 0, TAU);
      ctx.strokeStyle = "rgba(255,207,92," + (0.12 + Math.sin(t * 3) * 0.08).toFixed(3) + ")";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function drawRelicLaser() {
    const p = run.player;
    if (!p.relic || p.relicActive <= 0) return;
    const ex = p.x + Math.cos(p.relicAng) * 460;
    const ey = p.y + Math.sin(p.relicAng) * 460;

    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(ex, ey);
    ctx.strokeStyle = "rgba(255,90,110,0.16)";
    ctx.lineWidth = 36;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,190,90,0.55)";
    ctx.lineWidth = 14;
    ctx.stroke();
    ctx.strokeStyle = "#fff6d8";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 11, 0, TAU);
    ctx.fillStyle = "#ffcf5c";
    ctx.fill();
    ctx.restore();
  }

  function drawBossAttacks() {
    const b = run.boss;
    if (!b) return;

    if (b.state === "beamWarn" || b.state === "beam") {
      const active = b.state === "beam";
      const a = active ? b.beamA : b.aimA;
      const ex = b.x + Math.cos(a) * 760;
      const ey = b.y + Math.sin(a) * 760;

      ctx.save();
      ctx.lineCap = "round";
      if (active) {
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(ex, ey);
        ctx.strokeStyle = "rgba(255,30,70,0.15)";
        ctx.lineWidth = 54;
        ctx.stroke();
        ctx.strokeStyle = "rgba(255,40,80,0.55)";
        ctx.lineWidth = 22;
        ctx.stroke();
        ctx.strokeStyle = "#ffd0d8";
        ctx.lineWidth = 6;
        ctx.stroke();
      } else {
        ctx.globalAlpha = 0.55 + Math.sin(performance.now() / 60) * 0.3;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(ex, ey);
        ctx.strokeStyle = "rgba(255,60,90,0.85)";
        ctx.lineWidth = 2;
        ctx.setLineDash([14, 10]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    if (b.state === "slamWarn") {
      const k = 1 - Math.max(0, b.warnT) / 0.75;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 470, 0, TAU);
      ctx.strokeStyle = "rgba(255,60,90," + (0.2 + k * 0.45).toFixed(3) + ")";
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 12]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (b.state === "volleyWarn") {
      const k = 1 - Math.max(0, b.warnT) / 0.6;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r + 10 + k * 30, 0, TAU);
      ctx.fillStyle = "rgba(255,40,80," + (0.1 + k * 0.32).toFixed(3) + ")";
      ctx.fill();
    }
  }

  function drawPlayer() {
    const p = run.player;
    if (p.iframe > 0 && Math.floor(p.iframe * 22) % 2 === 0) return;

    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 13, 0, TAU);
    ctx.fillStyle = "rgba(99,246,255,0.10)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, TAU);
    ctx.fillStyle = p.hitFlash > 0 ? "#5a1024" : "#0d2b33";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#7df9ff";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 0.44, 0, TAU);
    ctx.fillStyle = "#d8fdff";
    ctx.fill();

    // facing notch
    ctx.beginPath();
    ctx.moveTo(p.x + p.facing * (p.r + 8), p.y);
    ctx.lineTo(p.x + p.facing * (p.r + 2), p.y - 5);
    ctx.lineTo(p.x + p.facing * (p.r + 2), p.y + 5);
    ctx.closePath();
    ctx.fillStyle = "#7df9ff";
    ctx.fill();
  }

  function drawBullets() {
    for (let i = 0; i < run.bullets.length; i++) {
      const b = run.bullets[i];
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r + 3, 0, TAU);
      ctx.fillStyle = "rgba(99,246,255,0.16)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fillStyle = "#c8faff";
      ctx.fill();
    }
    for (let i = 0; i < run.ebullets.length; i++) {
      const b = run.ebullets[i];
      const col = b.color || "#3ef0c0";
      const glow = b.heavy ? 0.34 : 0.2;
      const halo = b.heavy ? b.r + 7 : b.r + 2;
      ctx.globalAlpha = glow;
      ctx.beginPath();
      ctx.arc(b.x, b.y, halo, 0, TAU);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fillStyle = col;
      ctx.fill();
      if (b.unblockable) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r + 3, 0, TAU);
        ctx.strokeStyle = "rgba(255,220,225,0.7)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  function drawParticles() {
    for (let i = 0; i < run.parts.length; i++) {
      const part = run.parts[i];
      const a = Math.max(0, part.life / part.max);
      ctx.globalAlpha = a;
      ctx.fillStyle = part.color;
      ctx.fillRect(part.x - part.size / 2, part.y - part.size / 2, part.size, part.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawNumbers() {
    ctx.font = "bold 13px ui-monospace, Menlo, Consolas, monospace";
    ctx.textAlign = "center";
    for (let i = 0; i < run.nums.length; i++) {
      const n = run.nums[i];
      ctx.globalAlpha = Math.max(0, n.life / n.max);
      ctx.fillStyle = n.color;
      ctx.fillText(n.text, n.x, n.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
  }

  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = "#06060c";
    ctx.fillRect(0, 0, W, H);

    const camX = run ? run.camX : 0;
    const camY = run ? run.camY : 0;
    const shake = run ? run.shake : 0;
    const ox = shake ? (Math.random() * 2 - 1) * shake : 0;
    const oy = shake ? (Math.random() * 2 - 1) * shake : 0;

    ctx.save();
    ctx.translate(W / 2 - camX + ox, H / 2 - camY + oy);

    drawGrid(camX, camY);

    if (run) {
      drawGems();
      drawRelics();
      drawHazards();
      drawAura();
      drawFrost();
      drawShield();
      drawRings();
      drawEnemies();
      drawBossAttacks();
      drawPlayer();
      drawBullets();
      drawArcs();
      drawRelicLaser();
      drawParticles();
      drawNumbers();
    }

    ctx.restore();

    if (run && run.flash > 0) {
      ctx.fillStyle = "rgba(255,40,80," + (run.flash * 0.55).toFixed(3) + ")";
      ctx.fillRect(0, 0, W, H);
    }

    if (run && run.warn > 0 && state.mode === "playing") {
      const pulse = 0.55 + Math.sin(performance.now() / 110) * 0.45;
      ctx.globalAlpha = Math.min(1, run.warn);
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255,40,80," + (0.14 * pulse).toFixed(3) + ")";
      ctx.fillRect(0, H * 0.34, W, 52);
      ctx.fillStyle = "#ff4d6d";
      ctx.font = "bold 19px ui-monospace, Menlo, Consolas, monospace";
      ctx.fillText("!! ANOMALY INBOUND !!", W / 2, H * 0.34 + 24);
      ctx.fillStyle = "rgba(255,170,180,0.9)";
      ctx.font = "bold 9px ui-monospace, Menlo, Consolas, monospace";
      ctx.fillText("UNBLOCKABLE FORCE \u00b7 DODGE MANUALLY", W / 2, H * 0.34 + 42);
      ctx.globalAlpha = 1;
      ctx.textAlign = "left";
    }

    if (run && run.pierce > 0) {
      ctx.globalAlpha = Math.min(1, run.pierce * 1.4);
      ctx.textAlign = "center";
      ctx.fillStyle = "#ff4d6d";
      ctx.font = "bold 17px ui-monospace, Menlo, Consolas, monospace";
      ctx.fillText("SHIELD PIERCED!", W / 2, H * 0.3);
      ctx.globalAlpha = 1;
      ctx.textAlign = "left";
    }

    if (run && run.banner > 0 && state.mode === "playing") {
      ctx.globalAlpha = Math.min(1, run.banner);
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffcf5c";
      ctx.font = "bold 20px ui-monospace, Menlo, Consolas, monospace";
      ctx.fillText("WAVE " + run.wave, W / 2, H * 0.26);
      ctx.globalAlpha = 1;
      ctx.textAlign = "left";
    }
  }

  /* ---------------- main loop ---------------- */
  let last = performance.now();

  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;

    if (state.mode === "playing") update(dt);
    render();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  /* ---------------- input ---------------- */
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (k === "arrowup" || k === "arrowdown" || k === "arrowleft" || k === "arrowright" || k === " ") {
      e.preventDefault();
    }
    if (k === " ") tryDash();
  });

  window.addEventListener("keyup", (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  window.addEventListener("blur", () => {
    for (const k in keys) keys[k] = false;
    joy.active = false;
    joy.x = 0;
    joy.y = 0;
    joy.id = null;
    el.knob.style.transform = "translate(-50%,-50%)";
  });

  /* joystick */
  const JOY_MAX = 44;

  function moveJoy(e) {
    const rect = el.stick.getBoundingClientRect();
    let dx = e.clientX - (rect.left + rect.width / 2);
    let dy = e.clientY - (rect.top + rect.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > JOY_MAX) {
      dx = (dx / d) * JOY_MAX;
      dy = (dy / d) * JOY_MAX;
    }
    joy.x = dx / JOY_MAX;
    joy.y = dy / JOY_MAX;
    el.knob.style.transform =
      "translate(calc(-50% + " + dx.toFixed(1) + "px), calc(-50% + " + dy.toFixed(1) + "px))";
  }

  el.stick.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    Sound.init();
    joy.active = true;
    joy.id = e.pointerId;
    try {
      el.stick.setPointerCapture(e.pointerId);
    } catch (err) {}
    moveJoy(e);
  });

  el.stick.addEventListener("pointermove", (e) => {
    if (joy.active && e.pointerId === joy.id) moveJoy(e);
  });

  function releaseJoy(e) {
    if (e.pointerId !== joy.id) return;
    joy.active = false;
    joy.x = 0;
    joy.y = 0;
    joy.id = null;
    el.knob.style.transform = "translate(-50%,-50%)";
  }

  el.stick.addEventListener("pointerup", releaseJoy);
  el.stick.addEventListener("pointercancel", releaseJoy);
  el.stick.addEventListener("lostpointercapture", releaseJoy);

  /* mute */
  el.muteBtn.addEventListener("click", () => {
    save.muted = !save.muted;
    persist();
    el.muteBtn.innerHTML = save.muted ? "SND&#8202;OFF" : "SND&#8202;ON";
    if (!save.muted) {
      Sound.init();
      Sound.buy();
    }
  });

  el.dashBtn.addEventListener("click", () => {
    Sound.init();
    tryDash();
  });

  /* buttons */
  el.pickTouch.addEventListener("click", () => pickInput("touch"));
  el.pickKeys.addEventListener("click", () => pickInput("keyboard"));
  el.inputChange.addEventListener("click", showInputPick);

  el.startBtn.addEventListener("click", startRun);
  el.retryBtn.addEventListener("click", startRun);
  el.menuBtn.addEventListener("click", backToMenu);

  /* tab hidden = pause the simulation implicitly (rAF throttles anyway) */
  document.addEventListener("visibilitychange", () => {
    last = performance.now();
  });

  /* ---------------- boot ---------------- */
  renderMenu();
})();
