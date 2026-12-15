(() => {
  "use strict";

  const mainCanvas = document.getElementById("gameCanvas");
  const mainCtx = mainCanvas.getContext("2d");
  const previewCanvas = document.getElementById("previewCanvas");
  const previewCtx = previewCanvas.getContext("2d");
  const miniCanvas = document.getElementById("minimapCanvas");
  const miniCtx = miniCanvas.getContext("2d");

  // World dimensions (wide pastoral sky + flat meadow ground)
  const WORLD_W = 3400;
  const WORLD_H = 1480;
  const GROUND_Y = 1388;
  const BARN_X = WORLD_W * 0.5;
  const MAX_BULLETS = 15;
  const MAX_MISSILES = 2;

  const BOT_NAMES = [
    "Falcon", "Baron", "Viper", "Spitfire", "Comet",
    "Zephyr", "Hawk", "Maverick", "Kestrel", "Mirage", "Corsair", "Mustang",
  ];

  const PALETTE = [
    { name: "red", body: "#e11d48", light: "#fb7185", wing: "#9f1239", trim: "#fde047", stripe: "#fff7ed", pill: "#e11d48" },
    { name: "teal", body: "#0d9488", light: "#2dd4bf", wing: "#115e59", trim: "#fde68a", stripe: "#f0fdfa", pill: "#0d9488" },
    { name: "purple", body: "#7c3aed", light: "#a78bfa", wing: "#5b21b6", trim: "#fde047", stripe: "#f5f3ff", pill: "#7c3aed" },
    { name: "blue", body: "#2563eb", light: "#60a5fa", wing: "#1e40af", trim: "#fef08a", stripe: "#eff6ff", pill: "#2563eb" },
    { name: "pink", body: "#db2777", light: "#f472b6", wing: "#9d174d", trim: "#fef08a", stripe: "#fdf2f8", pill: "#db2777" },
    { name: "amber", body: "#d97706", light: "#fbbf24", wing: "#92400e", trim: "#fef3c7", stripe: "#fffbeb", pill: "#d97706" },
    { name: "navy", body: "#1e293b", light: "#475569", wing: "#0f172a", trim: "#38bdf8", stripe: "#f1f5f9", pill: "#334155" },
    { name: "orange", body: "#ea580c", light: "#fb923c", wing: "#9a3412", trim: "#fef08a", stripe: "#fff7ed", pill: "#ea580c" },
    { name: "green", body: "#16a34a", light: "#4ade80", wing: "#166534", trim: "#fde047", stripe: "#f0fdf4", pill: "#16a34a" },
  ];

  // DOM refs
  const lobbyBackdrop = document.getElementById("lobbyBackdrop");
  const hudLayer = document.getElementById("hudLayer");
  const nicknameInput = document.getElementById("nicknameInput");
  const startBtn = document.getElementById("startBtn");
  const lobbySoundBtn = document.getElementById("lobbySoundBtn");
  const hudSoundBtn = document.getElementById("hudSoundBtn");
  const hudMenuBtn = document.getElementById("hudMenuBtn");
  const leaderboardEl = document.getElementById("leaderboard");
  const killFeedEl = document.getElementById("killFeed");
  const statusBannerEl = document.getElementById("statusBanner");
  const centerPill = document.getElementById("centerPill");
  const p2Pill = document.getElementById("p2Pill");

  const hudMissiles = document.getElementById("hudMissiles");
  const hudThrottleKnob = document.getElementById("hudThrottleKnob");
  const hudBullets = document.getElementById("hudBullets");
  const hudP2Missiles = document.getElementById("hudP2Missiles");
  const hudP2ThrottleKnob = document.getElementById("hudP2ThrottleKnob");
  const hudP2Bullets = document.getElementById("hudP2Bullets");

  // Build static bullet/missile icons in HUD pills
  function buildWeaponIcons(mslEl, bltEl) {
    mslEl.innerHTML = "";
    for (let i = 0; i < MAX_MISSILES; i++) {
      const d = document.createElement("div");
      d.className = "msl-icon";
      mslEl.appendChild(d);
    }
    bltEl.innerHTML = "";
    for (let i = 0; i < MAX_BULLETS; i++) {
      const d = document.createElement("div");
      d.className = "blt-dot";
      bltEl.appendChild(d);
    }
  }
  buildWeaponIcons(hudMissiles, hudBullets);
  buildWeaponIcons(hudP2Missiles, hudP2Bullets);

  // Input tracking
  const keys = Object.create(null);
  const edgeKeys = Object.create(null);
  const touch = { left: false, right: false, up: false, down: false, fire: false, missile: false, eject: false };

  function consumeEdge(code) {
    if (edgeKeys[code]) {
      edgeKeys[code] = false;
      return true;
    }
    return false;
  }

  // World & game state
  const state = {
    inLobby: true,
    mode: "deathmatch",
    time: 0,
    actors: [],       // players + bots (each manages a plane or ejected pilot)
    abandoned: [],    // unmanned falling planes after ejection
    bullets: [],
    missiles: [],
    puffs: [],        // soft smoke/exhaust puffs
    bursts: [],       // cartoon star-shaped explosion clouds
    splatters: [],    // cow/debris pixel particles
    clouds: [],
    hayBales: [],
    cows: [],
    killFeed: [],
    bannerTimer: 0,
    cam1: { x: BARN_X, y: GROUND_Y - 220, shake: 0 },
    cam2: { x: BARN_X, y: GROUND_Y - 220, shake: 0 },
    previewCam: { x: BARN_X, y: GROUND_Y - 340 },
    wave: 1,
    hudTick: 0,
  };

  // ==================== MATH HELPERS (SEAMLESS HORIZONTAL WRAP) ====================
  function wrapX(x) {
    let r = x % WORLD_W;
    if (r < 0) r += WORLD_W;
    return r;
  }

  function wrapDx(fromX, toX) {
    let dx = toX - fromX;
    if (dx > WORLD_W * 0.5) dx -= WORLD_W;
    if (dx < -WORLD_W * 0.5) dx += WORLD_W;
    return dx;
  }

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function showBanner(text, dur = 2.4) {
    statusBannerEl.textContent = text;
    statusBannerEl.classList.add("show");
    state.bannerTimer = dur;
  }

  function pushKillFeed(killer, victim, isSuicide = false) {
    state.killFeed.unshift({ killer, victim, isSuicide, life: 6.5 });
    if (state.killFeed.length > 5) state.killFeed.pop();
    renderKillFeed();
  }

  // ==================== SCENERY INITIALIZATION ====================
  function initScenery() {
    state.clouds = [];
    for (let i = 0; i < 24; i++) {
      state.clouds.push({
        x: Math.random() * WORLD_W,
        y: 120 + Math.random() * (GROUND_Y - 380),
        scale: 0.75 + Math.random() * 1.15,
        speed: 4 + Math.random() * 11,
        foreground: i % 3 === 0, // 1/3 clouds render in front of planes!
      });
    }

    state.hayBales = [];
    const baleOffsets = [-420, -370, -170, 145, 190, 235, 680, 725, -960, -910, 1280, -1350];
    baleOffsets.forEach((off, idx) => {
      state.hayBales.push({
        x: wrapX(BARN_X + off),
        kind: idx % 3 === 0 ? "stack" : "round",
      });
    });

    state.cows = [];
    for (let i = 0; i < 9; i++) {
      state.cows.push({
        x: wrapX(220 + i * 365 + (Math.random() - 0.5) * 90),
        dir: Math.random() < 0.5 ? -1 : 1,
        walkTimer: 1 + Math.random() * 4,
        walking: Math.random() < 0.5,
        alive: true,
        respawn: 0,
      });
    }
  }

  // ==================== ACTORS / PLANES / PILOTS ====================
  function createActor({ id, name, team, isAI, palette, isP1 = false, isP2 = false, spawnX, facingLeft = true, airSpawn = false }) {
    const actor = {
      id,
      name,
      team,
      isAI,
      isP1,
      isP2,
      palette,
      kills: 0,
      deaths: 0,
      state: "plane", // plane | pilot | dead
      respawnTimer: 0,
      plane: null,
      pilot: null,
      aiTimer: 0,
      aiWobble: 0,
    };
    spawnPlaneForActor(actor, spawnX, facingLeft, airSpawn);
    return actor;
  }

  function spawnPlaneForActor(actor, customX = null, facingLeft = true, airSpawn = false) {
    const sx = customX !== null ? wrapX(customX) : wrapX(BARN_X + (Math.random() - 0.5) * 760);
    const angle = facingLeft ? Math.PI : 0;
    actor.state = "plane";
    actor.pilot = null;
    actor.plane = {
      x: sx,
      y: airSpawn ? 280 + Math.random() * 480 : GROUND_Y - 12,
      angle,
      speed: airSpawn ? 235 : 0,
      throttle: airSpawn ? 0.68 : 0,
      vx: airSpawn ? Math.cos(angle) * 235 : 0,
      vy: 0,
      grounded: !airSpawn,
      hp: 100,
      maxHp: 100,
      bullets: MAX_BULLETS,
      bulletReload: 0,
      missiles: MAX_MISSILES,
      missileReload: 0,
      fireCd: 0,
      missileCd: 0,
      invuln: 1.5,
      hitFlash: 0,
      smokeTimer: 0,
      stalled: false,
    };
  }

  function setupWorld(mode, isLobbyPreview = false) {
    state.mode = mode;
    state.actors = [];
    state.abandoned = [];
    state.bullets = [];
    state.missiles = [];
    state.puffs = [];
    state.bursts = [];
    state.splatters = [];
    state.killFeed = [];
    state.wave = 1;
    renderKillFeed();

    if (isLobbyPreview) {
      for (let i = 0; i < 8; i++) {
        state.actors.push(
          createActor({
            id: `demo_${i}`,
            name: BOT_NAMES[i],
            team: i + 1,
            isAI: true,
            palette: PALETTE[i % PALETTE.length],
            spawnX: 300 + i * 380,
            facingLeft: i % 2 === 0,
            airSpawn: true,
          })
        );
      }
      return;
    }

    const nick = (nicknameInput.value || "").trim() || "YOU";
    const p1 = createActor({
      id: "p1",
      name: mode === "splitduel" ? `${nick} (P1)` : nick,
      team: mode === "teams" ? 1 : 100,
      isAI: false,
      isP1: true,
      palette: PALETTE[0], // Iconic bright red biplane
      spawnX: BARN_X - 95,
      facingLeft: true,
      airSpawn: false,
    });
    state.actors.push(p1);
    state.cam1.x = p1.plane.x;
    state.cam1.y = p1.plane.y - 120;

    if (mode === "splitduel") {
      const p2 = createActor({
        id: "p2",
        name: "P2",
        team: 200,
        isAI: false,
        isP2: true,
        palette: PALETTE[3], // Blue biplane
        spawnX: BARN_X + 115,
        facingLeft: false,
        airSpawn: false,
      });
      state.actors.push(p2);
      state.cam2.x = p2.plane.x;
      state.cam2.y = p2.plane.y - 120;
      centerPill.classList.add("split-p1");
      p2Pill.classList.remove("hidden");
      showBanner("SPLIT SCREEN DUEL · HOLD ↑ / W TO TAKE OFF!", 3.2);
    } else {
      centerPill.classList.remove("split-p1");
      p2Pill.classList.add("hidden");

      const botCount =
        mode === "duel" ? 1 :
        mode === "survival" ? 2 :
        mode === "swarm" ? 11 :
        mode === "teams" ? 7 : 8;

      for (let i = 0; i < botCount; i++) {
        let team = i + 2;
        let pal = PALETTE[(i + 1) % PALETTE.length];
        if (mode === "teams") {
          const isAlly = i < 3;
          team = isAlly ? 1 : 2;
          pal = isAlly ? PALETTE[0] : PALETTE[3];
        } else if (mode === "survival" || mode === "swarm") {
          team = 2;
          pal = PALETTE[1 + (i % (PALETTE.length - 1))];
        }
        state.actors.push(
          createActor({
            id: `bot_${i}`,
            name: BOT_NAMES[i % BOT_NAMES.length],
            team,
            isAI: true,
            palette: pal,
            spawnX: wrapX(BARN_X + 420 + i * 310),
            facingLeft: i % 2 === 0,
            airSpawn: true,
          })
        );
      }
      showBanner("HOLD ↑ TO RAISE THROTTLE & → TO TAKE OFF!", 3.5);
    }

    renderLeaderboard();
  }

  // ==================== EFFECTS ====================
  function addPuff(x, y, size, color = "rgba(255,255,255,0.75)", life = 0.55, vx = 0, vy = -12) {
    state.puffs.push({ x: wrapX(x), y, r: size, color, life, maxLife: life, vx, vy });
  }

  function addStarBurst(x, y, big = true) {
    if (!state.inLobby) window.soundEngine.playExplosion(big);
    if (isNearCam(x, y, state.cam1, 750)) state.cam1.shake = Math.max(state.cam1.shake, big ? 11 : 5);
    if (state.mode === "splitduel" && isNearCam(x, y, state.cam2, 750)) state.cam2.shake = Math.max(state.cam2.shake, big ? 11 : 5);

    state.bursts.push({
      x: wrapX(x),
      y,
      r: big ? 14 : 8,
      maxR: big ? 48 : 26,
      life: big ? 0.42 : 0.26,
      maxLife: big ? 0.42 : 0.26,
      rot: Math.random() * Math.PI,
      rays: big ? 9 : 6,
    });

    const n = big ? 16 : 7;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 50 + Math.random() * (big ? 220 : 120);
      state.splatters.push({
        x: wrapX(x),
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        color: i % 3 === 0 ? "#dc2626" : i % 3 === 1 ? "#1e293b" : "#fef08a",
        size: 2.5 + Math.random() * 3,
        life: 0.35 + Math.random() * 0.45,
        maxLife: 0.8,
      });
    }
  }

  function isNearCam(x, y, cam, dist) {
    return Math.hypot(wrapDx(cam.x, x), y - cam.y) < dist;
  }

  // ==================== WEAPONS & EJECTION ====================
  function fireBullet(actor) {
    const p = actor.plane;
    if (!p || p.fireCd > 0 || p.bullets <= 0) return;
    p.fireCd = 0.13;
    p.bullets--;
    p.bulletReload = 0.55; // wait before recharging

    const nx = wrapX(p.x + Math.cos(p.angle) * 20);
    const ny = p.y + Math.sin(p.angle) * 20;
    const sp = Math.max(p.speed + 440, 560);
    const a = p.angle + (Math.random() - 0.5) * 0.028;

    state.bullets.push({
      x: nx,
      y: ny,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      owner: actor,
      team: actor.team,
      life: 1.05,
      dmg: 22,
    });
    if (!state.inLobby && (actor.isP1 || actor.isP2 || isNearCam(p.x, p.y, state.cam1, 520))) {
      window.soundEngine.playShot(actor.isP1 ? 1.08 : 0.92);
    }
  }

  function fireMissile(actor) {
    const p = actor.plane;
    if (!p || p.missileCd > 0 || p.missiles <= 0) return;
    p.missileCd = 0.65;
    p.missiles--;
    if (p.missileReload <= 0) p.missileReload = 8.0;

    // Classic Bit Planes drop-below-belly launch before boosting forward
    const downX = -Math.sin(p.angle) * 8;
    const downY = Math.cos(p.angle) * 8;
    state.missiles.push({
      x: wrapX(p.x + Math.cos(p.angle) * 8 + downX),
      y: p.y + Math.sin(p.angle) * 8 + Math.abs(downY),
      angle: p.angle,
      speed: Math.max(p.speed + 40, 210),
      dropPhase: 0.14,
      owner: actor,
      team: actor.team,
      life: 3.1,
      dmg: 68,
    });
    if (!state.inLobby && (actor.isP1 || actor.isP2 || isNearCam(p.x, p.y, state.cam1, 650))) {
      window.soundEngine.playMissile();
    }
  }

  function handleCatapult(actor) {
    if (actor.state === "plane" && actor.plane) {
      const p = actor.plane;
      if (p.grounded && p.speed < 45) {
        // Hop out on the grass right beside the parked biplane!
        state.abandoned.push({
          x: p.x,
          y: p.y,
          vx: 0,
          vy: 0,
          angle: p.angle,
          spin: 0,
          palette: actor.palette,
          parked: true,
          ownerId: actor.id,
          life: 25,
        });
        actor.state = "pilot";
        actor.plane = null;
        actor.pilot = {
          x: wrapX(p.x + 18),
          y: GROUND_Y - 7,
          vx: 0,
          vy: 0,
          chute: false,
          onGround: true,
          facing: 1,
          palette: actor.palette,
        };
        if (actor.isP1) showBanner("ON FOOT · WALK TO BARN OR PRESS C NEAR PLANE TO BOARD", 2.5);
        return;
      }

      // Mid-air ejection! Unmanned plane tumbles independently
      state.abandoned.push({
        x: p.x,
        y: p.y,
        vx: p.vx,
        vy: p.vy,
        angle: p.angle,
        spin: (Math.random() < 0.5 ? -1 : 1) * (1.8 + Math.random() * 1.4),
        palette: actor.palette,
        parked: false,
        ownerId: actor.id,
        life: 8,
      });

      actor.state = "pilot";
      actor.plane = null;
      actor.pilot = {
        x: p.x,
        y: p.y - 12,
        vx: p.vx * 0.35,
        vy: -135,
        chute: false,
        onGround: false,
        facing: p.vx >= 0 ? 1 : -1,
        palette: actor.palette,
      };
      if (!state.inLobby && (actor.isP1 || actor.isP2)) {
        window.soundEngine.playEject();
        showBanner("EJECTED! PRESS C AGAIN TO DEPLOY PARACHUTE", 2.2);
      }
    } else if (actor.state === "pilot" && actor.pilot) {
      const pl = actor.pilot;
      if (!pl.onGround && !pl.chute) {
        // 2nd press mid-air -> deploy white-and-grey ribbed parachute!
        pl.chute = true;
        pl.vy = Math.min(pl.vy, 30);
        if (!state.inLobby && (actor.isP1 || actor.isP2)) {
          window.soundEngine.playEject();
          showBanner("PARACHUTE DEPLOYED · STEER WITH ← →", 1.8);
        }
      } else if (pl.onGround) {
        // Check if near own parked plane or red barn -> re-board / take fresh plane!
        const parkedIdx = state.abandoned.findIndex(
          (a) => a.parked && Math.abs(wrapDx(pl.x, a.x)) < 36
        );
        if (parkedIdx >= 0) {
          const ap = state.abandoned.splice(parkedIdx, 1)[0];
          spawnPlaneForActor(actor, ap.x, Math.cos(ap.angle) < 0, false);
          if (actor.isP1) showBanner("BOARDED BIPLANE!", 1.5);
        } else if (Math.abs(wrapDx(pl.x, BARN_X)) < 95) {
          spawnPlaneForActor(actor, BARN_X - 85, true, false);
          if (actor.isP1) showBanner("FRESH BIPLANE FROM BARN!", 1.5);
        } else {
          // Allow quick respawn if stuck far away
          spawnPlaneForActor(actor, pl.x, pl.facing < 0, false);
          if (actor.isP1) showBanner("NEW BIPLANE DEPLOYED!", 1.5);
        }
      }
    }
  }

  function killActor(victim, killer, isSuicide = false) {
    if (victim.state === "dead") return;
    const x = victim.plane ? victim.plane.x : victim.pilot ? victim.pilot.x : BARN_X;
    const y = victim.plane ? victim.plane.y : victim.pilot ? victim.pilot.y : GROUND_Y - 20;

    addStarBurst(x, y, victim.state === "plane");
    victim.state = "dead";
    victim.plane = null;
    victim.pilot = null;
    victim.deaths++;
    victim.respawnTimer = victim.isAI ? 2.6 : 2.1;

    if (killer && killer !== victim && !isSuicide) {
      killer.kills++;
      pushKillFeed(killer, victim, false);
      if (killer.isP1) showBanner(`SHOT DOWN ${victim.name.toUpperCase()}!`, 1.7);
    } else {
      pushKillFeed(null, victim, true);
      if (victim.isP1) showBanner("CRASHED! RESPAWNING AT BARN...", 1.8);
    }

    renderLeaderboard();
  }

  // ==================== CONTROLS ====================
  function getActorControls(actor, dt) {
    if (actor.isP1) {
      if (state.mode === "splitduel") {
        return {
          up: !!keys["ArrowUp"],
          down: !!keys["ArrowDown"],
          left: !!keys["ArrowLeft"],
          right: !!keys["ArrowRight"],
          fire: !!keys["Comma"],
          missile: consumeEdge("Period"),
          eject: consumeEdge("KeyM"),
        };
      }
      const mEdge = consumeEdge("KeyX") || (touch.missile ? ((touch.missile = false), true) : false);
      const eEdge = consumeEdge("KeyC") || (touch.eject ? ((touch.eject = false), true) : false);
      return {
        up: !!(keys["ArrowUp"] || keys["KeyW"] || touch.up),
        down: !!(keys["ArrowDown"] || keys["KeyS"] || touch.down),
        left: !!(keys["ArrowLeft"] || keys["KeyA"] || touch.left),
        right: !!(keys["ArrowRight"] || keys["KeyD"] || touch.right),
        fire: !!(keys["Space"] || keys["KeyF"] || touch.fire),
        missile: mEdge,
        eject: eEdge,
      };
    }

    if (actor.isP2) {
      return {
        up: !!keys["KeyW"],
        down: !!keys["KeyS"],
        left: !!keys["KeyA"],
        right: !!keys["KeyD"],
        fire: !!keys["KeyV"],
        missile: consumeEdge("KeyB"),
        eject: consumeEdge("KeyC"),
      };
    }

    // AI Pilot Brain
    return computeAI(actor, dt);
  }

  function computeAI(actor, dt) {
    const p = actor.plane;
    if (!p) {
      // AI pilot under chute/ground
      if (actor.pilot && !actor.pilot.onGround && !actor.pilot.chute && actor.pilot.vy > 40) {
        return { up: false, down: false, left: false, right: false, fire: false, missile: false, eject: true };
      }
      return { up: false, down: false, left: false, right: false, fire: false, missile: false, eject: false };
    }

    actor.aiTimer -= dt;
    if (actor.aiTimer <= 0) {
      actor.aiTimer = 0.4 + Math.random() * 0.6;
      actor.aiWobble = (Math.random() - 0.5) * 0.24;
    }

    // Grounded AI takes off smoothly
    if (p.grounded) {
      const facingLeft = Math.cos(p.angle) < 0;
      return {
        up: true,
        down: false,
        left: !facingLeft && p.speed > 130,
        right: facingLeft && p.speed > 130,
        fire: false,
        missile: false,
        eject: false,
      };
    }

    // Find closest enemy plane or parachuting pilot
    let targetX = null;
    let targetY = null;
    let targetVx = 0;
    let targetVy = 0;
    let bestDist = Infinity;

    for (const other of state.actors) {
      if (other === actor || other.team === actor.team || other.state === "dead") continue;
      const obj = other.plane || other.pilot;
      if (!obj) continue;
      const dx = wrapDx(p.x, obj.x);
      const dy = obj.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < bestDist) {
        bestDist = d;
        targetX = p.x + dx;
        targetY = obj.y;
        targetVx = obj.vx || 0;
        targetVy = obj.vy || 0;
      }
    }

    let desired = p.angle;
    let up = false;
    let down = false;
    let fire = false;
    let missile = false;
    let eject = false;

    // Eject occasionally if critically damaged high up
    if (p.hp <= 22 && p.y < GROUND_Y - 240 && Math.random() < 0.015) {
      eject = true;
    }

    if (p.y > GROUND_Y - 175) {
      // Pull up away from grass
      desired = p.vx >= 0 ? -0.62 : -Math.PI + 0.62;
      up = true;
    } else if (p.y < 120) {
      desired = p.vx >= 0 ? 0.52 : Math.PI - 0.52;
    } else if (targetX !== null) {
      const lead = Math.min(bestDist / 560, 0.45);
      desired = Math.atan2(targetY + targetVy * lead - p.y, targetX + targetVx * lead - p.x) + actor.aiWobble;
      up = bestDist > 220 || p.speed < 205;
      down = bestDist < 130 && p.speed > 265;

      const aimDiff = Math.abs(wrapAngle(desired - p.angle));
      if (bestDist < 470 && aimDiff < 0.19 && Math.random() < 0.52) fire = true;
      if (bestDist > 200 && bestDist < 540 && aimDiff < 0.24 && Math.random() < 0.008) missile = true;
    } else {
      up = p.speed < 220;
    }

    const diff = wrapAngle(desired - p.angle);
    return {
      up,
      down,
      left: diff < -0.07,
      right: diff > 0.07,
      fire,
      missile,
      eject,
    };
  }

  // ==================== UPDATE SIMULATION ====================
  function updateActors(dt) {
    for (const actor of state.actors) {
      if (actor.state === "dead") {
        actor.respawnTimer -= dt;
        if (actor.respawnTimer <= 0) {
          const nearBarn = actor.isP1 ? BARN_X - 95 : actor.isP2 ? BARN_X + 115 : null;
          spawnPlaneForActor(actor, nearBarn, !actor.isP2, actor.isAI && state.mode !== "duel");
        }
        continue;
      }

      const ctrl = getActorControls(actor, dt);

      if (ctrl.eject) {
        handleCatapult(actor);
        continue;
      }

      if (actor.state === "plane" && actor.plane) {
        updateActorPlane(actor, ctrl, dt);
      } else if (actor.state === "pilot" && actor.pilot) {
        updateActorPilot(actor, ctrl, dt);
      }
    }
  }

  function updateActorPlane(actor, ctrl, dt) {
    const p = actor.plane;
    if (p.fireCd > 0) p.fireCd -= dt;
    if (p.missileCd > 0) p.missileCd -= dt;
    if (p.invuln > 0) p.invuln -= dt;
    if (p.hitFlash > 0) p.hitFlash -= dt;

    // Auto recharge bullets when not firing
    if (p.bullets < MAX_BULLETS) {
      p.bulletReload -= dt;
      if (p.bulletReload <= 0) {
        p.bullets++;
        p.bulletReload = p.grounded ? 0.08 : 0.22;
      }
    }
    if (p.missiles < MAX_MISSILES) {
      p.missileReload -= dt;
      if (p.missileReload <= 0) {
        p.missiles++;
        p.missileReload = p.grounded ? 0.6 : 8.5;
      }
    }

    // Continuous throttle slider (0..1)
    if (ctrl.up) p.throttle = Math.min(1, p.throttle + dt * 0.92);
    if (ctrl.down) p.throttle = Math.max(0, p.throttle - dt * 0.92);

    if (p.grounded) {
      // Rolling along the flat grass meadow
      const facing = Math.cos(p.angle) >= 0 ? 1 : -1;
      const targetGroundSp = p.throttle * 290;
      p.speed += (targetGroundSp - p.speed) * (p.throttle > 0.05 ? 1.8 : 2.6) * dt;
      if (p.speed < 2 && p.throttle < 0.02) p.speed = 0;

      p.x = wrapX(p.x + facing * p.speed * dt);
      p.y = GROUND_Y - 12;
      p.vx = facing * p.speed;
      p.vy = 0;
      p.angle = facing > 0 ? 0 : Math.PI;

      // Grounded repair & rapid reload
      if (p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + 35 * dt);

      // Pull nose up to take off once enough airspeed is built
      if (p.speed > 105) {
        const pullUp = (facing < 0 && ctrl.right) || (facing > 0 && ctrl.left);
        if (pullUp) {
          p.grounded = false;
          p.angle = facing < 0 ? Math.PI + 0.24 : -0.24;
          p.y -= 4;
        }
      }
    } else {
      // Airborne biplane aerodynamics
      const sinA = Math.sin(p.angle);
      const targetSp = 95 + p.throttle * 255;
      const thrustAcc = (targetSp - p.speed) * 1.85;
      const gravityAcc = sinA * 210;
      p.speed = Math.max(48, Math.min(440, p.speed + (thrustAcc + gravityAcc) * dt));

      p.stalled = p.speed < 112 && sinA < -0.1;

      const turnSpeed = (p.stalled ? 1.8 : 3.55) * Math.min(1.15, Math.max(0.65, p.speed / 210));
      if (ctrl.left) p.angle -= turnSpeed * dt;
      if (ctrl.right) p.angle += turnSpeed * dt;

      if (p.stalled) {
        const pull = wrapAngle(Math.PI * 0.5 - p.angle);
        p.angle += Math.sign(pull) * Math.min(Math.abs(pull), 2.0 * dt);
      }

      // Soft upper sky boundary
      if (p.y < 55 && Math.sin(p.angle) < 0) {
        p.y = 55;
        const push = wrapAngle(Math.PI * 0.5 - p.angle);
        p.angle += Math.sign(push) * 3.0 * dt;
        p.speed *= 0.985;
      }

      p.angle = wrapAngle(p.angle);
      p.vx = Math.cos(p.angle) * p.speed;
      p.vy = Math.sin(p.angle) * p.speed + (p.stalled ? 48 : 0);

      p.x = wrapX(p.x + p.vx * dt);
      p.y += p.vy * dt;

      // Ground contact check: smooth landing vs crash!
      if (p.y >= GROUND_Y - 12) {
        const shallow = Math.abs(Math.sin(p.angle)) < 0.38;
        if (shallow && p.speed < 250) {
          p.y = GROUND_Y - 12;
          p.grounded = true;
          p.angle = Math.cos(p.angle) >= 0 ? 0 : Math.PI;
          p.vy = 0;
        } else {
          killActor(actor, null, true);
          return;
        }
      }
    }

    // Weapons
    if (ctrl.fire) fireBullet(actor);
    if (ctrl.missile) fireMissile(actor);

    // Exhaust & damage smoke puffs
    p.smokeTimer -= dt;
    if (p.smokeTimer <= 0 && (p.speed > 55 || p.hp < 55)) {
      p.smokeTimer = p.hp < 50 ? 0.045 : 0.085;
      const tailX = p.x - Math.cos(p.angle) * 16;
      const tailY = p.y - Math.sin(p.angle) * 16;
      if (p.hp < 50) {
        addPuff(tailX, tailY, p.hp < 28 ? 6.5 : 5, "rgba(71, 85, 105, 0.72)", 0.72);
      } else if (p.throttle > 0.25) {
        addPuff(tailX, tailY, 3.6 + p.throttle * 2, "rgba(255, 255, 255, 0.65)", 0.45);
      }
    }
  }

  function updateActorPilot(actor, ctrl, dt) {
    const pl = actor.pilot;
    if (!pl.onGround) {
      if (pl.chute) {
        pl.vy = Math.min(54, pl.vy + 140 * dt);
        pl.vx *= 0.94;
        if (ctrl.left) { pl.vx -= 140 * dt; pl.facing = -1; }
        if (ctrl.right) { pl.vx += 140 * dt; pl.facing = 1; }
      } else {
        pl.vy = Math.min(340, pl.vy + 390 * dt);
        pl.vx *= 0.99;
      }
      pl.x = wrapX(pl.x + pl.vx * dt);
      pl.y += pl.vy * dt;

      if (pl.y >= GROUND_Y - 7) {
        if (!pl.chute && pl.vy > 190) {
          // Hit ground without opening chute!
          killActor(actor, null, true);
          return;
        }
        pl.y = GROUND_Y - 7;
        pl.vy = 0;
        pl.vx = 0;
        pl.onGround = true;
        pl.chute = false;
        if (actor.isP1) showBanner("SAFE LANDING! WALK TO RED BARN OR PRESS C FOR NEW PLANE", 2.6);
        if (actor.isAI) {
          // AI quickly respawns a fresh plane after safe landing
          spawnPlaneForActor(actor, pl.x, true, false);
        }
      }
    } else {
      // Walking on grass
      const walkSpeed = 72;
      if (ctrl.left) { pl.x = wrapX(pl.x - walkSpeed * dt); pl.facing = -1; }
      if (ctrl.right) { pl.x = wrapX(pl.x + walkSpeed * dt); pl.facing = 1; }
      // Auto-board fresh plane when reaching the red barn doors!
      if (Math.abs(wrapDx(pl.x, BARN_X)) < 36) {
        spawnPlaneForActor(actor, BARN_X - 85, true, false);
        if (actor.isP1) showBanner("FRESH BIPLANE READY AT BARN!", 1.8);
      }
    }
  }

  function updateAbandoned(dt) {
    for (let i = state.abandoned.length - 1; i >= 0; i--) {
      const a = state.abandoned[i];
      a.life -= dt;
      if (a.life <= 0) {
        state.abandoned.splice(i, 1);
        continue;
      }
      if (!a.parked) {
        a.vy += 260 * dt;
        a.x = wrapX(a.x + a.vx * dt);
        a.y += a.vy * dt;
        a.angle += a.spin * dt;
        if (Math.random() < 0.35) {
          addPuff(a.x, a.y, 5, "rgba(100,116,139,0.65)", 0.6);
        }
        if (a.y >= GROUND_Y - 8) {
          addStarBurst(a.x, GROUND_Y - 12, true);
          state.abandoned.splice(i, 1);
        }
      }
    }
  }

  function updateBullets(dt) {
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      b.x = wrapX(b.x + b.vx * dt);
      b.y += b.vy * dt;
      b.life -= dt;

      if (b.life <= 0 || b.y < 0 || b.y >= GROUND_Y) {
        // Check charming cow splatter easter egg!
        if (b.y >= GROUND_Y - 16) {
          for (const cow of state.cows) {
            if (cow.alive && Math.abs(wrapDx(b.x, cow.x)) < 16) {
              cow.alive = false;
              cow.respawn = 12;
              for (let k = 0; k < 12; k++) {
                const ang = -Math.random() * Math.PI;
                const sp = 40 + Math.random() * 120;
                state.splatters.push({
                  x: cow.x,
                  y: GROUND_Y - 8,
                  vx: Math.cos(ang) * sp,
                  vy: Math.sin(ang) * sp - 20,
                  color: "#dc2626",
                  size: 2.5 + Math.random() * 2,
                  life: 0.65,
                  maxLife: 0.65,
                });
              }
              break;
            }
          }
        }
        state.bullets.splice(i, 1);
        continue;
      }

      // Check hits on enemy planes & parachuting pilots
      let consumed = false;
      for (const target of state.actors) {
        if (target === b.owner || target.team === b.team || target.state === "dead") continue;
        if (target.plane) {
          const tp = target.plane;
          if (tp.invuln > 0) continue;
          if (Math.hypot(wrapDx(b.x, tp.x), tp.y - b.y) < 20) {
            tp.hp -= b.dmg;
            tp.hitFlash = 0.1;
            addPuff(b.x, b.y, 4, "rgba(254, 240, 138, 0.9)", 0.22);
            if (!state.inLobby && (b.owner.isP1 || target.isP1)) window.soundEngine.playHit();
            if (tp.hp <= 0) killActor(target, b.owner, false);
            consumed = true;
            break;
          }
        } else if (target.pilot) {
          const pl = target.pilot;
          if (Math.hypot(wrapDx(b.x, pl.x), pl.y - b.y) < 15) {
            killActor(target, b.owner, false);
            consumed = true;
            break;
          }
        }
      }
      if (consumed) state.bullets.splice(i, 1);
    }
  }

  function updateMissiles(dt) {
    for (let i = state.missiles.length - 1; i >= 0; i--) {
      const m = state.missiles[i];
      m.life -= dt;
      if (m.dropPhase > 0) {
        m.dropPhase -= dt;
        m.y += 55 * dt;
      } else {
        m.speed = Math.min(500, m.speed + 240 * dt);
        // Subtle guidance cone
        let best = null;
        let bestD = 440;
        for (const a of state.actors) {
          if (a === m.owner || a.team === m.team || !a.plane) continue;
          const dx = wrapDx(m.x, a.plane.x);
          const dy = a.plane.y - m.y;
          const d = Math.hypot(dx, dy);
          if (d < bestD) {
            const ang = Math.atan2(dy, dx);
            if (Math.abs(wrapAngle(ang - m.angle)) < 0.72) {
              bestD = d;
              best = ang;
            }
          }
        }
        if (best !== null) {
          const diff = wrapAngle(best - m.angle);
          m.angle = wrapAngle(m.angle + Math.sign(diff) * Math.min(Math.abs(diff), 2.1 * dt));
        }
      }

      m.x = wrapX(m.x + Math.cos(m.angle) * m.speed * dt);
      m.y += Math.sin(m.angle) * m.speed * dt;

      // Thick billowing white missile smoke trail
      addPuff(
        m.x - Math.cos(m.angle) * 10,
        m.y - Math.sin(m.angle) * 10,
        5.5 + Math.random() * 2.5,
        "rgba(255, 255, 255, 0.88)",
        0.52,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14
      );

      if (m.life <= 0 || m.y < 0 || m.y >= GROUND_Y) {
        addStarBurst(m.x, Math.min(m.y, GROUND_Y - 6), false);
        state.missiles.splice(i, 1);
        continue;
      }

      let hit = false;
      for (const target of state.actors) {
        if (target === m.owner || target.team === m.team || target.state === "dead") continue;
        const obj = target.plane || target.pilot;
        if (!obj) continue;
        if (target.plane && target.plane.invuln > 0) continue;
        if (Math.hypot(wrapDx(m.x, obj.x), obj.y - m.y) < 26) {
          if (target.plane) {
            target.plane.hp -= m.dmg;
            target.plane.hitFlash = 0.16;
            addStarBurst(m.x, m.y, false);
            if (target.plane.hp <= 0) killActor(target, m.owner, false);
          } else {
            killActor(target, m.owner, false);
          }
          hit = true;
          break;
        }
      }
      if (hit) state.missiles.splice(i, 1);
    }
  }

  function updateCowsAndFX(dt) {
    for (const c of state.clouds) {
      c.x = wrapX(c.x + c.speed * dt);
    }
    for (const cow of state.cows) {
      if (!cow.alive) {
        cow.respawn -= dt;
        if (cow.respawn <= 0) {
          cow.alive = true;
          cow.x = wrapX(Math.random() * WORLD_W);
        }
        continue;
      }
      cow.walkTimer -= dt;
      if (cow.walkTimer <= 0) {
        cow.walkTimer = 1.5 + Math.random() * 3.5;
        cow.walking = Math.random() < 0.55;
        if (Math.random() < 0.4) cow.dir *= -1;
      }
      if (cow.walking) {
        cow.x = wrapX(cow.x + cow.dir * 12 * dt);
      }
    }

    for (let i = state.puffs.length - 1; i >= 0; i--) {
      const f = state.puffs[i];
      f.x = wrapX(f.x + f.vx * dt);
      f.y += f.vy * dt;
      f.r += 5 * dt;
      f.life -= dt;
      if (f.life <= 0) state.puffs.splice(i, 1);
    }

    for (let i = state.bursts.length - 1; i >= 0; i--) {
      const b = state.bursts[i];
      b.life -= dt;
      const t = 1 - b.life / b.maxLife;
      b.r = b.maxR * (0.25 + 0.75 * Math.sin(t * Math.PI * 0.7));
      if (b.life <= 0) state.bursts.splice(i, 1);
    }

    for (let i = state.splatters.length - 1; i >= 0; i--) {
      const s = state.splatters[i];
      s.x = wrapX(s.x + s.vx * dt);
      s.y += s.vy * dt;
      s.vy += 320 * dt;
      if (s.y > GROUND_Y) {
        s.y = GROUND_Y;
        s.vx *= 0.4;
        s.vy = 0;
      }
      s.life -= dt;
      if (s.life <= 0) state.splatters.splice(i, 1);
    }

    for (let i = state.killFeed.length - 1; i >= 0; i--) {
      state.killFeed[i].life -= dt;
      if (state.killFeed[i].life <= 0) {
        state.killFeed.splice(i, 1);
        renderKillFeed();
      }
    }
  }

  function updateCamera(cam, actor, vw, vh, dt) {
    if (!actor) return;
    const obj = actor.plane || actor.pilot;
    if (obj) {
      const lookX = (obj.vx || 0) * 0.34;
      const lookY = (obj.vy || 0) * 0.22;
      const targetX = wrapX(obj.x + lookX);
      const targetY = Math.max(vh * 0.45, Math.min(GROUND_Y + 70 - vh * 0.5, obj.y + lookY));
      const dx = wrapDx(cam.x, targetX);
      cam.x = wrapX(cam.x + dx * Math.min(1, dt * 6.5));
      cam.y += (targetY - cam.y) * Math.min(1, dt * 6.5);
    }
    if (cam.shake > 0) cam.shake = Math.max(0, cam.shake - dt * 26);
  }

  // ==================== WORLD RENDERING (VIEWPORT-AGNOSTIC FOR SPLIT SCREEN & PREVIEW) ====================
  function renderWorld(ctx, cam, vx, vy, vw, vh, focusActor) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(vx, vy, vw, vh);
    ctx.clip();

    const shakeX = cam.shake > 0.2 ? (Math.random() - 0.5) * cam.shake : 0;
    const shakeY = cam.shake > 0.2 ? (Math.random() - 0.5) * cam.shake : 0;

    // 1. Bright pastel sky blue
    const skyGrad = ctx.createLinearGradient(0, vy, 0, vy + vh);
    skyGrad.addColorStop(0, "#7ec0ee");
    skyGrad.addColorStop(0.75, "#a6d8fa");
    skyGrad.addColorStop(1, "#cbeaff");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(vx, vy, vw, vh);

    const worldToScreenX = (wx) => vx + vw * 0.5 + wrapDx(cam.x, wx) + shakeX;
    const worldToScreenY = (wy) => vy + vh * 0.5 + (wy - cam.y) + shakeY;

    // 2. Background clouds (behind planes)
    for (const c of state.clouds) {
      if (c.foreground) continue;
      const sx = worldToScreenX(c.x);
      const sy = worldToScreenY(c.y);
      if (sx < vx - 140 || sx > vx + vw + 140) continue;
      drawPastoralCloud(ctx, sx, sy, c.scale, 0.92);
    }

    // 3. Three layered pine/evergreen forest silhouettes along horizon (parallax)
    const groundScreenY = worldToScreenY(GROUND_Y);
    drawPineLayer(ctx, vx, vw, groundScreenY, cam.x * 0.22, 115, 28, "#8fb2c9");
    drawPineLayer(ctx, vx, vw, groundScreenY, cam.x * 0.42, 78, 22, "#759eb8");
    drawPineLayer(ctx, vx, vw, groundScreenY, cam.x * 0.68, 46, 17, "#5e89a3");

    // 4. Flat vibrant grass meadow + deep earth soil
    if (groundScreenY < vy + vh + 20) {
      ctx.fillStyle = "#5cb842";
      ctx.fillRect(vx, groundScreenY, vw, 14);
      ctx.fillStyle = "#4a9e33";
      ctx.fillRect(vx, groundScreenY + 12, vw, 6);
      ctx.fillStyle = "#61412b";
      ctx.fillRect(vx, groundScreenY + 18, vw, Math.max(0, vy + vh - groundScreenY));
    }

    // 5. Red Barn, Hay Bales & Cows
    const barnSX = worldToScreenX(BARN_X);
    if (barnSX > vx - 120 && barnSX < vx + vw + 120) {
      drawRedBarn(ctx, barnSX, groundScreenY);
    }

    for (const bale of state.hayBales) {
      const bx = worldToScreenX(bale.x);
      if (bx < vx - 60 || bx > vx + vw + 60) continue;
      drawHayBale(ctx, bx, groundScreenY, bale.kind);
    }

    for (const cow of state.cows) {
      if (!cow.alive) continue;
      const cx = worldToScreenX(cow.x);
      if (cx < vx - 40 || cx > vx + vw + 40) continue;
      drawCow(ctx, cx, groundScreenY, cow.dir);
    }

    // 6. Smoke & exhaust puffs
    for (const f of state.puffs) {
      const sx = worldToScreenX(f.x);
      const sy = worldToScreenY(f.y);
      if (sx < vx - 40 || sx > vx + vw + 40) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.arc(sx, sy, f.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. Abandoned / parked unmanned biplanes
    for (const a of state.abandoned) {
      const sx = worldToScreenX(a.x);
      const sy = worldToScreenY(a.y);
      if (sx < vx - 50 || sx > vx + vw + 50) continue;
      drawBiplaneSprite(ctx, sx, sy, a.angle, a.palette, false, false, false);
    }

    // 8. Active Planes & Pilots
    for (const actor of state.actors) {
      if (actor.plane) {
        const p = actor.plane;
        const sx = worldToScreenX(p.x);
        const sy = worldToScreenY(p.y);
        if (sx >= vx - 60 && sx <= vx + vw + 60 && sy >= vy - 60 && sy <= vy + vh + 60) {
          drawBiplaneSprite(ctx, sx, sy, p.angle, actor.palette, p.hitFlash > 0, p.invuln > 0, p.speed > 15);
          // Name tag below/above plane
          if (!state.inLobby && actor !== focusActor) {
            ctx.font = "700 10.5px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
            ctx.fillText(actor.name, sx, sy - 20);
          }
        }
      } else if (actor.pilot) {
        const pl = actor.pilot;
        const sx = worldToScreenX(pl.x);
        const sy = worldToScreenY(pl.y);
        if (sx >= vx - 40 && sx <= vx + vw + 40) {
          drawPilotSprite(ctx, sx, sy, pl);
        }
      }
    }

    // 9. Bullets & Missiles
    for (const b of state.bullets) {
      const sx = worldToScreenX(b.x);
      const sy = worldToScreenY(b.y);
      if (sx < vx - 10 || sx > vx + vw + 10) continue;
      ctx.fillStyle = "#fde047";
      ctx.strokeStyle = "#451a03";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    for (const m of state.missiles) {
      const sx = worldToScreenX(m.x);
      const sy = worldToScreenY(m.y);
      if (sx < vx - 20 || sx > vx + vw + 20) continue;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(m.angle);
      ctx.fillStyle = "#f1f5f9";
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 1;
      ctx.fillRect(-7, -2.2, 13, 4.4);
      ctx.strokeRect(-7, -2.2, 13, 4.4);
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(5, -2.2, 3.5, 4.4);
      ctx.restore();
    }

    // 10. Cartoon star-shaped explosion clouds + splatters
    for (const b of state.bursts) {
      const sx = worldToScreenX(b.x);
      const sy = worldToScreenY(b.y);
      drawCartoonBurst(ctx, sx, sy, b);
    }

    for (const s of state.splatters) {
      const sx = worldToScreenX(s.x);
      const sy = worldToScreenY(s.y);
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.life / s.maxLife);
      ctx.fillStyle = s.color;
      ctx.fillRect(sx - s.size * 0.5, sy - s.size * 0.5, s.size, s.size);
      ctx.restore();
    }

    // 11. Foreground clouds (planes fly behind these!)
    for (const c of state.clouds) {
      if (!c.foreground) continue;
      const sx = worldToScreenX(c.x);
      const sy = worldToScreenY(c.y);
      if (sx < vx - 140 || sx > vx + vw + 140) continue;
      drawPastoralCloud(ctx, sx, sy, c.scale, 0.72);
    }

    // 12. Offscreen directional enemy triangles flush to viewport edge
    if (focusActor && !state.inLobby) {
      for (const other of state.actors) {
        if (other === focusActor || other.team === focusActor.team || other.state === "dead") continue;
        const obj = other.plane || other.pilot;
        if (!obj) continue;
        const sx = worldToScreenX(obj.x);
        const sy = worldToScreenY(obj.y);
        if (sx >= vx + 12 && sx <= vx + vw - 12 && sy >= vy + 12 && sy <= vy + vh - 12) continue;

        const cx = vx + vw * 0.5;
        const cy = vy + vh * 0.5;
        const ang = Math.atan2(sy - cy, sx - cx);
        const pad = 14;
        const ix = Math.max(vx + pad, Math.min(vx + vw - pad, sx));
        const iy = Math.max(vy + pad, Math.min(vy + vh - pad, sy));

        ctx.save();
        ctx.translate(ix, iy);
        ctx.rotate(ang);
        ctx.fillStyle = "rgba(30, 41, 59, 0.65)";
        ctx.beginPath();
        ctx.moveTo(7, 0);
        ctx.lineTo(-5, -4.5);
        ctx.lineTo(-5, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function drawPastoralCloud(ctx, x, y, s, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    // Pale icy-blue underside shadow
    ctx.fillStyle = "#d5ecfa";
    ctx.beginPath();
    ctx.arc(x, y + 6 * s, 26 * s, 0, Math.PI * 2);
    ctx.arc(x + 28 * s, y + 4 * s, 30 * s, 0, Math.PI * 2);
    ctx.arc(x + 56 * s, y + 6 * s, 22 * s, 0, Math.PI * 2);
    ctx.fill();
    // Crisp white upper cloud puffs
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, 25 * s, 0, Math.PI * 2);
    ctx.arc(x + 27 * s, y - 9 * s, 31 * s, 0, Math.PI * 2);
    ctx.arc(x + 55 * s, y, 21 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPineLayer(ctx, vx, vw, baseY, scrollX, height, spacing, color) {
    ctx.fillStyle = color;
    const startIdx = Math.floor((scrollX - vw) / spacing) - 2;
    const count = Math.ceil((vw * 2) / spacing) + 6;
    ctx.beginPath();
    ctx.moveTo(vx, baseY + 4);
    for (let i = 0; i < count; i++) {
      const idx = startIdx + i;
      const tx = vx + (idx * spacing - scrollX) + vw * 0.5;
      const hash = Math.abs(Math.sin(idx * 12.9898) * 43758.5453) % 1;
      const th = height * (0.58 + hash * 0.55);
      const tw = spacing * 0.85;
      ctx.moveTo(tx, baseY - th);
      ctx.lineTo(tx - tw, baseY + 2);
      ctx.lineTo(tx + tw, baseY + 2);
      ctx.closePath();
    }
    ctx.fill();
  }

  function drawRedBarn(ctx, x, groundY) {
    ctx.save();
    ctx.translate(x, groundY);
    // Main red wooden facade
    ctx.fillStyle = "#c82829";
    ctx.beginPath();
    ctx.moveTo(-48, 0);
    ctx.lineTo(-48, -42);
    ctx.lineTo(-34, -64);
    ctx.lineTo(0, -76);
    ctx.lineTo(34, -64);
    ctx.lineTo(48, -42);
    ctx.lineTo(48, 0);
    ctx.closePath();
    ctx.fill();

    // Gambrel dark grey-green roof trim
    ctx.strokeStyle = "#334e48";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-52, -40);
    ctx.lineTo(-35, -65);
    ctx.lineTo(0, -78);
    ctx.lineTo(35, -65);
    ctx.lineTo(52, -40);
    ctx.stroke();

    // White X-braced double barn doors
    ctx.fillStyle = "#a31e1f";
    ctx.fillRect(-20, -34, 40, 34);
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-20, -34, 40, 34);
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(0, 0);
    ctx.moveTo(-20, -34);
    ctx.lineTo(20, 0);
    ctx.moveTo(20, -34);
    ctx.lineTo(-20, 0);
    ctx.stroke();

    // Loft & side windows
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 2;
    ctx.fillRect(-8, -58, 16, 14);
    ctx.strokeRect(-8, -58, 16, 14);
    ctx.fillRect(-39, -28, 11, 11);
    ctx.strokeRect(-39, -28, 11, 11);
    ctx.fillRect(28, -28, 11, 11);
    ctx.strokeRect(28, -28, 11, 11);
    ctx.restore();
  }

  function drawHayBale(ctx, x, groundY, kind) {
    ctx.save();
    ctx.translate(x, groundY);
    if (kind === "round") {
      ctx.fillStyle = "#eab308";
      ctx.strokeStyle = "#a16207";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -13, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Spiral line
      ctx.strokeStyle = "#ca8a04";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -13, 7, 0, Math.PI * 1.5);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#eab308";
      ctx.strokeStyle = "#a16207";
      ctx.lineWidth = 1.6;
      ctx.fillRect(-16, -13, 28, 13);
      ctx.strokeRect(-16, -13, 28, 13);
      ctx.fillRect(-10, -25, 24, 12);
      ctx.strokeRect(-10, -25, 24, 12);
    }
    ctx.restore();
  }

  function drawCow(ctx, x, groundY, dir) {
    ctx.save();
    ctx.translate(x, groundY);
    ctx.scale(dir, 1);
    // Legs
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-7, -5, 2, 5);
    ctx.fillRect(-2, -5, 2, 5);
    ctx.fillRect(4, -5, 2, 5);
    ctx.fillRect(8, -5, 2, 5);
    // White body + black patches
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-9, -13, 18, 9);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-6, -12, 6, 5);
    ctx.fillRect(2, -10, 5, 4);
    // Head
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(8, -14, 6, 6);
    ctx.fillStyle = "#f472b6";
    ctx.fillRect(12, -11, 3, 3);
    ctx.restore();
  }

  function bpRRect(ctx, x, y, w, h, r) {
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    const rad = Math.min(Array.isArray(r) ? r[0] : r, Math.min(w, h) * 0.5);
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad); ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad); ctx.quadraticCurveTo(x, y, x + rad, y);
  }

  function drawBiplaneSprite(ctx, x, y, angle, pal, hitFlash, invuln, propSpin) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    if (Math.abs(angle) > Math.PI * 0.5) ctx.scale(1, -1);
    if (invuln && Math.floor(state.time * 16) % 2 === 0) ctx.globalAlpha = 0.55;

    const ink = "#1f1612";
    const body = hitFlash ? "#ffffff" : pal.body;
    const light = hitFlash ? "#ffffff" : (pal.light || pal.body);
    const wing = hitFlash ? "#fef08a" : pal.wing;
    const trim = pal.trim || "#fde047";
    const stripe = pal.stripe || "#fff7ed";
    const wave = propSpin ? Math.sin(state.time * 18 + x * 0.05) * 1.4 : 0;

    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    ctx.fillStyle = trim; ctx.strokeStyle = ink; ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-3, -5.5);
    ctx.quadraticCurveTo(-9, -10.2 + wave, -16, -6.8 - wave * 0.8);
    ctx.quadraticCurveTo(-11, -5.2 + wave * 0.4, -5, -4);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.fillStyle = wing; ctx.lineWidth = 1.55;
    ctx.beginPath(); bpRRect(ctx, -17.5, -10.5, 7, 10, [4, 4, 1, 2]);
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-15.5, -2.5);
    ctx.quadraticCurveTo(-5, -6.8, 10.5, -6.5);
    ctx.quadraticCurveTo(16, -6, 16, 0);
    ctx.quadraticCurveTo(16, 6, 10.5, 6.5);
    ctx.quadraticCurveTo(-5, 6.2, -15.5, 2.5);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.fillStyle = light;
    ctx.beginPath(); ctx.ellipse(2, -3.6, 8.5, 1.8, 0, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = stripe;
    ctx.beginPath(); ctx.arc(-5.5, 0.5, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = trim;
    ctx.beginPath(); ctx.arc(-5.5, 0.5, 1.5, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = trim; ctx.strokeStyle = ink; ctx.lineWidth = 1.45;
    ctx.beginPath(); bpRRect(ctx, 11.5, -5.8, 4.2, 11.6, 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath(); ctx.arc(16.8, 0, 2.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    ctx.fillStyle = "#92400e";
    ctx.beginPath(); ctx.arc(-1.5, -6.8, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath(); ctx.ellipse(0.4, -7, 2, 1.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(0.9, -7.5, 0.6, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = ink; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(4.5, 5.5); ctx.lineTo(6, 10); ctx.stroke();
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.arc(6, 10.2, 3.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath(); ctx.arc(6, 10.2, 1.35, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = "#d97706"; ctx.lineWidth = 2.1;
    ctx.beginPath(); ctx.moveTo(4.5, -11); ctx.lineTo(4.5, 5.5); ctx.stroke();

    ctx.fillStyle = wing; ctx.strokeStyle = ink; ctx.lineWidth = 1.55;
    ctx.beginPath(); bpRRect(ctx, -4.5, -13.5, 16, 4.2, 2.5);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = light; ctx.fillRect(-2.5, -12.7, 12, 1.3);

    ctx.fillStyle = wing;
    ctx.beginPath(); bpRRect(ctx, -2.5, 3.8, 13.5, 3.8, 2.2);
    ctx.fill(); ctx.stroke();

    if (propSpin) {
      const ph = Math.floor(state.time * 36) % 2 === 0 ? 10.6 : 8.6;
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.strokeStyle = "rgba(31,22,18,0.48)";
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.ellipse(19.2, 0, 2, ph, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = ink;
      ctx.fillRect(18.2, -7.5, 2.1, 15);
    }

    ctx.restore();
  }

  function drawPilotSprite(ctx, x, y, pl) {
    ctx.save();
    ctx.translate(x, y);
    if (pl.chute) {
      // Ribbed white-and-grey parachute canopy
      ctx.fillStyle = "#f8fafc";
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, -14, 13, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.arc(0, -14, 13, Math.PI * 1.33, Math.PI * 1.67);
      ctx.lineTo(0, -14);
      ctx.closePath();
      ctx.fill();

      // Rigging lines
      ctx.strokeStyle = "rgba(51, 65, 85, 0.65)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-11, -14);
      ctx.lineTo(0, 1);
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 1);
      ctx.moveTo(11, -14);
      ctx.lineTo(0, 1);
      ctx.stroke();
    }
    // Tiny pixel pilot
    ctx.fillStyle = pl.palette.body;
    ctx.fillRect(-2.5, 0, 5, 6);
    ctx.fillStyle = "#fed7aa";
    ctx.fillRect(-2, -3.5, 4, 3.5);
    ctx.restore();
  }

  function drawCartoonBurst(ctx, x, y, b) {
    const alpha = Math.max(0, b.life / b.maxLife);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(b.rot);
    ctx.globalAlpha = alpha;

    // Stylized cream/white star explosion cloud
    ctx.fillStyle = "#fffbeb";
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const pts = b.rays * 2;
    for (let i = 0; i < pts; i++) {
      const ang = (i / pts) * Math.PI * 2;
      const rad = i % 2 === 0 ? b.r : b.r * 0.52;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner bright core
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.arc(0, 0, b.r * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ==================== MINIMAP & HUD UPDATES ====================
  function renderMinimap() {
    const mw = miniCanvas.width;
    const mh = miniCanvas.height;
    miniCtx.clearRect(0, 0, mw, mh);

    // Subtle ground line
    const gy = (GROUND_Y / WORLD_H) * mh;
    miniCtx.fillStyle = "rgba(92, 184, 66, 0.65)";
    miniCtx.fillRect(0, gy, mw, mh - gy);

    // Faint cloud dots
    miniCtx.fillStyle = "rgba(255, 255, 255, 0.25)";
    for (const c of state.clouds) {
      miniCtx.fillRect((c.x / WORLD_W) * mw - 3, (c.y / WORLD_H) * mh - 1.5, 7, 3);
    }

    // Red barn marker
    miniCtx.fillStyle = "#ef4444";
    miniCtx.fillRect((BARN_X / WORLD_W) * mw - 2, gy - 4, 4, 4);

    // Planes / pilots
    for (const actor of state.actors) {
      const obj = actor.plane || actor.pilot;
      if (!obj) continue;
      const mx = (obj.x / WORLD_W) * mw;
      const my = (obj.y / WORLD_H) * mh;
      miniCtx.fillStyle = actor.palette.body;
      const sz = actor.isP1 || actor.isP2 ? 4.5 : 3;
      miniCtx.fillRect(mx - sz * 0.5, my - sz * 0.5, sz, sz);
      if (actor.isP1 || actor.isP2) {
        miniCtx.strokeStyle = "#ffffff";
        miniCtx.lineWidth = 1;
        miniCtx.strokeRect(mx - 3, my - 3, 6, 6);
      }
    }
  }

  function updateWeaponPill(actor, mslEl, knobEl, bltEl) {
    if (!actor || !actor.plane) return;
    const p = actor.plane;
    knobEl.style.bottom = `${Math.round(p.throttle * 100)}%`;

    const mNodes = mslEl.children;
    for (let i = 0; i < mNodes.length; i++) {
      mNodes[i].classList.toggle("spent", i >= p.missiles);
    }
    const bNodes = bltEl.children;
    for (let i = 0; i < bNodes.length; i++) {
      bNodes[i].classList.toggle("spent", i >= p.bullets);
    }
  }

  function renderLeaderboard() {
    if (state.inLobby) return;
    const sorted = [...state.actors].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    leaderboardEl.innerHTML = sorted
      .slice(0, 9)
      .map(
        (a) =>
          `<div class="lb-row ${a.isP1 || a.isP2 ? "me" : ""}">
            <span class="lb-name"><span class="lb-dot" style="background:${a.palette.pill}"></span>${escapeHtml(a.name)}</span>
            <span class="lb-stats"><span>🎯${a.kills}</span><span>💀${a.deaths}</span></span>
          </div>`
      )
      .join("");
  }

  function renderKillFeed() {
    killFeedEl.innerHTML = state.killFeed
      .map((kf) => {
        if (kf.isSuicide) {
          return `<div class="kf-item">💀 <span style="color:${kf.victim.palette.pill}">${escapeHtml(kf.victim.name)}</span></div>`;
        }
        return `<div class="kf-item"><span style="color:${kf.killer.palette.pill}">${escapeHtml(kf.killer.name)}</span> 🎯 <span style="color:${kf.victim.palette.pill}">${escapeHtml(kf.victim.name)}</span></div>`;
      })
      .join("");
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // ==================== RESIZE & MAIN LOOP ====================
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    mainCanvas.width = Math.floor(window.innerWidth * dpr);
    mainCanvas.height = Math.floor(window.innerHeight * dpr);
    mainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  let lastTs = performance.now();

  function loop(ts) {
    const dt = Math.min(0.04, (ts - lastTs) / 1000);
    lastTs = ts;
    state.time += dt;

    if (state.bannerTimer > 0) {
      state.bannerTimer -= dt;
      if (state.bannerTimer <= 0) statusBannerEl.classList.remove("show");
    }

    updateActors(dt);
    updateAbandoned(dt);
    updateBullets(dt);
    updateMissiles(dt);
    updateCowsAndFX(dt);

    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (state.inLobby) {
      // Pan gently over the live pastoral dogfight in the lobby preview canvas
      state.previewCam.x = wrapX(state.previewCam.x + 28 * dt);
      state.previewCam.y = GROUND_Y - 76;
      renderWorld(previewCtx, state.previewCam, 0, 0, previewCanvas.width, previewCanvas.height, null);
      renderWorld(mainCtx, state.previewCam, 0, 0, vw, vh, null);
    } else {
      const p1 = state.actors.find((a) => a.isP1);
      if (state.mode === "splitduel") {
        const p2 = state.actors.find((a) => a.isP2);
        const halfW = Math.floor(vw * 0.5);
        updateCamera(state.cam1, p1, halfW, vh, dt);
        updateCamera(state.cam2, p2, vw - halfW, vh, dt);
        renderWorld(mainCtx, state.cam1, 0, 0, halfW, vh, p1);
        renderWorld(mainCtx, state.cam2, halfW, 0, vw - halfW, vh, p2);
        // Divider line
        mainCtx.fillStyle = "rgba(15, 23, 42, 0.55)";
        mainCtx.fillRect(halfW - 1.5, 0, 3, vh);
        updateWeaponPill(p1, hudMissiles, hudThrottleKnob, hudBullets);
        updateWeaponPill(p2, hudP2Missiles, hudP2ThrottleKnob, hudP2Bullets);
      } else {
        updateCamera(state.cam1, p1, vw, vh, dt);
        renderWorld(mainCtx, state.cam1, 0, 0, vw, vh, p1);
        updateWeaponPill(p1, hudMissiles, hudThrottleKnob, hudBullets);
      }
      renderMinimap();
    }

    requestAnimationFrame(loop);
  }

  // ==================== UI & INPUT BINDINGS ====================
  window.addEventListener("keydown", (e) => {
    if (document.activeElement === nicknameInput) {
      if (e.code === "Enter") startGame();
      return;
    }
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
      e.preventDefault();
    }
    if (!keys[e.code]) edgeKeys[e.code] = true;
    keys[e.code] = true;

    if (e.code === "Escape" && !state.inLobby) {
      returnToLobby();
    } else if (e.code === "Enter" && state.inLobby) {
      startGame();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  function startGame() {
    window.soundEngine.ensure();
    const checked = document.querySelector('input[name="gameMode"]:checked');
    const mode = checked ? checked.value : "deathmatch";
    state.inLobby = false;
    lobbyBackdrop.classList.add("hidden");
    hudLayer.classList.remove("hidden");
    setupWorld(mode, false);
  }

  function returnToLobby() {
    state.inLobby = true;
    lobbyBackdrop.classList.remove("hidden");
    hudLayer.classList.add("hidden");
    setupWorld("deathmatch", true);
  }

  function syncSoundUI(on) {
    lobbySoundBtn.textContent = on ? "🔊 Sound On" : "🔇 Muted";
    hudSoundBtn.textContent = on ? "🔊" : "🔇";
  }

  startBtn.addEventListener("click", startGame);
  hudMenuBtn.addEventListener("click", returnToLobby);
  lobbySoundBtn.addEventListener("click", () => syncSoundUI(window.soundEngine.toggle()));
  hudSoundBtn.addEventListener("click", () => syncSoundUI(window.soundEngine.toggle()));

  // Touch bindings
  document.querySelectorAll(".tbtn[data-act]").forEach((btn) => {
    const act = btn.dataset.act;
    const set = (v) => (e) => {
      e.preventDefault();
      touch[act] = v;
    };
    btn.addEventListener("pointerdown", set(true));
    btn.addEventListener("pointerup", set(false));
    btn.addEventListener("pointercancel", set(false));
    btn.addEventListener("pointerleave", set(false));
  });

  // Boot into live lobby preview
  initScenery();
  setupWorld("deathmatch", true);
  requestAnimationFrame(loop);
})();
