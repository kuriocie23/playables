(() => {
  'use strict';

  // --- YouTube Playables SDK Safe Wrapper ---
  const yt = typeof window.ytgame !== 'undefined' ? window.ytgame : null;
  let firstFrameSent = false;
  let gameReadySent = false;
  let isPaused = false;
  let audioEnabled = yt && yt.system ? yt.system.isAudioEnabled() : true;

  if (yt && yt.system) {
    yt.system.onAudioEnabledChange((e) => { audioEnabled = e; });
    yt.system.onPause(() => { isPaused = true; });
    yt.system.onResume(() => { isPaused = false; lastTime = performance.now(); });
  }

  // --- Web Audio Procedural Synth + Upbeat Music ---
  let audioCtx = null;
  let muted = false;
  let musicStep = 0;
  let musicTimer = 0;
  const BASS_NOTES = [130.81, 130.81, 164.81, 196.00, 146.83, 146.83, 174.61, 196.00];
  const LEAD_NOTES = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.00, 783.99];

  function ensureAudio() {
    if (!audioEnabled || muted) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function playTone(freq, dur, type = 'sine', vol = 0.1, slide = 1) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slide !== 1) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  function updateMusic(dt) {
    if (!audioCtx || audioCtx.state !== 'running' || muted || !audioEnabled || state !== 'play') return;
    musicTimer += dt;
    if (musicTimer >= 0.18) {
      musicTimer -= 0.18;
      playTone(BASS_NOTES[musicStep % BASS_NOTES.length], 0.14, 'triangle', 0.04, 1);
      if (musicStep % 2 === 0) playTone(LEAD_NOTES[musicStep % LEAD_NOTES.length], 0.1, 'sine', 0.03, 1.02);
      musicStep++;
    }
  }

  function sfxPaint(c) { playTone(340 + Math.min(c, 18) * 26, 0.08, 'triangle', 0.12, 1.35); }
  function sfxHit() { playTone(160, 0.24, 'sawtooth', 0.15, 0.45); }
  function sfxBonus() { playTone(660, 0.12, 'sine', 0.14, 1.5); }
  function sfxShoot() { playTone(880, 0.09, 'square', 0.08, 0.4); }
  function sfxWin() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => playTone(f, 0.18, 'triangle', 0.14, 1.05), i * 85)); }
  function sfxLose() { [330, 277, 220, 165].forEach((f, i) => setTimeout(() => playTone(f, 0.2, 'sawtooth', 0.12, 0.9), i * 110)); }

  // --- Canvas & Resize ---
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, DPR = 1;

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // --- 5 Distinct Levels ---
  // 0=grey, 2=wall, 3=ice, 4=arrowU, 5=arrowR, 6=arrowD, 7=arrowL, 8=reverting, 9=teleporter
  const LEVELS = [
    {
      cols: 8, rows: 10, parTime: 35, heroStart: [3, 8],
      map: [
        [0,0,0,0,0,0,0,0],
        [0,2,0,0,0,0,2,0],
        [0,0,0,0,0,0,0,0],
        [0,0,0,2,2,0,0,0],
        [0,0,0,0,0,0,0,0],
        [0,0,0,0,0,0,0,0],
        [0,0,0,2,2,0,0,0],
        [0,0,0,0,0,0,0,0],
        [0,2,0,0,0,0,2,0],
        [0,0,0,0,0,0,0,0]
      ],
      enemies: [
        { type: 'patrol', x: 1, y: 2, dx: 1, dy: 0, speed: 2.7, hue: 285 },
        { type: 'patrol', x: 6, y: 5, dx: -1, dy: 0, speed: 2.9, hue: 285 }
      ],
      bonuses: [{ type: 'bomb', x: 4, y: 4 }]
    },
    {
      cols: 9, rows: 11, parTime: 45, heroStart: [4, 9],
      map: [
        [0,0,0,0,0,0,0,0,0],
        [0,2,0,3,3,3,0,2,0],
        [0,0,0,3,0,3,0,0,0],
        [0,0,2,0,0,0,2,0,0],
        [0,0,0,0,3,0,0,0,0],
        [0,3,3,0,3,0,3,3,0],
        [0,0,0,0,3,0,0,0,0],
        [0,0,2,0,0,0,2,0,0],
        [0,0,0,0,0,0,0,0,0],
        [0,2,0,0,0,0,0,2,0],
        [0,0,0,0,0,0,0,0,0]
      ],
      enemies: [
        { type: 'patrol', x: 1, y: 2, dx: 1, dy: 0, speed: 3.0, hue: 285 },
        { type: 'bounce', x: 7, y: 7, dx: -1, dy: -1, speed: 2.6, hue: 35 }
      ],
      bonuses: [{ type: 'speed', x: 4, y: 2 }]
    },
    {
      cols: 9, rows: 12, parTime: 50, heroStart: [4, 10],
      map: [
        [0,0,0,0,0,0,0,0,0],
        [0,2,5,5,0,7,7,2,0],
        [0,0,0,0,2,0,0,0,0],
        [0,4,0,0,0,0,0,6,0],
        [0,4,0,2,0,2,0,6,0],
        [0,0,0,0,0,0,0,0,0],
        [0,0,0,0,0,0,0,0,0],
        [0,4,0,2,0,2,0,6,0],
        [0,0,0,0,0,0,0,0,0],
        [0,0,0,0,2,0,0,0,0],
        [0,2,0,0,0,0,0,2,0],
        [0,0,0,0,0,0,0,0,0]
      ],
      enemies: [
        { type: 'patrol', x: 1, y: 5, dx: 1, dy: 0, speed: 3.1, hue: 285 },
        { type: 'hunter', x: 4, y: 1, dx: 0, dy: 1, speed: 2.2, hue: 0 }
      ],
      bonuses: [{ type: 'freeze', x: 4, y: 5 }]
    },
    {
      cols: 10, rows: 12, parTime: 55, heroStart: [4, 10],
      map: [
        [0,0,0,0,0,0,0,0,0,0],
        [0,2,0,8,0,0,8,0,2,0],
        [0,0,0,0,2,2,0,0,0,0],
        [0,0,8,0,0,0,0,8,0,0],
        [0,2,0,0,0,0,0,0,2,0],
        [0,0,0,0,8,8,0,0,0,0],
        [0,0,0,0,8,8,0,0,0,0],
        [0,2,0,0,0,0,0,0,2,0],
        [0,0,8,0,0,0,0,8,0,0],
        [0,0,0,0,2,2,0,0,0,0],
        [0,2,0,0,0,0,0,0,2,0],
        [0,0,0,0,0,0,0,0,0,0]
      ],
      enemies: [
        { type: 'patrol', x: 1, y: 2, dx: 1, dy: 0, speed: 3.2, hue: 285 },
        { type: 'bounce', x: 8, y: 5, dx: -1, dy: 1, speed: 2.8, hue: 35 },
        { type: 'hunter', x: 5, y: 1, dx: 0, dy: 1, speed: 2.3, hue: 0 }
      ],
      bonuses: [{ type: 'shot', x: 4, y: 7 }, { type: 'shot', x: 5, y: 3 }]
    },
    {
      cols: 10, rows: 13, parTime: 65, heroStart: [4, 11],
      map: [
        [9,0,0,0,2,2,0,0,0,0],
        [0,2,0,0,0,0,0,0,2,0],
        [0,0,0,3,0,0,3,0,0,0],
        [0,0,2,0,8,8,0,2,0,0],
        [0,5,0,0,0,0,0,0,7,0],
        [0,0,0,2,0,0,2,0,0,0],
        [0,0,0,0,0,0,0,0,0,0],
        [0,0,0,2,0,0,2,0,0,0],
        [0,0,0,0,8,8,0,0,0,0],
        [0,0,2,0,0,0,0,2,0,0],
        [0,0,0,0,0,0,0,0,0,0],
        [0,2,0,0,0,0,0,0,2,0],
        [0,0,0,0,2,2,0,0,0,9]
      ],
      enemies: [
        { type: 'patrol', x: 1, y: 6, dx: 1, dy: 0, speed: 3.4, hue: 285 },
        { type: 'bounce', x: 8, y: 2, dx: -1, dy: 1, speed: 3.0, hue: 35 },
        { type: 'hunter', x: 5, y: 1, dx: 0, dy: 1, speed: 2.4, hue: 0 }
      ],
      bonuses: [{ type: 'shield', x: 4, y: 6 }, { type: 'shot', x: 1, y: 10 }, { type: 'speed', x: 8, y: 10 }]
    }
  ];

  let levelIdx = 0;
  let COLS = 8, ROWS = 10;
  let grid = [];
  let painted = [];
  let revertTimers = [];
  let tileAnim = [];
  let tileFlash = [];
  let totalPaintable = 0;
  let paintedCount = 0;
  let lives = 3;
  let score = 0;
  let combo = 0;
  let levelTime = 0;
  let starsEarned = 3;
  let state = 'play';
  let shakeTime = 0;
  let shakeMag = 0;
  let showGhost = true;
  let globalTime = 0;
  let teleports = [];
  let freezeTimer = 0;

  const hero = {
    col: 3, row: 8, x: 3, y: 8, fromX: 3, fromY: 8, toX: 3, toY: 8,
    moveT: 1, baseSpeed: 7.5, dirX: 0, dirY: -1, nextDirX: 0, nextDirY: 0,
    squash: 0, blinkTimer: 2, isBlinking: false, invuln: 0,
    speedTimer: 0, shield: false, shotAmmo: 0, shotTimer: 0
  };

  let enemies = [];
  let bonuses = [];
  let bullets = [];
  let particles = [];
  let bgOrbs = Array.from({ length: 24 }, (_, i) => ({
    x: Math.random(), y: Math.random(),
    r: 0.09 + Math.random() * 0.13,
    vx: (Math.random() > 0.5 ? 1 : -1) * (0.14 + Math.random() * 0.16),
    vy: (Math.random() > 0.5 ? 1 : -1) * (0.14 + Math.random() * 0.16),
    hue: (i * 25) % 360
  }));

  function loadLevel(idx) {
    levelIdx = idx % LEVELS.length;
    const L = LEVELS[levelIdx];
    COLS = L.cols; ROWS = L.rows;
    grid = L.map.map(r => r.slice());
    painted = L.map.map(r => r.map(() => false));
    revertTimers = L.map.map(r => r.map(() => 0));
    tileAnim = L.map.map(r => r.map(() => 0));
    tileFlash = L.map.map(r => r.map(() => 0));
    teleports = [];
    totalPaintable = 0; paintedCount = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (grid[r][c] !== 2) totalPaintable++;
        if (grid[r][c] === 9) teleports.push({ c, r });
      }
    }
    hero.col = L.heroStart[0]; hero.row = L.heroStart[1];
    hero.x = hero.col; hero.y = hero.row;
    hero.fromX = hero.col; hero.fromY = hero.row;
    hero.toX = hero.col; hero.toY = hero.row;
    hero.moveT = 1; hero.dirX = 0; hero.dirY = -1;
    hero.nextDirX = 0; hero.nextDirY = 0;
    hero.squash = 0; hero.invuln = 0;
    hero.speedTimer = 0; hero.shield = false; hero.shotAmmo = 0; hero.shotTimer = 0;
    freezeTimer = 0;

    enemies = L.enemies.map(e => ({
      ...e, fromX: e.x, fromY: e.y, toX: e.x, toY: e.y,
      moveT: 1, phase: Math.random() * 6, stun: 0
    }));
    bonuses = L.bonuses.map(b => ({ ...b, taken: false, bob: Math.random() * 6 }));
    bullets = []; particles = [];
    lives = 3; combo = 0; levelTime = 0; state = 'play'; shakeTime = 0;
    showGhost = levelIdx === 0;
    paintTile(hero.col, hero.row, false);
  }

  function paintTile(c, r, withFx = true) {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS || grid[r][c] === 2) return;
    if (!painted[r][c]) {
      painted[r][c] = true;
      tileAnim[r][c] = 0.01;
      tileFlash[r][c] = 0.3; // 0.3s bright shine!
      paintedCount++;
      combo++;
      score += 10 * Math.min(5, 1 + Math.floor(combo / 5));
      if (grid[r][c] === 8) revertTimers[r][c] = 7.5;
      if (withFx) {
        sfxPaint(combo);
        spawnParticles(c + 0.5, r + 0.5, 12, '#ff4d6d', '#ffd166');
      }
      if (paintedCount >= totalPaintable && state === 'play') {
        state = 'win';
        const par = LEVELS[levelIdx].parTime;
        starsEarned = levelTime <= par * 0.7 ? 3 : levelTime <= par ? 2 : 1;
        score += starsEarned * 500 + lives * 250;
        sfxWin();
        spawnParticles(hero.x + 0.5, hero.y + 0.5, 45, '#06d6a0', '#ffd166');
        if (yt && yt.engagement) yt.engagement.sendScore({ value: score }).catch(() => {});
      }
    } else if (grid[r][c] === 8) {
      revertTimers[r][c] = 7.5;
    }
  }

  function spawnParticles(gx, gy, count, colorA, colorB) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = 1.6 + Math.random() * 4.0;
      particles.push({
        x: gx, y: gy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life: 1, decay: 1.5 + Math.random() * 1.2,
        size: 0.1 + Math.random() * 0.15, color: i % 2 === 0 ? colorA : colorB
      });
    }
  }

  function getLayout() {
    const hudH = Math.max(54, Math.min(74, H * 0.09));
    const padX = Math.max(10, W * 0.03);
    const padY = Math.max(10, H * 0.02);
    const availW = W - padX * 2;
    const availH = H - hudH - padY * 2;
    const cell = Math.floor(Math.min(availW / COLS, availH / ROWS));
    const boardW = cell * COLS;
    const boardH = cell * ROWS;
    const boardX = Math.floor((W - boardW) / 2);
    const boardY = Math.floor(hudH + (availH - boardH) / 2 + padY * 0.4);
    return { hudH, cell, boardW, boardH, boardX, boardY };
  }

  let btnMute = { x: 0, y: 0, r: 18 };
  let btnRestart = { x: 0, y: 0, r: 18 };
  let btnNext = { x: 0, y: 0, w: 140, h: 54 };

  function queueDir(dx, dy) {
    if (state !== 'play') return;
    ensureAudio();
    showGhost = false;
    hero.nextDirX = dx;
    hero.nextDirY = dy;
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a') { e.preventDefault(); queueDir(-1, 0); }
    else if (e.key === 'ArrowRight' || e.key === 'd') { e.preventDefault(); queueDir(1, 0); }
    else if (e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); queueDir(0, -1); }
    else if (e.key === 'ArrowDown' || e.key === 's') { e.preventDefault(); queueDir(0, 1); }
    else if (e.key === 'r') loadLevel(levelIdx);
  });

  let pointerDown = false, startX = 0, startY = 0;
  function getPos(e) {
    if (e.touches && e.touches.length > 0) return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    return { x: e.clientX, y: e.clientY };
  }
  function onDown(e) {
    ensureAudio();
    const p = getPos(e);
    if (Math.hypot(p.x - btnMute.x, p.y - btnMute.y) <= btnMute.r + 6) { muted = !muted; return; }
    if (Math.hypot(p.x - btnRestart.x, p.y - btnRestart.y) <= btnRestart.r + 6) { loadLevel(levelIdx); return; }
    if (state !== 'play') {
      if (p.x >= btnNext.x && p.x <= btnNext.x + btnNext.w && p.y >= btnNext.y && p.y <= btnNext.y + btnNext.h) {
        if (state === 'win') loadLevel((levelIdx + 1) % LEVELS.length);
        else loadLevel(levelIdx);
      }
      return;
    }
    pointerDown = true; startX = p.x; startY = p.y;
  }
  function onMove(e) {
    if (!pointerDown || state !== 'play') return;
    const p = getPos(e);
    const dx = p.x - startX, dy = p.y - startY;
    if (Math.abs(dx) > 18 || Math.abs(dy) > 18) {
      if (Math.abs(dx) > Math.abs(dy)) queueDir(dx > 0 ? 1 : -1, 0);
      else queueDir(0, dy > 0 ? 1 : -1);
      startX = p.x; startY = p.y;
    }
  }
  canvas.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', () => { pointerDown = false; });
  canvas.addEventListener('touchstart', (e) => { e.preventDefault(); onDown(e); }, { passive: false });
  canvas.addEventListener('touchmove', (e) => { e.preventDefault(); onMove(e); }, { passive: false });
  canvas.addEventListener('touchend', () => { pointerDown = false; });

  function canWalk(c, r) {
    return c >= 0 && c < COLS && r >= 0 && r < ROWS && grid[r][c] !== 2;
  }

  function update(dt) {
    if (isPaused) return;
    globalTime += dt;
    updateMusic(dt);

    for (const o of bgOrbs) {
      o.x += o.vx * dt; o.y += o.vy * dt;
      if (o.x < -0.1) o.x = 1.1; if (o.x > 1.1) o.x = -0.1;
      if (o.y < -0.1) o.y = 1.1; if (o.y > 1.1) o.y = -0.1;
    }

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (freezeTimer > 0) freezeTimer = Math.max(0, freezeTimer - dt);

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (tileAnim[r][c] > 0 && tileAnim[r][c] < 1) tileAnim[r][c] = Math.min(1, tileAnim[r][c] + dt * 5.5);
        if (tileFlash[r][c] > 0) tileFlash[r][c] = Math.max(0, tileFlash[r][c] - dt);
        if (state === 'play' && grid[r][c] === 8 && painted[r][c]) {
          revertTimers[r][c] -= dt;
          if (revertTimers[r][c] <= 0) {
            painted[r][c] = false; paintedCount--;
            spawnParticles(c + 0.5, r + 0.5, 6, '#9ca3af', '#6b7280');
          }
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.92; p.vy *= 0.92;
      p.life -= p.decay * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (state !== 'play') return;
    levelTime += dt;

    hero.blinkTimer -= dt;
    if (hero.blinkTimer <= 0) {
      hero.isBlinking = !hero.isBlinking;
      hero.blinkTimer = hero.isBlinking ? 0.12 : 2.0 + Math.random() * 2.0;
    }
    if (hero.invuln > 0) hero.invuln = Math.max(0, hero.invuln - dt);
    if (hero.speedTimer > 0) hero.speedTimer = Math.max(0, hero.speedTimer - dt);
    hero.squash = Math.max(0, hero.squash - dt * 5);

    if (hero.shotAmmo > 0) {
      hero.shotTimer -= dt;
      if (hero.shotTimer <= 0) {
        hero.shotTimer = 0.45; hero.shotAmmo--;
        sfxShoot();
        bullets.push({ x: hero.x + 0.5, y: hero.y + 0.5, vx: hero.dirX * 11, vy: hero.dirY * 11, life: 1.5 });
      }
    }

    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      const bc = Math.floor(b.x), br = Math.floor(b.y);
      if (b.life <= 0 || !canWalk(bc, br)) { bullets.splice(i, 1); continue; }
      for (const en of enemies) {
        if (en.stun <= 0 && Math.hypot(b.x - (en.x + 0.5), b.y - (en.y + 0.5)) < 0.6) {
          en.stun = 4.0;
          spawnParticles(en.x + 0.5, en.y + 0.5, 16, '#ffd166', '#06d6a0');
          bullets.splice(i, 1);
          break;
        }
      }
    }

    const spd = hero.baseSpeed * (hero.speedTimer > 0 ? 1.55 : 1);
    if (hero.moveT < 1) {
      hero.moveT = Math.min(1, hero.moveT + dt * spd);
      hero.x = hero.fromX + (hero.toX - hero.fromX) * hero.moveT;
      hero.y = hero.fromY + (hero.toY - hero.fromY) * hero.moveT;
      if (hero.moveT >= 1) {
        hero.col = hero.toX; hero.row = hero.toY;
        paintTile(hero.col, hero.row, true);
        for (const bn of bonuses) {
          if (!bn.taken && bn.x === hero.col && bn.y === hero.row) {
            bn.taken = true; sfxBonus();
            spawnParticles(bn.x + 0.5, bn.y + 0.5, 16, '#ffd166', '#ffffff');
            if (bn.type === 'speed') hero.speedTimer = 6.0;
            else if (bn.type === 'shot') hero.shotAmmo += 5;
            else if (bn.type === 'shield') hero.shield = true;
            else if (bn.type === 'freeze') freezeTimer = 4.5;
            else if (bn.type === 'bomb') {
              for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) paintTile(hero.col + dc, hero.row + dr, true);
            }
          }
        }
        if (grid[hero.row][hero.col] === 9 && teleports.length === 2) {
          const other = (teleports[0].c === hero.col && teleports[0].r === hero.row) ? teleports[1] : teleports[0];
          hero.col = other.c; hero.row = other.r;
          hero.x = other.c; hero.y = other.r;
          hero.fromX = other.c; hero.fromY = other.r;
          hero.toX = other.c; hero.toY = other.r;
          paintTile(hero.col, hero.row, true);
          spawnParticles(other.c + 0.5, other.r + 0.5, 18, '#a855f7', '#38bdf8');
        }
      }
    }

    if (hero.moveT >= 1) {
      const tile = grid[hero.row][hero.col];
      let dx = hero.nextDirX, dy = hero.nextDirY;
      if (tile === 4) { dx = 0; dy = -1; }
      else if (tile === 5) { dx = 1; dy = 0; }
      else if (tile === 6) { dx = 0; dy = 1; }
      else if (tile === 7) { dx = -1; dy = 0; }
      else if (tile === 3 && canWalk(hero.col + hero.dirX, hero.row + hero.dirY)) {
        dx = hero.dirX; dy = hero.dirY;
      }
      if (dx !== 0 || dy !== 0) {
        const nc = hero.col + dx, nr = hero.row + dy;
        if (canWalk(nc, nr)) {
          hero.dirX = dx; hero.dirY = dy;
          hero.fromX = hero.col; hero.fromY = hero.row;
          hero.toX = nc; hero.toY = nr;
          hero.moveT = 0; hero.squash = 1;
        } else {
          hero.nextDirX = 0; hero.nextDirY = 0;
        }
      }
    }

    for (const en of enemies) {
      en.phase += dt * 5;
      if (en.stun > 0) { en.stun = Math.max(0, en.stun - dt); continue; }
      if (freezeTimer > 0) continue;
      en.moveT += dt * en.speed;
      if (en.moveT >= 1) {
        en.moveT = 0; en.fromX = en.toX; en.fromY = en.toY;
        if (en.type === 'hunter') {
          const opts = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }]
            .filter(d => canWalk(en.fromX + d.dx, en.fromY + d.dy));
          opts.sort((a, b) => Math.hypot(en.fromX + a.dx - hero.col, en.fromY + a.dy - hero.row) -
                              Math.hypot(en.fromX + b.dx - hero.col, en.fromY + b.dy - hero.row));
          if (opts.length > 0) { en.dx = opts[0].dx; en.dy = opts[0].dy; }
        } else if (en.type === 'bounce') {
          if (!canWalk(en.fromX + en.dx, en.fromY)) en.dx = -en.dx;
          if (!canWalk(en.fromX, en.fromY + en.dy)) en.dy = -en.dy;
          if (!canWalk(en.fromX + en.dx, en.fromY + en.dy)) { en.dx = -en.dx; en.dy = -en.dy; }
        } else {
          if (!canWalk(en.fromX + en.dx, en.fromY + en.dy)) {
            const dirs = [{ dx: -en.dx, dy: -en.dy }, { dx: en.dy, dy: en.dx }, { dx: -en.dy, dy: -en.dx }];
            for (const d of dirs) {
              if (canWalk(en.fromX + d.dx, en.fromY + d.dy)) { en.dx = d.dx; en.dy = d.dy; break; }
            }
          }
        }
        if (canWalk(en.fromX + en.dx, en.fromY + en.dy)) {
          en.toX = en.fromX + en.dx; en.toY = en.fromY + en.dy;
        }
      }
      en.x = en.fromX + (en.toX - en.fromX) * en.moveT;
      en.y = en.fromY + (en.toY - en.fromY) * en.moveT;

      if (hero.invuln <= 0 && Math.hypot(en.x - hero.x, en.y - hero.y) < 0.62) {
        if (hero.shield) {
          hero.shield = false; hero.invuln = 1.2; sfxBonus();
          spawnParticles(hero.x + 0.5, hero.y + 0.5, 18, '#38bdf8', '#ffffff');
        } else {
          lives--; hero.invuln = 1.6; shakeTime = 0.35; shakeMag = 9; combo = 0; sfxHit();
          spawnParticles(hero.x + 0.5, hero.y + 0.5, 22, '#ff0055', '#ffffff');
          if (lives <= 0) { state = 'lose'; sfxLose(); }
        }
      }
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function drawHeart(cx, cy, size, filled) {
    ctx.save(); ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, size * 0.35);
    ctx.bezierCurveTo(-size * 0.6, -size * 0.25, -size * 0.5, -size * 0.75, 0, -size * 0.35);
    ctx.bezierCurveTo(size * 0.5, -size * 0.75, size * 0.6, -size * 0.25, 0, size * 0.35);
    ctx.closePath();
    ctx.fillStyle = filled ? '#ff4d6d' : 'rgba(255,255,255,0.22)';
    ctx.fill(); ctx.restore();
  }

  function drawStar(cx, cy, r, filled) {
    ctx.save(); ctx.translate(cx, cy); ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fillStyle = filled ? '#ffd166' : 'rgba(255,255,255,0.2)';
    ctx.fill(); ctx.restore();
  }

  function draw() {
    const hueShift = (globalTime * 18) % 360;
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, `hsl(${(225 + hueShift * 0.2) % 360}, 65%, 22%)`);
    bg.addColorStop(0.5, `hsl(${(265 + hueShift * 0.25) % 360}, 60%, 26%)`);
    bg.addColorStop(1, `hsl(${(200 + hueShift * 0.2) % 360}, 68%, 20%)`);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    for (const o of bgOrbs) {
      const ox = o.x * W, oy = o.y * H, or = o.r * Math.min(W, H);
      const og = ctx.createRadialGradient(ox, oy, 0, ox, oy, or);
      og.addColorStop(0, `hsla(${(o.hue + globalTime * 25) % 360}, 90%, 65%, 0.42)`);
      og.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = og; ctx.beginPath(); ctx.arc(ox, oy, or, 0, Math.PI * 2); ctx.fill();
    }

    const { hudH, cell, boardW, boardH, boardX, boardY } = getLayout();

    ctx.save();
    if (shakeTime > 0) ctx.translate((Math.random() - 0.5) * 2 * shakeMag, (Math.random() - 0.5) * 2 * shakeMag);

    roundRect(boardX - 8, boardY - 8, boardW + 16, boardH + 16, 16);
    ctx.fillStyle = 'rgba(15, 20, 40, 0.78)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 2; ctx.stroke();

    const pad = Math.max(2, cell * 0.06);
    const rad = Math.max(4, cell * 0.16);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const tx = boardX + c * cell + pad, ty = boardY + r * cell + pad, ts = cell - pad * 2;
        const type = grid[r][c], isP = painted[r][c];

        if (type === 2) {
          // 3D Wall block
          roundRect(tx, ty, ts, ts, rad);
          const wg = ctx.createLinearGradient(tx, ty, tx, ty + ts);
          wg.addColorStop(0, '#475569'); wg.addColorStop(1, '#1e293b');
          ctx.fillStyle = wg; ctx.fill();
          ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.5; ctx.stroke();
        } else {
          const a = tileAnim[r][c] || 1;
          const sc = isP && a < 1 ? 0.76 + 0.24 * Math.sin(a * Math.PI * 0.65) : 1;
          ctx.save();
          ctx.translate(tx + ts / 2, ty + ts / 2);
          ctx.scale(sc, sc);
          roundRect(-ts / 2, -ts / 2, ts, ts, rad);

          if (isP) {
            const pg = ctx.createLinearGradient(-ts / 2, -ts / 2, ts / 2, ts / 2);
            pg.addColorStop(0, '#ff758f'); pg.addColorStop(1, '#ff4d6d');
            ctx.fillStyle = pg; ctx.fill();
            // Glossy highlight
            roundRect(-ts / 2 + 2, -ts / 2 + 2, ts - 4, ts * 0.34, rad * 0.6);
            ctx.fillStyle = 'rgba(255,255,255,0.24)'; ctx.fill();
            // 0.3s bright shine flash
            if (tileFlash[r][c] > 0) {
              ctx.fillStyle = `rgba(255,255,255,${(tileFlash[r][c] / 0.3) * 0.65})`;
              roundRect(-ts / 2, -ts / 2, ts, ts, rad); ctx.fill();
            }
          } else if (type === 3) {
            const ig = ctx.createLinearGradient(-ts / 2, -ts / 2, ts / 2, ts / 2);
            ig.addColorStop(0, '#7dd3fc'); ig.addColorStop(1, '#0284c7');
            ctx.fillStyle = ig; ctx.fill();
          } else if (type >= 4 && type <= 7) {
            ctx.fillStyle = '#6366f1'; ctx.fill();
          } else if (type === 8) {
            ctx.fillStyle = '#94a3b8'; ctx.fill();
          } else if (type === 9) {
            ctx.fillStyle = '#9333ea'; ctx.fill();
          } else {
            // Grey unpainted tile with 3D bevel + 4 rivets + subtle shimmer
            const pulse = Math.sin(globalTime * 3.5 + c * 0.6 + r * 0.4) * 14;
            const gg = ctx.createLinearGradient(-ts / 2, -ts / 2, -ts / 2, ts / 2);
            gg.addColorStop(0, `rgb(${112 + pulse},${122 + pulse},${145 + pulse})`);
            gg.addColorStop(1, `rgb(${78 + pulse},${86 + pulse},${106 + pulse})`);
            ctx.fillStyle = gg; ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.2)';
            const d = ts * 0.25, rr = Math.max(1.3, ts * 0.055);
            [[-d, -d], [d, -d], [-d, d], [d, d]].forEach(([rx, ry]) => {
              ctx.beginPath(); ctx.arc(rx, ry, rr, 0, Math.PI * 2); ctx.fill();
            });
          }

          if (type >= 4 && type <= 7) {
            ctx.save(); ctx.rotate((type - 4) * Math.PI / 2);
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(0, ts * 0.22); ctx.lineTo(0, -ts * 0.22);
            ctx.moveTo(-ts * 0.14, -ts * 0.08); ctx.lineTo(0, -ts * 0.22); ctx.lineTo(ts * 0.14, -ts * 0.08);
            ctx.stroke(); ctx.restore();
          } else if (type === 9) {
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(0, 0, ts * 0.26 + Math.sin(globalTime * 5) * 2, 0, Math.PI * 2); ctx.stroke();
          } else if (type === 8 && isP) {
            ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(0, 0, ts * 0.24, -Math.PI / 2, -Math.PI / 2 + (revertTimers[r][c] / 7.5) * Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }

    // Bonuses with drawn icons
    for (const bn of bonuses) {
      if (bn.taken) continue;
      const bx = boardX + (bn.x + 0.5) * cell;
      const by = boardY + (bn.y + 0.5) * cell + Math.sin(globalTime * 5 + bn.bob) * 3;
      const br = cell * 0.34;
      const pulse = 1 + Math.sin(globalTime * 7) * 0.1;
      ctx.save(); ctx.translate(bx, by); ctx.scale(pulse, pulse);
      ctx.fillStyle = bn.type === 'speed' ? '#f59e0b' : bn.type === 'shot' ? '#0ea5e9' :
                      bn.type === 'shield' ? '#10b981' : bn.type === 'freeze' ? '#38bdf8' : '#ec4899';
      ctx.beginPath(); ctx.arc(0, 0, br, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      if (bn.type === 'speed') {
        ctx.beginPath(); ctx.moveTo(2, -br * 0.5); ctx.lineTo(-4, 1); ctx.lineTo(1, 1); ctx.lineTo(-2, br * 0.5); ctx.stroke();
      } else if (bn.type === 'shot') {
        ctx.beginPath(); ctx.arc(0, 0, br * 0.35, 0, Math.PI * 2); ctx.fill();
      } else if (bn.type === 'shield') {
        ctx.beginPath(); ctx.rect(-br * 0.35, -br * 0.35, br * 0.7, br * 0.7); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(-br * 0.4, 0); ctx.lineTo(br * 0.4, 0); ctx.moveTo(0, -br * 0.4); ctx.lineTo(0, br * 0.4); ctx.stroke();
      }
      ctx.restore();
    }

    ctx.fillStyle = '#38bdf8';
    for (const b of bullets) {
      ctx.beginPath(); ctx.arc(boardX + b.x * cell, boardY + b.y * cell, cell * 0.16, 0, Math.PI * 2); ctx.fill();
    }

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(boardX + p.x * cell, boardY + p.y * cell, p.size * cell, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Big Enemies (>= 80% of a tile)
    for (const en of enemies) {
      const ex = boardX + (en.x + 0.5) * cell, ey = boardY + (en.y + 0.5) * cell;
      const er = cell * 0.42;
      ctx.save(); ctx.translate(ex, ey);
      if (en.stun > 0 || freezeTimer > 0) ctx.globalAlpha = 0.55;
      ctx.save(); ctx.rotate(en.phase * 0.6);
      ctx.fillStyle = `hsl(${en.hue}, 85%, 42%)`;
      const spikes = en.type === 'patrol' ? 8 : en.type === 'bounce' ? 6 : 10;
      for (let i = 0; i < spikes; i++) {
        ctx.rotate((Math.PI * 2) / spikes);
        ctx.beginPath(); ctx.moveTo(er * 0.72, -er * 0.18); ctx.lineTo(er * 1.08, 0); ctx.lineTo(er * 0.72, er * 0.18); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = `hsl(${en.hue}, 92%, 56%)`;
      ctx.beginPath(); ctx.arc(0, 0, er * 0.85, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-er * 0.28, -er * 0.08, er * 0.22, 0, Math.PI * 2); ctx.arc(er * 0.28, -er * 0.08, er * 0.22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.arc(-er * 0.26, -er * 0.06, er * 0.11, 0, Math.PI * 2); ctx.arc(er * 0.26, -er * 0.06, er * 0.11, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Hero
    if (hero.invuln <= 0 || Math.floor(hero.invuln * 12) % 2 === 0) {
      const danceY = state === 'win' ? Math.abs(Math.sin(globalTime * 10)) * -cell * 0.3 : 0;
      const hx = boardX + (hero.x + 0.5) * cell, hy = boardY + (hero.y + 0.5) * cell + danceY;
      const hr = cell * 0.42;
      const sq = Math.sin(hero.squash * Math.PI) * 0.22;
      ctx.save(); ctx.translate(hx, hy);
      ctx.scale(hero.dirX !== 0 ? 1 + sq : 1 - sq, hero.dirY !== 0 ? 1 + sq : 1 - sq);
      if (hero.shield) { ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, hr * 1.2, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = '#06d6a0'; ctx.beginPath(); ctx.arc(0, 0, hr, 0, Math.PI * 2); ctx.fill();
      if (hero.isBlinking) {
        ctx.strokeStyle = '#111'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(-hr * 0.4, -hr * 0.1); ctx.lineTo(-hr * 0.15, -hr * 0.1);
        ctx.moveTo(hr * 0.15, -hr * 0.1); ctx.lineTo(hr * 0.4, -hr * 0.1); ctx.stroke();
      } else {
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(-hr * 0.28, -hr * 0.1, hr * 0.22, 0, Math.PI * 2); ctx.arc(hr * 0.28, -hr * 0.1, hr * 0.22, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(-hr * 0.26 + hero.dirX * hr * 0.08, -hr * 0.1 + hero.dirY * hr * 0.08, hr * 0.11, 0, Math.PI * 2);
        ctx.arc(hr * 0.26 + hero.dirX * hr * 0.08, -hr * 0.1 + hero.dirY * hr * 0.08, hr * 0.11, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (showGhost && state === 'play') {
      const t = (globalTime % 1.5) / 1.5;
      const gx = boardX + (hero.x + 0.5) * cell, gy = boardY + (hero.y + 0.5 - t * 2.2) * cell;
      ctx.save(); ctx.globalAlpha = Math.sin(t * Math.PI) * 0.85; ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(gx, gy, cell * 0.26, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.restore();

    // --- HUD ---
    ctx.fillStyle = 'rgba(10, 14, 30, 0.82)'; ctx.fillRect(0, 0, W, hudH);
    for (let i = 0; i < 3; i++) drawHeart(24 + i * 26, hudH * 0.5, 20, i < lives);

    const barW = Math.min(160, W * 0.3), barX = (W - barW) / 2, barY = (hudH - 12) / 2;
    roundRect(barX, barY, barW, 12, 6); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
    const pct = totalPaintable > 0 ? paintedCount / totalPaintable : 0;
    if (pct > 0) { roundRect(barX, barY, Math.max(12, barW * pct), 12, 6); ctx.fillStyle = '#ff4d6d'; ctx.fill(); }

    // Mute & Restart buttons WITH DRAWN ICONS
    btnMute = { x: W - 62, y: hudH / 2, r: 17 };
    btnRestart = { x: W - 24, y: hudH / 2, r: 17 };
    [btnMute, btnRestart].forEach(b => {
      ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    });
    // Speaker icon
    ctx.save(); ctx.translate(btnMute.x, btnMute.y); ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(-6, -3); ctx.lineTo(-2, -3); ctx.lineTo(3, -7); ctx.lineTo(3, 7); ctx.lineTo(-2, 3); ctx.lineTo(-6, 3); ctx.closePath(); ctx.fill();
    if (muted) { ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-7, -7); ctx.lineTo(7, 7); ctx.stroke(); }
    ctx.restore();
    // Restart icon
    ctx.save(); ctx.translate(btnRestart.x, btnRestart.y); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, 0, 7, 0.3, Math.PI * 1.75); ctx.stroke();
    ctx.restore();

    if (state !== 'play') {
      ctx.fillStyle = 'rgba(10, 12, 24, 0.72)'; ctx.fillRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2;
      if (state === 'win') for (let i = 0; i < 3; i++) drawStar(cx + (i - 1) * 44, cy - 44, 18, i < starsEarned);
      btnNext = { x: cx - 70, y: cy + 20, w: 140, h: 54 };
      roundRect(btnNext.x, btnNext.y, btnNext.w, btnNext.h, 27);
      ctx.fillStyle = state === 'win' ? '#06d6a0' : '#ffd166'; ctx.fill();
      ctx.fillStyle = '#141829'; ctx.beginPath();
      if (state === 'win') {
        ctx.moveTo(cx - 10, btnNext.y + 15); ctx.lineTo(cx + 16, btnNext.y + 27); ctx.lineTo(cx - 10, btnNext.y + 39); ctx.closePath(); ctx.fill();
      } else {
        ctx.arc(cx, btnNext.y + 27, 12, 0.3, Math.PI * 1.75); ctx.lineWidth = 3.5; ctx.strokeStyle = '#141829'; ctx.stroke();
      }
    }
  }

  loadLevel(0);
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    draw();
    if (!firstFrameSent) { firstFrameSent = true; if (yt && yt.game) yt.game.firstFrameReady(); }
    if (!gameReadySent) { gameReadySent = true; if (yt && yt.game) yt.game.gameReady(); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  window.__REPEINT_STATE__ = () => ({ levelIdx, state, lives, paintedCount, totalPaintable, score, layout: getLayout() });
  window.__REPEINT_LOAD__ = (i) => loadLevel(i);
})();
