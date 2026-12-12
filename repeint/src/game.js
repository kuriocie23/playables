(() => {
  'use strict';

  const yt = typeof window.ytgame !== 'undefined' ? window.ytgame : null;
  let firstFrameSent = false, gameReadySent = false, isPaused = false;
  let audioEnabled = yt && yt.system ? yt.system.isAudioEnabled() : true;
  if (yt && yt.system) {
    yt.system.onAudioEnabledChange((e) => { audioEnabled = e; });
    yt.system.onPause(() => { isPaused = true; });
    yt.system.onResume(() => { isPaused = false; lastTime = performance.now(); });
  }

  let audioCtx = null, muted = false, musicStep = 0, musicTimer = 0;
  const BASS_NOTES = [130.81, 130.81, 164.81, 196.00, 146.83, 146.83, 174.61, 196.00];
  const LEAD_NOTES = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.00, 783.99];
  function ensureAudio() {
    if (!audioEnabled || muted) return null;
    if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }
  function playTone(freq, dur, type = 'sine', vol = 0.1, slide = 1) {
    const ctx = ensureAudio(); if (!ctx) return;
    const now = ctx.currentTime, osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, now);
    if (slide !== 1) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), now + dur);
    gain.gain.setValueAtTime(vol, now); gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain); gain.connect(ctx.destination); osc.start(now); osc.stop(now + dur);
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

  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, DPR = 1;

  // --- Preload Candy World WebP Assets ---
  const ASSETS = {};
  const ASSET_NAMES = [
    'bonus_bombe','bonus_bouclier','bonus_canon','bonus_eclair','bonus_flocon',
    'case_fleche','case_fragile','case_glace','case_mur','case_peinte','case_teleporteur','case_vide',
    'decor_devant_paysage','decor_devant_portrait','decor_fond_paysage','decor_fond_portrait','decor_milieu_paysage','decor_milieu_portrait',
    'effet_confettis','effet_eclaboussure','effet_etincelles',
    'ennemi_piquant_1','ennemi_piquant_2','ennemi_rebond_1','ennemi_rebond_2','ennemi_reglisse_1','ennemi_reglisse_2',
    'heros_cligne','heros_ecrase','heros_glisse_droite','heros_glisse_haut','heros_joie','heros_peur','heros_repos','heros_victoire',
    'ui_barre_progression','ui_bouton_rejouer','ui_bouton_son','ui_cadre_grille','ui_coeur_plein','ui_coeur_vide','ui_etoile_pleine','ui_etoile_vide'
  ];
  for (const name of ASSET_NAMES) {
    const img = new Image();
    img.src = `assets/bonbons/${name}.webp`;
    ASSETS[name] = img;
  }
  function drawImg(name, x, y, w, h) {
    const img = ASSETS[name];
    if (img && img.complete && img.naturalWidth > 0) { ctx.drawImage(img, x, y, w, h); return true; }
    return false;
  }
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize); resize();

  // 5 World Themes
  const WORLDS = [
    { name: 'candy', bg1: '#ff6b9d', bg2: '#ffc3d8', hudBg: '#e11d48', tileTop: '#f5e6d3', tileSide: '#d4b499', paint1: '#ff1e56', paint2: '#ff7eb3', wall1: '#78350f', wall2: '#451a03', accent: '#fde047' },
    { name: 'jungle', bg1: '#0f766e', bg2: '#6ee7b7', hudBg: '#14532d', tileTop: '#cbd5c0', tileSide: '#849b76', paint1: '#f59e0b', paint2: '#fde047', wall1: '#3f6212', wall2: '#1a2e05', accent: '#4ade80' },
    { name: 'ice', bg1: '#1d4ed8', bg2: '#93c5fd', hudBg: '#0369a1', tileTop: '#e0f2fe', tileSide: '#7dd3fc', paint1: '#06b6d4', paint2: '#67e8f9', wall1: '#0284c7', wall2: '#075985', accent: '#e0f2fe' },
    { name: 'lava', bg1: '#450a0a', bg2: '#b91c1c', hudBg: '#7f1d1d', tileTop: '#78716c', tileSide: '#44403c', paint1: '#f97316', paint2: '#fde047', wall1: '#292524', wall2: '#0c0a09', accent: '#facc15' },
    { name: 'space', bg1: '#1e1b4b', bg2: '#4c1d95', hudBg: '#312e81', tileTop: '#cbd5e1', tileSide: '#64748b', paint1: '#d946ef', paint2: '#f5d0fe', wall1: '#334155', wall2: '#0f172a', accent: '#f0abfc' }
  ];

  const LEVELS = [
    {
      cols: 8, rows: 10, parTime: 35, heroStart: [3, 8],
      map: [
        [0,0,0,0,0,0,0,0],[0,2,0,0,0,0,2,0],[0,0,0,0,0,0,0,0],[0,0,0,2,2,0,0,0],[0,0,0,0,0,0,0,0],
        [0,0,0,0,0,0,0,0],[0,0,0,2,2,0,0,0],[0,0,0,0,0,0,0,0],[0,2,0,0,0,0,2,0],[0,0,0,0,0,0,0,0]
      ],
      enemies: [{ type: 'patrol', x: 1, y: 2, dx: 1, dy: 0, speed: 2.7, hue: 275 }, { type: 'bounce', x: 6, y: 5, dx: -1, dy: -1, speed: 2.5, hue: 35 }],
      bonuses: [{ type: 'bomb', x: 4, y: 4 }]
    },
    {
      cols: 9, rows: 11, parTime: 45, heroStart: [4, 9],
      map: [
        [0,0,0,0,0,0,0,0,0],[0,2,0,3,3,3,0,2,0],[0,0,0,3,0,3,0,0,0],[0,0,2,0,0,0,2,0,0],[0,0,0,0,3,0,0,0,0],
        [0,3,3,0,3,0,3,3,0],[0,0,0,0,3,0,0,0,0],[0,0,2,0,0,0,2,0,0],[0,0,0,0,0,0,0,0,0],[0,2,0,0,0,0,0,2,0],[0,0,0,0,0,0,0,0,0]
      ],
      enemies: [{ type: 'patrol', x: 1, y: 2, dx: 1, dy: 0, speed: 3.0, hue: 275 }, { type: 'bounce', x: 7, y: 7, dx: -1, dy: -1, speed: 2.6, hue: 35 }],
      bonuses: [{ type: 'speed', x: 4, y: 2 }]
    },
    {
      cols: 9, rows: 12, parTime: 50, heroStart: [4, 10],
      map: [
        [0,0,0,0,0,0,0,0,0],[0,2,5,5,0,7,7,2,0],[0,0,0,0,2,0,0,0,0],[0,4,0,0,0,0,0,6,0],[0,4,0,2,0,2,0,6,0],[0,0,0,0,0,0,0,0,0],
        [0,0,0,0,0,0,0,0,0],[0,4,0,2,0,2,0,6,0],[0,0,0,0,0,0,0,0,0],[0,0,0,0,2,0,0,0,0],[0,2,0,0,0,0,0,2,0],[0,0,0,0,0,0,0,0,0]
      ],
      enemies: [{ type: 'patrol', x: 1, y: 5, dx: 1, dy: 0, speed: 3.1, hue: 275 }, { type: 'hunter', x: 4, y: 1, dx: 0, dy: 1, speed: 2.2, hue: 0 }],
      bonuses: [{ type: 'freeze', x: 4, y: 5 }]
    },
    {
      cols: 10, rows: 12, parTime: 55, heroStart: [4, 10],
      map: [
        [0,0,0,0,0,0,0,0,0,0],[0,2,0,8,0,0,8,0,2,0],[0,0,0,0,2,2,0,0,0,0],[0,0,8,0,0,0,0,8,0,0],[0,2,0,0,0,0,0,0,2,0],[0,0,0,0,8,8,0,0,0,0],
        [0,0,0,0,8,8,0,0,0,0],[0,2,0,0,0,0,0,0,2,0],[0,0,8,0,0,0,0,8,0,0],[0,0,0,0,2,2,0,0,0,0],[0,2,0,0,0,0,0,0,2,0],[0,0,0,0,0,0,0,0,0,0]
      ],
      enemies: [{ type: 'patrol', x: 1, y: 2, dx: 1, dy: 0, speed: 3.2, hue: 275 }, { type: 'bounce', x: 8, y: 5, dx: -1, dy: 1, speed: 2.8, hue: 35 }, { type: 'hunter', x: 5, y: 1, dx: 0, dy: 1, speed: 2.3, hue: 0 }],
      bonuses: [{ type: 'shot', x: 4, y: 7 }, { type: 'shot', x: 5, y: 3 }]
    },
    {
      cols: 10, rows: 13, parTime: 65, heroStart: [4, 11],
      map: [
        [9,0,0,0,2,2,0,0,0,0],[0,2,0,0,0,0,0,0,2,0],[0,0,0,3,0,0,3,0,0,0],[0,0,2,0,8,8,0,2,0,0],[0,5,0,0,0,0,0,0,7,0],[0,0,0,2,0,0,2,0,0,0],
        [0,0,0,0,0,0,0,0,0,0],[0,0,0,2,0,0,2,0,0,0],[0,0,0,0,8,8,0,0,0,0],[0,0,2,0,0,0,0,2,0,0],[0,0,0,0,0,0,0,0,0,0],[0,2,0,0,0,0,0,0,2,0],[0,0,0,0,2,2,0,0,0,9]
      ],
      enemies: [{ type: 'patrol', x: 1, y: 6, dx: 1, dy: 0, speed: 3.4, hue: 275 }, { type: 'bounce', x: 8, y: 2, dx: -1, dy: 1, speed: 3.0, hue: 35 }, { type: 'hunter', x: 5, y: 1, dx: 0, dy: 1, speed: 2.4, hue: 0 }],
      bonuses: [{ type: 'shield', x: 4, y: 6 }, { type: 'shot', x: 1, y: 10 }, { type: 'speed', x: 8, y: 10 }]
    }
  ];

  let levelIdx = 0, COLS = 8, ROWS = 10, grid = [], painted = [], revertTimers = [], tileAnim = [], tileFlash = [];
  let totalPaintable = 0, paintedCount = 0, lives = 3, score = 0, combo = 0, levelTime = 0, starsEarned = 3;
  let state = 'play', shakeTime = 0, shakeMag = 0, showGhost = true, globalTime = 0, teleports = [], freezeTimer = 0, bonusSpawnTimer = 18, midSpawned = false;

  const hero = {
    col: 3, row: 8, x: 3, y: 8, fromX: 3, fromY: 8, toX: 3, toY: 8,
    moveT: 1, baseSpeed: 12, dirX: 0, dirY: -1, nextDirX: 0, nextDirY: 0,
    squash: 0, blinkTimer: 2, isBlinking: false, invuln: 0, smileTimer: 0,
    speedTimer: 0, shield: false, shotAmmo: 0, shotTimer: 0
  };
  let enemies = [], bonuses = [], bullets = [], particles = [], trail = [], ripples = [], floatTexts = [];
  let scenery = Array.from({ length: 18 }, (_, i) => ({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random() * 0.9, v: 0.04 + Math.random() * 0.08, p: i * 1.3 }));

  function loadLevel(idx) {
    levelIdx = idx % LEVELS.length;
    const L = LEVELS[levelIdx];
    COLS = L.cols; ROWS = L.rows;
    // In 16:9 landscape, transpose the grid so it fills >= 70% width and >= 90% height!
    const landscape = W > H;
    if (landscape) {
      COLS = L.rows; ROWS = L.cols;
      grid = Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, c) => L.map[c][r]));
    } else {
      grid = L.map.map(r => r.slice());
    }
    painted = grid.map(r => r.map(() => false));
    revertTimers = grid.map(r => r.map(() => 0));
    tileAnim = grid.map(r => r.map(() => 0));
    tileFlash = grid.map(r => r.map(() => 0));
    teleports = []; totalPaintable = 0; paintedCount = 0;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (grid[r][c] !== 2) totalPaintable++;
      if (grid[r][c] === 9) teleports.push({ c, r });
    }
    hero.col = landscape ? L.heroStart[1] : L.heroStart[0];
    hero.row = landscape ? L.heroStart[0] : L.heroStart[1];
    hero.x = hero.col; hero.y = hero.row; hero.fromX = hero.col; hero.fromY = hero.row; hero.toX = hero.col; hero.toY = hero.row;
    hero.moveT = 1; hero.dirX = 0; hero.dirY = -1; hero.nextDirX = 0; hero.nextDirY = 0;
    hero.squash = 0; hero.invuln = 0; hero.smileTimer = 0; hero.speedTimer = 0; hero.shield = false; hero.shotAmmo = 0; hero.shotTimer = 0;
    freezeTimer = 0;
    enemies = L.enemies.map(e => {
      const ex = landscape ? e.y : e.x, ey = landscape ? e.x : e.y;
      const edx = landscape ? e.dy : e.dx, edy = landscape ? e.dx : e.dy;
      return { ...e, x: ex, y: ey, dx: edx, dy: edy, fromX: ex, fromY: ey, toX: ex, toY: ey, moveT: 1, phase: Math.random() * 6, stun: 0 };
    });
    bonuses = L.bonuses.map(b => ({ ...b, x: landscape ? b.y : b.x, y: landscape ? b.x : b.y, taken: false, bob: Math.random() * 6 }));
    bullets = []; particles = []; lives = 3; combo = 0; levelTime = 0; state = 'play'; shakeTime = 0;
    showGhost = levelIdx === 0;
    paintTile(hero.col, hero.row, false);
  }

  function paintTile(c, r, withFx = true) {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS || grid[r][c] === 2) return;
    if (!painted[r][c]) {
      painted[r][c] = true; tileAnim[r][c] = 0.01; tileFlash[r][c] = 0.3;
      paintedCount++; combo++; score += 10 * Math.min(5, 1 + Math.floor(combo / 5));
      hero.smileTimer = 0.6;
      if (grid[r][c] === 8) revertTimers[r][c] = 7.5;
      if (withFx) {
        sfxPaint(combo);
        if (paintedCount % 15 === 0) hero.shotAmmo = Math.min(8, hero.shotAmmo + 1);
        spawnParticles(c + 0.5, r + 0.5, 12, WORLDS[levelIdx].paint1, '#ffd166');
        ripples.push({ x: c + 0.5, y: r + 0.5, r: 0.2, maxR: 1.6, life: 0.35, color: WORLDS[levelIdx].paint2 });
        const mult = Math.min(5, 1 + Math.floor(combo / 5));
        if (mult > 1 && combo % 5 === 0) floatTexts.push({ x: c + 0.5, y: r + 0.2, text: `x${mult}`, life: 0.7 });
        if (paintedCount === Math.floor(totalPaintable * 0.9)) {
          floatTexts.push({ x: COLS / 2, y: ROWS / 2, text: '90% RUSH!', life: 1.2 });
          sfxBonus();
        }
      }
      if (paintedCount >= totalPaintable && state === 'play') {
        state = 'win';
        const par = LEVELS[levelIdx].parTime;
        starsEarned = levelTime <= par * 0.7 ? 3 : levelTime <= par ? 2 : 1;
        score += starsEarned * 500 + lives * 250;
        sfxWin(); spawnParticles(hero.x + 0.5, hero.y + 0.5, 45, '#06d6a0', '#ffd166');
        if (yt && yt.engagement) yt.engagement.sendScore({ value: score }).catch(() => {});
        try { const sv = JSON.parse(localStorage.getItem('rp_stars') || '{}'); sv[levelIdx] = Math.max(sv[levelIdx] || 0, starsEarned); localStorage.setItem('rp_stars', JSON.stringify(sv)); if (yt && yt.game && yt.game.saveData) yt.game.saveData(JSON.stringify(sv)).catch(() => {}); } catch (_) {}
      }
    } else if (grid[r][c] === 8) revertTimers[r][c] = 7.5;
  }

  function spawnParticles(gx, gy, count, colorA, colorB) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5, spd = 1.6 + Math.random() * 4.0;
      particles.push({ x: gx, y: gy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 1, decay: 1.5 + Math.random() * 1.2, size: 0.1 + Math.random() * 0.15, color: i % 2 === 0 ? colorA : colorB });
    }
  }

  function getLayout() {
    const hudH = Math.max(48, Math.min(64, H * 0.075));
    const padX = Math.max(6, W * 0.015), padY = Math.max(6, H * 0.01);
    const availW = W - padX * 2, availH = H - hudH - padY * 2;
    const cell = Math.floor(Math.min(availW / COLS, availH / ROWS));
    const boardW = cell * COLS, boardH = cell * ROWS;
    const boardX = Math.floor((W - boardW) / 2), boardY = Math.floor(hudH + (availH - boardH) / 2);
    return { hudH, cell, boardW, boardH, boardX, boardY };
  }

  let btnMute = { x: 0, y: 0, r: 18 }, btnRestart = { x: 0, y: 0, r: 18 }, btnNext = { x: 0, y: 0, w: 140, h: 54 }, levelPills = [];
  let btnBounce = 0;

  function queueDir(dx, dy) { if (state !== 'play') return; ensureAudio(); showGhost = false; hero.nextDirX = dx; hero.nextDirY = dy; }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a') { e.preventDefault(); queueDir(-1, 0); }
    else if (e.key === 'ArrowRight' || e.key === 'd') { e.preventDefault(); queueDir(1, 0); }
    else if (e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); queueDir(0, -1); }
    else if (e.key === 'ArrowDown' || e.key === 's') { e.preventDefault(); queueDir(0, 1); }
    else if (e.key === 'r') loadLevel(levelIdx);
  });

  let pointerDown = false, startX = 0, startY = 0;
  function getPos(e) { return (e.touches && e.touches.length > 0) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : { x: e.clientX, y: e.clientY }; }
  function onDown(e) {
    ensureAudio(); const p = getPos(e);
    if (Math.hypot(p.x - btnMute.x, p.y - btnMute.y) <= btnMute.r + 6) { muted = !muted; btnBounce = 0.2; return; }
    if (Math.hypot(p.x - btnRestart.x, p.y - btnRestart.y) <= btnRestart.r + 6) { btnBounce = 0.2; loadLevel(levelIdx); return; }
    for (const lp of levelPills) {
      if (Math.hypot(p.x - lp.x, p.y - lp.y) <= lp.r + 4) { loadLevel(lp.i); return; }
    }
    if (state !== 'play') {
      if (p.x >= btnNext.x && p.x <= btnNext.x + btnNext.w && p.y >= btnNext.y && p.y <= btnNext.y + btnNext.h) {
        if (state === 'win') loadLevel((levelIdx + 1) % LEVELS.length); else loadLevel(levelIdx);
      }
      return;
    }
    pointerDown = true; startX = p.x; startY = p.y;
  }
  function onMove(e) {
    if (!pointerDown || state !== 'play') return;
    const p = getPos(e), dx = p.x - startX, dy = p.y - startY;
    if (Math.abs(dx) > 18 || Math.abs(dy) > 18) {
      if (Math.abs(dx) > Math.abs(dy)) queueDir(dx > 0 ? 1 : -1, 0); else queueDir(0, dy > 0 ? 1 : -1);
      startX = p.x; startY = p.y;
    }
  }
  canvas.addEventListener('mousedown', onDown); window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', () => { pointerDown = false; });
  canvas.addEventListener('touchstart', (e) => { e.preventDefault(); onDown(e); }, { passive: false });
  canvas.addEventListener('touchmove', (e) => { e.preventDefault(); onMove(e); }, { passive: false });
  canvas.addEventListener('touchend', () => { pointerDown = false; });

  function canWalk(c, r) { return c >= 0 && c < COLS && r >= 0 && r < ROWS && grid[r][c] !== 2; }

  function update(dt) {
    if (isPaused) return;
    globalTime += dt; updateMusic(dt);
    if (btnBounce > 0) btnBounce = Math.max(0, btnBounce - dt);
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (freezeTimer > 0) freezeTimer = Math.max(0, freezeTimer - dt);
    if (hero.smileTimer > 0) hero.smileTimer = Math.max(0, hero.smileTimer - dt);

    for (const s of scenery) { s.y += s.v * dt; if (s.y > 1.1) s.y = -0.1; }

    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (tileAnim[r][c] > 0 && tileAnim[r][c] < 1) tileAnim[r][c] = Math.min(1, tileAnim[r][c] + dt * 5.5);
      if (tileFlash[r][c] > 0) tileFlash[r][c] = Math.max(0, tileFlash[r][c] - dt);
      if (state === 'play' && grid[r][c] === 8 && painted[r][c]) {
        revertTimers[r][c] -= dt;
        if (revertTimers[r][c] <= 0) { painted[r][c] = false; paintedCount--; spawnParticles(c + 0.5, r + 0.5, 6, '#9ca3af', '#6b7280'); }
      }
    }
    for (let i = trail.length - 1; i >= 0; i--) { trail[i].life -= dt; if (trail[i].life <= 0) trail.splice(i, 1); }
    for (let i = ripples.length - 1; i >= 0; i--) { ripples[i].life -= dt; ripples[i].r += dt * 4.2; if (ripples[i].life <= 0) ripples.splice(i, 1); }
    for (let i = floatTexts.length - 1; i >= 0; i--) { floatTexts[i].life -= dt; floatTexts[i].y -= dt * 1.4; if (floatTexts[i].life <= 0) floatTexts.splice(i, 1); }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.life -= p.decay * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (state === 'win') {
      if (Math.random() < 0.14) {
        spawnParticles(Math.random() * COLS, Math.random() * ROWS * 0.7, 14, WORLDS[levelIdx].paint2, '#fde047');
      }
    }
    if (state !== 'play') return;
    levelTime += dt;
    // Dynamic bonus spawning every 15s (cross, rain, freeze, speed, shield, life)
    bonusSpawnTimer -= dt;
    if (bonusSpawnTimer <= 0) {
      bonusSpawnTimer = 15;
      const types = ['cross', 'rain', 'freeze', 'speed', 'shield', 'life'];
      const rc = Math.floor(Math.random() * COLS), rr = Math.floor(Math.random() * ROWS);
      if (canWalk(rc, rr)) bonuses.push({ type: types[Math.floor(Math.random() * types.length)], x: rc, y: rr, taken: false, bob: Math.random() * 6, ttl: 12 });
    }
    for (let i = bonuses.length - 1; i >= 0; i--) {
      if (bonuses[i].ttl !== undefined) { bonuses[i].ttl -= dt; if (bonuses[i].ttl <= 0) bonuses.splice(i, 1); }
    }
    // Mid-level enemy reinforcement at 50% (unpainter!)
    if (!midSpawned && paintedCount >= totalPaintable * 0.5) {
      midSpawned = true;
      enemies.push({ type: 'unpainter', x: 1, y: 1, fromX: 1, fromY: 1, toX: 1, toY: 1, moveT: 1, dx: 1, dy: 0, speed: 2.8, hue: 195, phase: 0, stun: 0 });
    }
    hero.blinkTimer -= dt;
    if (hero.blinkTimer <= 0) { hero.isBlinking = !hero.isBlinking; hero.blinkTimer = hero.isBlinking ? 0.12 : 2.0 + Math.random() * 2.0; }
    if (hero.invuln > 0) hero.invuln = Math.max(0, hero.invuln - dt);
    if (hero.speedTimer > 0) hero.speedTimer = Math.max(0, hero.speedTimer - dt);
    hero.squash = Math.max(0, hero.squash - dt * 5);

    if (hero.shotAmmo > 0) {
      hero.shotTimer -= dt;
      if (hero.shotTimer <= 0) { hero.shotTimer = 0.45; hero.shotAmmo--; sfxShoot(); bullets.push({ x: hero.x + 0.5, y: hero.y + 0.5, vx: hero.dirX * 11, vy: hero.dirY * 11, life: 1.5 }); }
    }
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.life <= 0 || !canWalk(Math.floor(b.x), Math.floor(b.y))) { bullets.splice(i, 1); continue; }
      for (const en of enemies) {
        if (en.stun <= 0 && Math.hypot(b.x - (en.x + 0.5), b.y - (en.y + 0.5)) < 0.6) {
          en.stun = 4.0; spawnParticles(en.x + 0.5, en.y + 0.5, 16, '#ffd166', '#06d6a0'); bullets.splice(i, 1); break;
        }
      }
    }

    const spd = hero.baseSpeed * (hero.speedTimer > 0 ? 1.55 : 1);
    if (hero.moveT < 1) {
      hero.moveT = Math.min(1, hero.moveT + dt * spd);
      hero.x = hero.fromX + (hero.toX - hero.fromX) * hero.moveT; hero.y = hero.fromY + (hero.toY - hero.fromY) * hero.moveT;
      trail.push({ x: hero.x + 0.5, y: hero.y + 0.5, life: 0.45, color: WORLDS[levelIdx].paint1 });
      if (hero.moveT >= 1) {
        hero.col = hero.toX; hero.row = hero.toY; paintTile(hero.col, hero.row, true);
        for (const bn of bonuses) {
          if (!bn.taken && bn.x === hero.col && bn.y === hero.row) {
            bn.taken = true; sfxBonus(); spawnParticles(bn.x + 0.5, bn.y + 0.5, 16, '#ffd166', '#ffffff');
            if (bn.type === 'speed') hero.speedTimer = 6.0;
            else if (bn.type === 'shot') hero.shotAmmo += 5;
            else if (bn.type === 'shield') hero.shield = true;
            else if (bn.type === 'life') lives = Math.min(3, lives + 1);
            else if (bn.type === 'cross') {
              for (let cc = 0; cc < COLS; cc++) paintTile(cc, hero.row, true);
              for (let rr = 0; rr < ROWS; rr++) paintTile(hero.col, rr, true);
            } else if (bn.type === 'rain') {
              let left = 10;
              for (let k = 0; k < 60 && left > 0; k++) {
                const rc = Math.floor(Math.random() * COLS), rr = Math.floor(Math.random() * ROWS);
                if (canWalk(rc, rr) && !painted[rr][rc]) { paintTile(rc, rr, true); left--; }
              }
            }
            else if (bn.type === 'freeze') { freezeTimer = 4.5; ripples.push({ x: bn.x + 0.5, y: bn.y + 0.5, r: 0.3, maxR: 6, life: 0.5, color: '#38bdf8' }); }
            else if (bn.type === 'bomb') { shakeTime = 0.22; shakeMag = 5; ripples.push({ x: bn.x + 0.5, y: bn.y + 0.5, r: 0.3, maxR: 3.5, life: 0.45, color: '#facc15' }); for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) paintTile(hero.col + dc, hero.row + dr, true); }
          }
        }
        if (grid[hero.row][hero.col] === 9 && teleports.length === 2) {
          const other = (teleports[0].c === hero.col && teleports[0].r === hero.row) ? teleports[1] : teleports[0];
          hero.col = other.c; hero.row = other.r; hero.x = other.c; hero.y = other.r; hero.fromX = other.c; hero.fromY = other.r; hero.toX = other.c; hero.toY = other.r;
          paintTile(hero.col, hero.row, true); spawnParticles(other.c + 0.5, other.r + 0.5, 18, '#a855f7', '#38bdf8');
        }
      }
    }
    if (hero.moveT >= 1) {
      const tile = grid[hero.row][hero.col]; let dx = hero.nextDirX, dy = hero.nextDirY;
      if (tile === 4) { dx = 0; dy = -1; } else if (tile === 5) { dx = 1; dy = 0; } else if (tile === 6) { dx = 0; dy = 1; } else if (tile === 7) { dx = -1; dy = 0; }
      else if (tile === 3 && canWalk(hero.col + hero.dirX, hero.row + hero.dirY)) { dx = hero.dirX; dy = hero.dirY; }
      if (dx !== 0 || dy !== 0) {
        const nc = hero.col + dx, nr = hero.row + dy;
        if (canWalk(nc, nr)) { hero.dirX = dx; hero.dirY = dy; hero.fromX = hero.col; hero.fromY = hero.row; hero.toX = nc; hero.toY = nr; hero.moveT = 0; hero.squash = 1; }
        else { hero.nextDirX = 0; hero.nextDirY = 0; }
      }
    }

    for (const en of enemies) {
      en.phase += dt * 5;
      if (en.stun > 0) { en.stun = Math.max(0, en.stun - dt); continue; }
      if (freezeTimer > 0) continue;
      en.moveT += dt * en.speed * (1 + 0.35 * (paintedCount / Math.max(1, totalPaintable)));
      if (en.moveT >= 1) {
        en.moveT = 0; en.fromX = en.toX; en.fromY = en.toY;
        if (en.type === 'hunter') {
          const opts = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }].filter(d => canWalk(en.fromX + d.dx, en.fromY + d.dy));
          opts.sort((a, b) => Math.hypot(en.fromX + a.dx - hero.col, en.fromY + a.dy - hero.row) - Math.hypot(en.fromX + b.dx - hero.col, en.fromY + b.dy - hero.row));
          if (opts.length > 0) { en.dx = opts[0].dx; en.dy = opts[0].dy; }
        } else if (en.type === 'bounce') {
          if (!canWalk(en.fromX + en.dx, en.fromY)) en.dx = -en.dx;
          if (!canWalk(en.fromX, en.fromY + en.dy)) en.dy = -en.dy;
          if (!canWalk(en.fromX + en.dx, en.fromY + en.dy)) { en.dx = -en.dx; en.dy = -en.dy; }
        } else if (!canWalk(en.fromX + en.dx, en.fromY + en.dy)) {
          for (const d of [{ dx: -en.dx, dy: -en.dy }, { dx: en.dy, dy: en.dx }, { dx: -en.dy, dy: -en.dx }]) {
            if (canWalk(en.fromX + d.dx, en.fromY + d.dy)) { en.dx = d.dx; en.dy = d.dy; break; }
          }
        }
        if (canWalk(en.fromX + en.dx, en.fromY + en.dy)) { en.toX = en.fromX + en.dx; en.toY = en.fromY + en.dy; }
      }
      en.x = en.fromX + (en.toX - en.fromX) * en.moveT; en.y = en.fromY + (en.toY - en.fromY) * en.moveT;
      if (en.type === 'unpainter') {
        const ec = Math.round(en.x), er = Math.round(en.y);
        if (ec >= 0 && ec < COLS && er >= 0 && er < ROWS && painted[er][ec]) {
          painted[er][ec] = false; paintedCount--;
        }
      }
      if (hero.invuln <= 0 && Math.hypot(en.x - hero.x, en.y - hero.y) < 0.62) {
        if (hero.shield) { hero.shield = false; hero.invuln = 1.2; sfxBonus(); spawnParticles(hero.x + 0.5, hero.y + 0.5, 18, '#38bdf8', '#ffffff'); }
        else { lives--; hero.invuln = 1.6; shakeTime = 0.35; shakeMag = 9; combo = 0; sfxHit(); spawnParticles(hero.x + 0.5, hero.y + 0.5, 22, '#ff0055', '#ffffff'); if (lives <= 0) { state = 'lose'; sfxLose(); } }
      }
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawHeart(cx, cy, size, filled) {
    ctx.save(); ctx.translate(cx, cy); ctx.beginPath();
    ctx.moveTo(0, size * 0.35); ctx.bezierCurveTo(-size * 0.6, -size * 0.25, -size * 0.5, -size * 0.75, 0, -size * 0.35);
    ctx.bezierCurveTo(size * 0.5, -size * 0.75, size * 0.6, -size * 0.25, 0, size * 0.35); ctx.closePath();
    ctx.fillStyle = filled ? '#fde047' : 'rgba(15,23,42,0.45)'; ctx.fill();
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.restore();
  }
  function drawStar(cx, cy, r, filled) {
    ctx.save(); ctx.translate(cx, cy); ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45, a = (Math.PI / 5) * i - Math.PI / 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad); else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath(); ctx.fillStyle = filled ? '#ffd166' : 'rgba(255,255,255,0.2)'; ctx.fill();
    ctx.strokeStyle = '#1e1b4b'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  }

  function drawScenery(world) {
    if (world.name === 'candy') {
      const suf = W > H ? 'paysage' : 'portrait';
      const p1 = (globalTime * 12) % W, p2 = (globalTime * 26) % W, p3 = (globalTime * 44) % W;
      if (drawImg(`decor_fond_${suf}`, -p1, 0, W, H)) drawImg(`decor_fond_${suf}`, W - p1, 0, W, H);
      if (drawImg(`decor_milieu_${suf}`, -p2, 0, W, H)) drawImg(`decor_milieu_${suf}`, W - p2, 0, W, H);
      if (drawImg(`decor_devant_${suf}`, -p3, 0, W, H)) drawImg(`decor_devant_${suf}`, W - p3, 0, W, H);
      return;
    }
    for (const s of scenery) {
      const sx = s.x * W, sy = s.y * H, sz = 16 * s.s;
      ctx.save(); ctx.translate(sx, sy); ctx.globalAlpha = 0.45;
      if (world.name === 'candy') {
        if (Math.floor(s.p) % 3 === 0) {
          // Swirl lollipop
          ctx.fillStyle = '#fff'; ctx.fillRect(-2, 0, 4, sz * 1.4);
          ctx.fillStyle = '#ff2e63'; ctx.beginPath(); ctx.arc(0, 0, sz * 0.75, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, sz * 0.42, 0, Math.PI * 1.5); ctx.stroke();
        } else if (Math.floor(s.p) % 3 === 1) {
          // Falling wrapped candy
          ctx.rotate(globalTime + s.p); ctx.fillStyle = '#fde047';
          ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.65, sz * 0.4, 0, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, sz, 0, Math.PI * 2); ctx.arc(sz * 0.8, 0, sz * 0.7, 0, Math.PI * 2); ctx.fill();
        }
      } else if (world.name === 'jungle') {
        ctx.rotate(Math.sin(globalTime * 2 + s.p) * 0.4); ctx.fillStyle = '#a3e635';
        ctx.beginPath(); ctx.ellipse(0, 0, sz * 1.1, sz * 0.45, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#15803d'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-sz, 0); ctx.lineTo(sz, 0); ctx.stroke();
      } else if (world.name === 'ice') {
        ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 2;
        for (let k = 0; k < 3; k++) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(-sz * 0.5, 0); ctx.lineTo(sz * 0.5, 0); ctx.stroke(); }
      } else if (world.name === 'lava') {
        ctx.fillStyle = '#fb923c'; ctx.beginPath(); ctx.arc(0, 0, sz * 0.35, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(0, 0, sz * 0.16, 0, Math.PI * 2); ctx.fill();
      } else {
        if (Math.floor(s.p) % 4 === 0) {
          ctx.fillStyle = '#a855f7'; ctx.beginPath(); ctx.arc(0, 0, sz * 0.6, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#f0abfc'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, sz * 1.1, sz * 0.3, -0.3, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(0, 0, sz * 0.24, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  function draw() {
    const world = WORLDS[levelIdx];
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, world.bg1); bg.addColorStop(1, world.bg2);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    drawScenery(world);

    const { hudH, cell, boardW, boardH, boardX, boardY } = getLayout();
    ctx.save();
    if (shakeTime > 0) ctx.translate((Math.random() - 0.5) * 2 * shakeMag, (Math.random() - 0.5) * 2 * shakeMag);

    roundRect(boardX - 10, boardY - 10, boardW + 20, boardH + 20, 18);
    ctx.fillStyle = 'rgba(18, 22, 42, 0.96)'; ctx.fill();
    ctx.strokeStyle = world.accent; ctx.lineWidth = 4; ctx.stroke();

    const pad = 1, rad = Math.max(4, cell * 0.14), depth = Math.max(3, cell * 0.08);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const tx = boardX + c * cell + pad, ty = boardY + r * cell + pad, ts = cell - pad * 2;
      const type = grid[r][c], isP = painted[r][c];
      if (type === 2) {
        roundRect(tx, ty + depth, ts, ts, rad); ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fill();
        roundRect(tx, ty, ts, ts, rad);
        const wg = ctx.createLinearGradient(tx, ty, tx, ty + ts); wg.addColorStop(0, world.wall1); wg.addColorStop(1, world.wall2);
        ctx.fillStyle = wg; ctx.fill(); ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2; ctx.stroke();
      } else {
        const a = tileAnim[r][c] || 1, sc = isP && a < 1 ? 0.76 + 0.24 * Math.sin(a * Math.PI * 0.65) : 1;
        ctx.save(); ctx.translate(tx + ts / 2, ty + ts / 2); ctx.scale(sc, sc);
        // 3D side/bottom bevel (square top-down tiles, no isometric gaps)
        roundRect(-ts / 2, -ts / 2 + depth, ts, ts, rad); ctx.fillStyle = isP ? world.paint1 : world.tileSide; ctx.fill();
        roundRect(-ts / 2, -ts / 2, ts, ts, rad);
        if (isP) {
          const pg = ctx.createLinearGradient(-ts / 2, -ts / 2, ts / 2, ts / 2);
          pg.addColorStop(0, world.paint2); pg.addColorStop(1, world.paint1);
          ctx.fillStyle = pg; ctx.fill();
          roundRect(-ts / 2 + 2, -ts / 2 + 2, ts - 4, ts * 0.34, rad * 0.6); ctx.fillStyle = 'rgba(255,255,255,0.32)'; ctx.fill();
          if (tileFlash[r][c] > 0) { ctx.fillStyle = `rgba(255,255,255,${(tileFlash[r][c] / 0.3) * 0.7})`; roundRect(-ts / 2, -ts / 2, ts, ts, rad); ctx.fill(); }
        } else if (type === 3) { ctx.fillStyle = '#38bdf8'; ctx.fill(); }
        else if (type >= 4 && type <= 7) { ctx.fillStyle = '#6366f1'; ctx.fill(); }
        else if (type === 8) { ctx.fillStyle = '#94a3b8'; ctx.fill(); }
        else if (type === 9) { ctx.fillStyle = '#9333ea'; ctx.fill(); }
        else {
          ctx.fillStyle = world.tileTop; ctx.fill();
          const sh = Math.sin(globalTime * 4 + c * 0.6 + r * 0.4) * 0.14 + 0.14;
          ctx.fillStyle = `rgba(255,255,255,${sh})`; ctx.fill();
          ctx.fillStyle = 'rgba(0,0,0,0.14)';
          const d = ts * 0.24, rr = Math.max(1.3, ts * 0.055);
          [[-d, -d], [d, -d], [-d, d], [d, d]].forEach(([rx, ry]) => { ctx.beginPath(); ctx.arc(rx, ry, rr, 0, Math.PI * 2); ctx.fill(); });
        }
        ctx.strokeStyle = 'rgba(15,23,42,0.35)'; ctx.lineWidth = 1.5; roundRect(-ts / 2, -ts / 2, ts, ts, rad); ctx.stroke();

        if (type >= 4 && type <= 7) {
          ctx.save(); ctx.rotate((type - 4) * Math.PI / 2); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.moveTo(0, ts * 0.22); ctx.lineTo(0, -ts * 0.22); ctx.moveTo(-ts * 0.14, -ts * 0.08); ctx.lineTo(0, -ts * 0.22); ctx.lineTo(ts * 0.14, -ts * 0.08); ctx.stroke(); ctx.restore();
        } else if (type === 9) {
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, ts * 0.26 + Math.sin(globalTime * 5) * 2, 0, Math.PI * 2); ctx.stroke();
        } else if (type === 8 && isP) {
          ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, ts * 0.24, -Math.PI / 2, -Math.PI / 2 + (revertTimers[r][c] / 7.5) * Math.PI * 2); ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Drawn Bonus Icons
    for (const bn of bonuses) {
      if (bn.taken) continue;
      const bx = boardX + (bn.x + 0.5) * cell, by = boardY + (bn.y + 0.5) * cell + Math.sin(globalTime * 5 + bn.bob) * 3, br = cell * 0.34;
      ctx.save(); ctx.translate(bx, by);
      const bMap = { bomb: 'bonus_bombe', speed: 'bonus_eclair', freeze: 'bonus_flocon', shot: 'bonus_canon', shield: 'bonus_bouclier' };
      if (world.name === 'candy' && drawImg(bMap[bn.type], -br * 1.15, -br * 1.15, br * 2.3, br * 2.3)) { ctx.restore(); continue; }
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, br * 0.85, br * 0.7, br * 0.25, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = bn.type === 'bomb' ? '#1e293b' : bn.type === 'speed' ? '#f59e0b' : bn.type === 'freeze' ? '#38bdf8' : bn.type === 'shot' ? '#0ea5e9' : '#10b981';
      ctx.beginPath(); ctx.arc(0, 0, br, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.2;
      if (bn.type === 'bomb') {
        ctx.beginPath(); ctx.moveTo(0, -br * 0.6); ctx.quadraticCurveTo(br * 0.4, -br, br * 0.6, -br * 0.7); ctx.stroke();
        ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(br * 0.6, -br * 0.7, 3, 0, Math.PI * 2); ctx.fill();
      } else if (bn.type === 'speed') {
        ctx.beginPath(); ctx.moveTo(2, -br * 0.5); ctx.lineTo(-4, 1); ctx.lineTo(1, 1); ctx.lineTo(-2, br * 0.5); ctx.stroke();
      } else if (bn.type === 'shot') {
        ctx.beginPath(); ctx.arc(0, 0, br * 0.35, 0, Math.PI * 2); ctx.fill();
      } else if (bn.type === 'shield') {
        ctx.beginPath(); ctx.moveTo(-br * 0.35, -br * 0.35); ctx.lineTo(br * 0.35, -br * 0.35); ctx.lineTo(0, br * 0.45); ctx.closePath(); ctx.stroke();
      } else {
        // 6-branch snowflake
        for (let k = 0; k < 3; k++) {
          ctx.save(); ctx.rotate(k * Math.PI / 3);
          ctx.beginPath(); ctx.moveTo(-br * 0.48, 0); ctx.lineTo(br * 0.48, 0); ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }

    ctx.fillStyle = '#38bdf8';
    for (const b of bullets) { ctx.beginPath(); ctx.arc(boardX + b.x * cell, boardY + b.y * cell, cell * 0.16, 0, Math.PI * 2); ctx.fill(); }
    for (const rp of ripples) {
      ctx.save(); ctx.globalAlpha = Math.max(0, rp.life / 0.35) * 0.7;
      ctx.strokeStyle = rp.color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(boardX + rp.x * cell, boardY + rp.y * cell, rp.r * cell, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    for (const p of particles) { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(boardX + p.x * cell, boardY + p.y * cell, p.size * cell, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    for (const ft of floatTexts) {
      ctx.save(); ctx.globalAlpha = Math.min(1, ft.life * 2);
      ctx.fillStyle = '#fde047'; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3;
      ctx.font = `bold ${Math.max(16, Math.floor(cell * 0.5))}px sans-serif`; ctx.textAlign = 'center';
      ctx.strokeText(ft.text, boardX + ft.x * cell, boardY + ft.y * cell);
      ctx.fillText(ft.text, boardX + ft.x * cell, boardY + ft.y * cell);
      ctx.restore();
    }

    // Enemies with thick dark outline & drop shadow & distinct shapes
    for (const en of enemies) {
      const ex = boardX + (en.x + 0.5) * cell, ey = boardY + (en.y + 0.5) * cell, er = cell * 0.45;
      ctx.save(); ctx.translate(ex, ey);
      if (en.stun > 0 || freezeTimer > 0) ctx.globalAlpha = 0.6;
      const frame = Math.floor(globalTime * 4) % 2 === 0 ? '1' : '2';
      const eSprite = en.type === 'patrol' ? `ennemi_piquant_${frame}` : en.type === 'bounce' ? `ennemi_rebond_${frame}` : `ennemi_reglisse_${frame}`;
      if (world.name === 'candy' && drawImg(eSprite, -cell * 0.68, -cell * 0.68, cell * 1.36, cell * 1.36)) { ctx.restore(); continue; }
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, er * 0.8, er * 0.75, er * 0.25, 0, 0, Math.PI * 2); ctx.fill();
      if (en.type === 'bounce') {
        // Winged diamond bouncer
        const flap = Math.sin(en.phase * 2) * 0.25;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath(); ctx.ellipse(-er * 0.9, flap * er, er * 0.4, er * 0.22, -0.3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(er * 0.9, flap * er, er * 0.4, er * 0.22, 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `hsl(${en.hue}, 92%, 56%)`;
        ctx.beginPath(); ctx.moveTo(0, -er * 0.95); ctx.lineTo(er * 0.85, 0); ctx.lineTo(0, er * 0.95); ctx.lineTo(-er * 0.85, 0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.stroke();
      } else if (en.type === 'hunter') {
        // Horned crimson predator
        ctx.fillStyle = '#991b1b';
        ctx.beginPath(); ctx.moveTo(-er * 0.6, -er * 0.5); ctx.lineTo(-er * 0.9, -er * 1.1); ctx.lineTo(-er * 0.2, -er * 0.75); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(er * 0.6, -er * 0.5); ctx.lineTo(er * 0.9, -er * 1.1); ctx.lineTo(er * 0.2, -er * 0.75); ctx.closePath(); ctx.fill();
        ctx.fillStyle = `hsl(${en.hue}, 92%, 52%)`; ctx.beginPath(); ctx.arc(0, 0, er * 0.88, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.stroke();
      } else {
        ctx.save(); ctx.rotate(en.phase * 0.6);
        ctx.fillStyle = `hsl(${en.hue}, 85%, 42%)`;
        for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(er * 0.72, -er * 0.18); ctx.lineTo(er * 1.08, 0); ctx.lineTo(er * 0.72, er * 0.18); ctx.closePath(); ctx.fill(); }
        ctx.restore();
        ctx.fillStyle = `hsl(${en.hue}, 92%, 56%)`; ctx.beginPath(); ctx.arc(0, 0, er * 0.85, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.stroke();
      }
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-er * 0.28, -er * 0.08, er * 0.22, 0, Math.PI * 2); ctx.arc(er * 0.28, -er * 0.08, er * 0.22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(-er * 0.26, -er * 0.06, er * 0.11, 0, Math.PI * 2); ctx.arc(er * 0.26, -er * 0.06, er * 0.11, 0, Math.PI * 2); ctx.fill();
      if (en.stun > 0) {
        for (let s = 0; s < 3; s++) {
          const sa = globalTime * 6 + s * (Math.PI * 2 / 3);
          ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(Math.cos(sa) * er * 0.6, -er * 1.05 + Math.sin(sa) * 3, 3.5, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    }

    for (const t of trail) {
      ctx.globalAlpha = (t.life / 0.45) * 0.5;
      ctx.fillStyle = t.color;
      ctx.beginPath(); ctx.arc(boardX + t.x * cell, boardY + t.y * cell, cell * 0.25 * (t.life / 0.45), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Hero with thick outline, shadow, breathing, smile/fear
    if (hero.invuln <= 0 || Math.floor(hero.invuln * 12) % 2 === 0) {
      const danceY = state === 'win' ? Math.abs(Math.sin(globalTime * 10)) * -cell * 0.3 : 0;
      const hx = boardX + (hero.x + 0.5) * cell, hy = boardY + (hero.y + 0.5) * cell + danceY, hr = cell * 0.45;
      const breath = 1 + Math.sin(globalTime * 5) * 0.04, sq = Math.sin(hero.squash * Math.PI) * 0.22;
      const nearEnemy = enemies.some(e => Math.hypot(e.x - hero.x, e.y - hero.y) < 2.2);
      ctx.save(); ctx.translate(hx, hy);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, hr * 0.82, hr * 0.8, hr * 0.26, 0, 0, Math.PI * 2); ctx.fill();
      ctx.scale((hero.dirX !== 0 ? 1 + sq : 1 - sq) * breath, (hero.dirY !== 0 ? 1 + sq : 1 - sq) * breath);
      if (world.name === 'candy') {
        const hSprite = state === 'win' ? 'heros_victoire' : nearEnemy ? 'heros_peur' : hero.isBlinking ? 'heros_cligne' : hero.squash > 0.3 ? 'heros_ecrase' : hero.smileTimer > 0 ? 'heros_joie' : 'heros_repos';
        if (drawImg(hSprite, -cell * 0.62, -cell * 0.62, cell * 1.24, cell * 1.24)) { ctx.restore(); }
      }
      if (world.name !== 'candy' || !ASSETS['heros_repos']?.complete) {
      if (hero.shield) { ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, hr * 1.2, 0, Math.PI * 2); ctx.stroke(); }
      const hg = ctx.createRadialGradient(-hr * 0.3, -hr * 0.3, hr * 0.1, 0, 0, hr);
      hg.addColorStop(0, '#34d399'); hg.addColorStop(1, '#059669');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0, 0, hr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.stroke();
      if (hero.isBlinking) {
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(-hr * 0.4, -hr * 0.1); ctx.lineTo(-hr * 0.15, -hr * 0.1); ctx.moveTo(hr * 0.15, -hr * 0.1); ctx.lineTo(hr * 0.4, -hr * 0.1); ctx.stroke();
      } else {
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-hr * 0.28, -hr * 0.12, hr * 0.22, 0, Math.PI * 2); ctx.arc(hr * 0.28, -hr * 0.12, hr * 0.22, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0f172a'; ctx.beginPath();
        ctx.arc(-hr * 0.26 + hero.dirX * hr * 0.08, -hr * 0.12 + hero.dirY * hr * 0.08, hr * 0.11, 0, Math.PI * 2);
        ctx.arc(hr * 0.26 + hero.dirX * hr * 0.08, -hr * 0.12 + hero.dirY * hr * 0.08, hr * 0.11, 0, Math.PI * 2); ctx.fill();
      }
      if (nearEnemy) {
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, hr * 0.32, hr * 0.14, 0, Math.PI * 2); ctx.stroke();
      } else if (hero.smileTimer > 0) {
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(0, hr * 0.18, hr * 0.22, 0.2, Math.PI - 0.2); ctx.stroke();
      }
      ctx.restore();
      }
    }

    if (showGhost && state === 'play') {
      const t = (globalTime % 1.5) / 1.5, gx = boardX + (hero.x + 0.5) * cell, gy = boardY + (hero.y + 0.5 - t * 2.2) * cell;
      ctx.save(); ctx.globalAlpha = Math.sin(t * Math.PI) * 0.85; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(gx, gy, cell * 0.26, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.restore();

    // HUD (world-themed, no black bar)
    ctx.fillStyle = world.hudBg; ctx.fillRect(0, 0, W, hudH);
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(0, hudH - 3, W, 3);
    for (let i = 0; i < 3; i++) drawHeart(24 + i * 26, hudH * 0.5, 20, i < lives);
    // 5 Level selector pills
    levelPills = [];
    for (let i = 0; i < 5; i++) {
      const lx = 104 + i * 22, ly = hudH * 0.5, lr = i === levelIdx ? 9 : 6;
      levelPills.push({ x: lx, y: ly, r: 10, i });
      ctx.fillStyle = WORLDS[i].paint1; ctx.beginPath(); ctx.arc(lx, ly, lr, 0, Math.PI * 2); ctx.fill();
      if (i === levelIdx) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
    }
    const barW = Math.min(110, W * 0.2), barX = (W - barW) / 2 + 26, barY = (hudH - 12) / 2;
    roundRect(barX, barY, barW, 12, 6); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
    const pct = totalPaintable > 0 ? paintedCount / totalPaintable : 0;
    if (pct > 0) { roundRect(barX, barY, Math.max(12, barW * pct), 12, 6); ctx.fillStyle = world.accent; ctx.fill(); }
    // Score & Combo badge
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'left';
    const mult = Math.min(5, 1 + Math.floor(combo / 5));
    const rem = Math.max(0, Math.ceil(LEVELS[levelIdx].parTime - levelTime));
    ctx.fillText(`${score}${mult > 1 ? ' x' + mult : ''}  ⏱${rem}s`, barX + barW + 10, hudH * 0.5 + 5);

    const bScale = 1 + btnBounce * 0.8;
    btnMute = { x: W - 62, y: hudH / 2, r: 17 }; btnRestart = { x: W - 24, y: hudH / 2, r: 17 };
    [btnMute, btnRestart].forEach(b => {
      ctx.save(); ctx.translate(b.x, b.y); ctx.scale(bScale, bScale);
      ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
    });
    ctx.save(); ctx.translate(btnMute.x, btnMute.y); ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(-6, -3); ctx.lineTo(-2, -3); ctx.lineTo(3, -7); ctx.lineTo(3, 7); ctx.lineTo(-2, 3); ctx.lineTo(-6, 3); ctx.closePath(); ctx.fill();
    if (muted) { ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-7, -7); ctx.lineTo(7, 7); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.translate(btnRestart.x, btnRestart.y); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(0, 0, 7, 0.3, Math.PI * 1.75); ctx.stroke(); ctx.restore();

    if (state !== 'play') {
      ctx.fillStyle = 'rgba(10, 12, 24, 0.72)'; ctx.fillRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2;
      if (state === 'win') {
        for (let i = 0; i < 3; i++) {
          const drop = Math.sin(globalTime * 4 + i) * 4;
          drawStar(cx + (i - 1) * 48, cy - 46 + drop, 20, i < starsEarned);
        }
        ctx.fillStyle = '#fff'; ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(String(score), cx, cy + 2);
      }
      btnNext = { x: cx - 70, y: cy + 20, w: 140, h: 54 };
      roundRect(btnNext.x, btnNext.y, btnNext.w, btnNext.h, 27); ctx.fillStyle = state === 'win' ? '#06d6a0' : '#ffd166'; ctx.fill();
      ctx.fillStyle = '#141829'; ctx.beginPath();
      if (state === 'win') { ctx.moveTo(cx - 10, btnNext.y + 15); ctx.lineTo(cx + 16, btnNext.y + 27); ctx.lineTo(cx - 10, btnNext.y + 39); ctx.closePath(); ctx.fill(); }
      else { ctx.arc(cx, btnNext.y + 27, 12, 0.3, Math.PI * 1.75); ctx.lineWidth = 3.5; ctx.strokeStyle = '#141829'; ctx.stroke(); }
    }
  }

  loadLevel(0);
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000); lastTime = now;
    update(dt); draw();
    if (!firstFrameSent) { firstFrameSent = true; if (yt && yt.game) yt.game.firstFrameReady(); }
    if (!gameReadySent) { gameReadySent = true; if (yt && yt.game) yt.game.gameReady(); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  window.__REPEINT_STATE__ = () => ({ levelIdx, state, lives, paintedCount, totalPaintable, score, layout: getLayout() });
  window.__REPEINT_LOAD__ = (i) => loadLevel(i);
})();
