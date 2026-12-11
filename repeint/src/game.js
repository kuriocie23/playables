(() => {
  'use strict';

  // --- YouTube Playables SDK Safe Wrapper ---
  const yt = typeof window.ytgame !== 'undefined' ? window.ytgame : null;
  let firstFrameSent = false;
  let gameReadySent = false;
  let isPaused = false;
  let audioEnabled = yt && yt.system ? yt.system.isAudioEnabled() : true;

  if (yt && yt.system) {
    yt.system.onAudioEnabledChange((enabled) => {
      audioEnabled = enabled;
    });
    yt.system.onPause(() => {
      isPaused = true;
    });
    yt.system.onResume(() => {
      isPaused = false;
      lastTime = performance.now();
    });
  }

  // --- Web Audio Procedural Synth ---
  let audioCtx = null;
  function ensureAudio() {
    if (!audioEnabled || muted) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, dur, type = 'sine', vol = 0.12, slide = 1) {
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

  function sfxPaint(combo) {
    const base = 340 + Math.min(combo, 16) * 28;
    playTone(base, 0.09, 'triangle', 0.13, 1.35);
  }

  function sfxHit() {
    playTone(170, 0.25, 'sawtooth', 0.16, 0.45);
    playTone(110, 0.28, 'square', 0.1, 0.5);
  }

  function sfxWin() {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => playTone(f, 0.18, 'triangle', 0.14, 1.05), i * 85);
    });
  }

  function sfxLose() {
    [330, 277, 220, 165].forEach((f, i) => {
      setTimeout(() => playTone(f, 0.2, 'sawtooth', 0.12, 0.9), i * 110);
    });
  }

  // --- Canvas & Layout ---
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  let muted = false;

  const COLS = 10;
  const ROWS = 14;

  // 0 = grey paintable, 1 = painted, 2 = wall/pillar
  const LEVEL_MAP = [
    [0,0,0,0,0,0,0,0,0,0],
    [0,0,2,0,0,0,0,2,0,0],
    [0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,2,2,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0],
    [0,2,0,0,0,0,0,0,2,0],
    [0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0],
    [0,2,0,0,0,0,0,0,2,0],
    [0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,2,2,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0],
    [0,0,2,0,0,0,0,2,0,0],
    [0,0,0,0,0,0,0,0,0,0]
  ];

  let grid = [];
  let tileAnim = []; // 0..1 pop animation per tile
  let totalPaintable = 0;
  let paintedCount = 0;
  let lives = 3;
  let state = 'play'; // 'play' | 'win' | 'lose'
  let shakeTime = 0;
  let shakeMag = 0;
  let combo = 0;
  let showGhost = true;
  let ghostTime = 0;

  // Hero state
  const hero = {
    col: 4, row: 12,
    x: 4, y: 12,
    fromX: 4, fromY: 12,
    toX: 4, toY: 12,
    moveT: 1,
    moveSpeed: 7.5, // cells per sec
    dirX: 0, dirY: -1,
    nextDirX: 0, nextDirY: 0,
    squash: 0,
    blinkTimer: 2.5,
    isBlinking: false,
    invuln: 0
  };

  // 2 Patrolling Enemies
  let enemies = [];
  function createEnemies() {
    return [
      {
        x: 1, y: 2, fromX: 1, fromY: 2, toX: 2, toY: 2,
        moveT: 0, speed: 3.1, dirX: 1, dirY: 0,
        hue: 280, phase: 0
      },
      {
        x: 8, y: 9, fromX: 8, fromY: 9, toX: 7, toY: 9,
        moveT: 0, speed: 3.4, dirX: -1, dirY: 0,
        hue: 35, phase: 1.5
      }
    ];
  }

  let particles = [];

  function initLevel() {
    grid = LEVEL_MAP.map(r => r.slice());
    tileAnim = LEVEL_MAP.map(r => r.map(() => 0));
    totalPaintable = 0;
    paintedCount = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (grid[r][c] === 0) totalPaintable++;
      }
    }
    hero.col = 4; hero.row = 12;
    hero.x = 4; hero.y = 12;
    hero.fromX = 4; hero.fromY = 12;
    hero.toX = 4; hero.toY = 12;
    hero.moveT = 1;
    hero.dirX = 0; hero.dirY = -1;
    hero.nextDirX = 0; hero.nextDirY = 0;
    hero.squash = 0;
    hero.invuln = 0;

    paintTile(hero.col, hero.row, false);
    enemies = createEnemies();
    particles = [];
    lives = 3;
    state = 'play';
    shakeTime = 0;
    combo = 0;
    showGhost = true;
    ghostTime = 0;
  }

  function paintTile(c, r, withParticles = true) {
    if (grid[r][c] === 0) {
      grid[r][c] = 1;
      tileAnim[r][c] = 0.01;
      paintedCount++;
      combo++;
      if (withParticles) {
        sfxPaint(combo);
        spawnParticles(c + 0.5, r + 0.5, 14, '#ff4d6d', '#ffd166');
      }
      if (paintedCount >= totalPaintable && state === 'play') {
        state = 'win';
        sfxWin();
        spawnParticles(hero.x + 0.5, hero.y + 0.5, 36, '#06d6a0', '#ffd166');
        if (yt && yt.engagement) {
          yt.engagement.sendScore({ value: lives * 1000 + paintedCount * 10 }).catch(() => {});
        }
      }
    }
  }

  function spawnParticles(gx, gy, count, colorA, colorB) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = 1.5 + Math.random() * 3.8;
      particles.push({
        x: gx, y: gy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 1,
        decay: 1.8 + Math.random() * 1.4,
        size: 0.1 + Math.random() * 0.14,
        color: i % 2 === 0 ? colorA : colorB
      });
    }
  }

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

  // Compute board geometry for both 9:16 and 16:9
  function getLayout() {
    const hudH = Math.max(54, Math.min(76, H * 0.09));
    const padX = Math.max(12, W * 0.03);
    const padY = Math.max(12, H * 0.02);
    const availW = W - padX * 2;
    const availH = H - hudH - padY * 2;
    const cell = Math.floor(Math.min(availW / COLS, availH / ROWS));
    const boardW = cell * COLS;
    const boardH = cell * ROWS;
    const boardX = Math.floor((W - boardW) / 2);
    const boardY = Math.floor(hudH + (availH - boardH) / 2 + padY * 0.5);
    return { hudH, cell, boardW, boardH, boardX, boardY };
  }

  // UI Buttons hitboxes
  let btnMute = { x: 0, y: 0, r: 20 };
  let btnRestart = { x: 0, y: 0, r: 20 };
  let btnReplay = { x: 0, y: 0, w: 120, h: 56 };

  // Input handling (Swipe + Arrow Keys / WASD + Button clicks)
  let pointerDown = false;
  let startX = 0, startY = 0;

  function queueDir(dx, dy) {
    if (state !== 'play') return;
    showGhost = false;
    hero.nextDirX = dx;
    hero.nextDirY = dy;
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); queueDir(-1, 0); }
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); queueDir(1, 0); }
    else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); queueDir(0, -1); }
    else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); queueDir(0, 1); }
    else if (e.key === 'r' || e.key === 'R') { initLevel(); }
  });

  function getPos(e) {
    if (e.touches && e.touches.length > 0) return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    return { x: e.clientX, y: e.clientY };
  }

  function onDown(e) {
    const p = getPos(e);
    // Check HUD buttons
    if (Math.hypot(p.x - btnMute.x, p.y - btnMute.y) <= btnMute.r + 6) {
      muted = !muted;
      return;
    }
    if (Math.hypot(p.x - btnRestart.x, p.y - btnRestart.y) <= btnRestart.r + 6) {
      initLevel();
      return;
    }
    if (state !== 'play') {
      if (p.x >= btnReplay.x && p.x <= btnReplay.x + btnReplay.w &&
          p.y >= btnReplay.y && p.y <= btnReplay.y + btnReplay.h) {
        initLevel();
      }
      return;
    }
    pointerDown = true;
    startX = p.x;
    startY = p.y;
  }

  function onMove(e) {
    if (!pointerDown || state !== 'play') return;
    const p = getPos(e);
    const dx = p.x - startX;
    const dy = p.y - startY;
    const thresh = 20;
    if (Math.abs(dx) > thresh || Math.abs(dy) > thresh) {
      if (Math.abs(dx) > Math.abs(dy)) queueDir(dx > 0 ? 1 : -1, 0);
      else queueDir(0, dy > 0 ? 1 : -1);
      startX = p.x;
      startY = p.y;
    }
  }

  function onUp() {
    pointerDown = false;
  }

  canvas.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  canvas.addEventListener('touchstart', (e) => { e.preventDefault(); onDown(e); }, { passive: false });
  canvas.addEventListener('touchmove', (e) => { e.preventDefault(); onMove(e); }, { passive: false });
  canvas.addEventListener('touchend', onUp);

  // --- Update Logic ---
  function canWalk(c, r) {
    return c >= 0 && c < COLS && r >= 0 && r < ROWS && grid[r][c] !== 2;
  }

  function update(dt) {
    if (isPaused) return;
    ghostTime += dt;

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    // Tile pop animations
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (tileAnim[r][c] > 0 && tileAnim[r][c] < 1) {
          tileAnim[r][c] = Math.min(1, tileAnim[r][c] + dt * 5.5);
        }
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.life -= p.decay * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (state !== 'play') return;

    // Hero blink
    hero.blinkTimer -= dt;
    if (hero.blinkTimer <= 0) {
      hero.isBlinking = !hero.isBlinking;
      hero.blinkTimer = hero.isBlinking ? 0.12 : 2.2 + Math.random() * 2.0;
    }
    if (hero.invuln > 0) hero.invuln = Math.max(0, hero.invuln - dt);
    hero.squash = Math.max(0, hero.squash - dt * 5);

    // Hero movement
    if (hero.moveT < 1) {
      hero.moveT = Math.min(1, hero.moveT + dt * hero.moveSpeed);
      const t = hero.moveT;
      hero.x = hero.fromX + (hero.toX - hero.fromX) * t;
      hero.y = hero.fromY + (hero.toY - hero.fromY) * t;
      if (hero.moveT >= 1) {
        hero.col = hero.toX;
        hero.row = hero.toY;
        paintTile(hero.col, hero.row, true);
      }
    }

    if (hero.moveT >= 1 && (hero.nextDirX !== 0 || hero.nextDirY !== 0)) {
      const nc = hero.col + hero.nextDirX;
      const nr = hero.row + hero.nextDirY;
      if (canWalk(nc, nr)) {
        hero.dirX = hero.nextDirX;
        hero.dirY = hero.nextDirY;
        hero.fromX = hero.col;
        hero.fromY = hero.row;
        hero.toX = nc;
        hero.toY = nr;
        hero.moveT = 0;
        hero.squash = 1;
      } else {
        hero.nextDirX = 0;
        hero.nextDirY = 0;
      }
    }

    // Enemies patrol
    for (const en of enemies) {
      en.phase += dt * 5;
      en.moveT += dt * en.speed;
      if (en.moveT >= 1) {
        en.moveT = 0;
        en.fromX = en.toX;
        en.fromY = en.toY;
        let nx = en.fromX + en.dirX;
        let ny = en.fromY + en.dirY;
        if (!canWalk(nx, ny)) {
          // Turn around or pick perpendicular
          const dirs = [
            { dx: -en.dirX, dy: -en.dirY },
            { dx: en.dirY, dy: en.dirX },
            { dx: -en.dirY, dy: -en.dirX }
          ];
          for (const d of dirs) {
            if (canWalk(en.fromX + d.dx, en.fromY + d.dy)) {
              en.dirX = d.dx;
              en.dirY = d.dy;
              nx = en.fromX + d.dx;
              ny = en.fromY + d.dy;
              break;
            }
          }
        }
        en.toX = nx;
        en.toY = ny;
      }
      en.x = en.fromX + (en.toX - en.fromX) * en.moveT;
      en.y = en.fromY + (en.toY - en.fromY) * en.moveT;

      // Collision with hero
      if (hero.invuln <= 0 && Math.hypot(en.x - hero.x, en.y - hero.y) < 0.62) {
        lives--;
        hero.invuln = 1.6;
        shakeTime = 0.35;
        shakeMag = 9;
        combo = 0;
        sfxHit();
        spawnParticles(hero.x + 0.5, hero.y + 0.5, 20, '#ff0055', '#ffffff');
        if (lives <= 0) {
          state = 'lose';
          sfxLose();
        }
      }
    }
  }

  // --- Drawing Helpers ---
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawHeart(cx, cy, size, filled) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    const s = size;
    ctx.moveTo(0, s * 0.35);
    ctx.bezierCurveTo(-s * 0.6, -s * 0.25, -s * 0.5, -s * 0.75, 0, -s * 0.35);
    ctx.bezierCurveTo(s * 0.5, -s * 0.75, s * 0.6, -s * 0.25, 0, s * 0.35);
    ctx.closePath();
    ctx.fillStyle = filled ? '#ff4d6d' : 'rgba(255,255,255,0.18)';
    ctx.fill();
    if (filled) {
      ctx.strokeStyle = '#ff8fa3';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw() {
    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#141829');
    bg.addColorStop(1, '#1e2540');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const { hudH, cell, boardW, boardH, boardX, boardY } = getLayout();

    // Screen shake
    ctx.save();
    if (shakeTime > 0) {
      const sx = (Math.random() - 0.5) * 2 * shakeMag * (shakeTime / 0.35);
      const sy = (Math.random() - 0.5) * 2 * shakeMag * (shakeTime / 0.35);
      ctx.translate(sx, sy);
    }

    // Board frame
    roundRect(boardX - 6, boardY - 6, boardW + 12, boardH + 12, 14);
    ctx.fillStyle = '#0d101d';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Tiles
    const pad = Math.max(2, cell * 0.06);
    const rad = Math.max(4, cell * 0.16);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const tx = boardX + c * cell + pad;
        const ty = boardY + r * cell + pad;
        const ts = cell - pad * 2;
        const type = grid[r][c];

        if (type === 2) {
          // 3D Wall block
          roundRect(tx, ty, ts, ts, rad);
          const wg = ctx.createLinearGradient(tx, ty, tx, ty + ts);
          wg.addColorStop(0, '#3b4261');
          wg.addColorStop(1, '#23283d');
          ctx.fillStyle = wg;
          ctx.fill();
          ctx.strokeStyle = '#565f89';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else if (type === 0) {
          // Grey unpainted tile
          roundRect(tx, ty, ts, ts, rad);
          const gg = ctx.createLinearGradient(tx, ty, tx, ty + ts);
          gg.addColorStop(0, '#6c758d');
          gg.addColorStop(1, '#52596e');
          ctx.fillStyle = gg;
          ctx.fill();
          // 4 subtle rivets
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          const d = ts * 0.24;
          const rr = Math.max(1.2, ts * 0.05);
          [
            [tx + d, ty + d], [tx + ts - d, ty + d],
            [tx + d, ty + ts - d], [tx + ts - d, ty + ts - d]
          ].forEach(([rx, ry]) => {
            ctx.beginPath();
            ctx.arc(rx, ry, rr, 0, Math.PI * 2);
            ctx.fill();
          });
        } else {
          // Painted tile with pop scale
          const a = tileAnim[r][c] || 1;
          const scale = a < 1 ? 0.78 + 0.22 * Math.sin(a * Math.PI * 0.65) : 1;
          ctx.save();
          ctx.translate(tx + ts / 2, ty + ts / 2);
          ctx.scale(scale, scale);
          roundRect(-ts / 2, -ts / 2, ts, ts, rad);
          const pg = ctx.createLinearGradient(-ts / 2, -ts / 2, ts / 2, ts / 2);
          pg.addColorStop(0, '#ff758f');
          pg.addColorStop(1, '#ff4d6d');
          ctx.fillStyle = pg;
          ctx.fill();
          // Glossy top highlight
          roundRect(-ts / 2 + 2, -ts / 2 + 2, ts - 4, ts * 0.35, rad * 0.6);
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(boardX + p.x * cell, boardY + p.y * cell, p.size * cell, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Enemies
    for (const en of enemies) {
      const ex = boardX + (en.x + 0.5) * cell;
      const ey = boardY + (en.y + 0.5) * cell;
      const er = cell * 0.36;

      ctx.save();
      ctx.translate(ex, ey);
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(0, er * 0.75, er * 0.8, er * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rotating spikes
      ctx.save();
      ctx.rotate(en.phase * 0.5);
      ctx.fillStyle = `hsl(${en.hue}, 85%, 45%)`;
      for (let i = 0; i < 8; i++) {
        ctx.rotate(Math.PI / 4);
        ctx.beginPath();
        ctx.moveTo(er * 0.75, -er * 0.2);
        ctx.lineTo(er * 1.15, 0);
        ctx.lineTo(er * 0.75, er * 0.2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Body
      const eg = ctx.createRadialGradient(-er * 0.3, -er * 0.3, er * 0.1, 0, 0, er);
      eg.addColorStop(0, `hsl(${en.hue}, 95%, 68%)`);
      eg.addColorStop(1, `hsl(${en.hue}, 85%, 42%)`);
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(0, 0, er * 0.85, 0, Math.PI * 2);
      ctx.fill();

      // Angry eyes
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(-er * 0.28, -er * 0.08, er * 0.2, 0, Math.PI * 2);
      ctx.arc(er * 0.28, -er * 0.08, er * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(-er * 0.25 + en.dirX * er * 0.06, -er * 0.06 + en.dirY * er * 0.06, er * 0.1, 0, Math.PI * 2);
      ctx.arc(er * 0.25 + en.dirX * er * 0.06, -er * 0.06 + en.dirY * er * 0.06, er * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Hero
    if (hero.invuln <= 0 || Math.floor(hero.invuln * 12) % 2 === 0) {
      const hx = boardX + (hero.x + 0.5) * cell;
      const hy = boardY + (hero.y + 0.5) * cell;
      const hr = cell * 0.38;
      const sq = Math.sin(hero.squash * Math.PI) * 0.22;
      const sx = hero.dirX !== 0 ? 1 + sq : 1 - sq;
      const sy = hero.dirY !== 0 ? 1 + sq : 1 - sq;

      ctx.save();
      ctx.translate(hx, hy);
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(0, hr * 0.8, hr * 0.85, hr * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.scale(sx, sy);
      // Body gradient
      const hg = ctx.createRadialGradient(-hr * 0.3, -hr * 0.35, hr * 0.1, 0, 0, hr);
      hg.addColorStop(0, '#64dfdf');
      hg.addColorStop(0.6, '#06d6a0');
      hg.addColorStop(1, '#049a73');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(0, 0, hr, 0, Math.PI * 2);
      ctx.fill();

      // Glossy highlight
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(-hr * 0.3, -hr * 0.38, hr * 0.32, hr * 0.16, -0.5, 0, Math.PI * 2);
      ctx.fill();

      // Eyes (blink + look direction)
      const eyeY = -hr * 0.1 + hero.dirY * hr * 0.12;
      const eyeXOff = hr * 0.3;
      const lookX = hero.dirX * hr * 0.08;
      if (hero.isBlinking) {
        ctx.strokeStyle = '#0b132b';
        ctx.lineWidth = Math.max(2, hr * 0.12);
        ctx.beginPath();
        ctx.moveTo(-eyeXOff - hr * 0.14, eyeY);
        ctx.lineTo(-eyeXOff + hr * 0.14, eyeY);
        ctx.moveTo(eyeXOff - hr * 0.14, eyeY);
        ctx.lineTo(eyeXOff + hr * 0.14, eyeY);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(-eyeXOff + lookX, eyeY, hr * 0.22, 0, Math.PI * 2);
        ctx.arc(eyeXOff + lookX, eyeY, hr * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0b132b';
        ctx.beginPath();
        ctx.arc(-eyeXOff + lookX * 1.4, eyeY + hero.dirY * hr * 0.05, hr * 0.11, 0, Math.PI * 2);
        ctx.arc(eyeXOff + lookX * 1.4, eyeY + hero.dirY * hr * 0.05, hr * 0.11, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Ghost hand tutorial (zero text)
    if (showGhost && state === 'play') {
      const t = (ghostTime % 1.6) / 1.6;
      const gx = boardX + (hero.x + 0.5) * cell;
      const gy = boardY + (hero.y + 0.5 - t * 2.2) * cell;
      ctx.save();
      ctx.globalAlpha = Math.sin(t * Math.PI) * 0.85;
      // Trail
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(gx, boardY + (hero.y + 0.5) * cell);
      ctx.lineTo(gx, gy);
      ctx.stroke();
      // Hand circle
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(gx, gy, cell * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore(); // end shake

    // --- HUD ---
    ctx.fillStyle = 'rgba(13, 16, 29, 0.82)';
    ctx.fillRect(0, 0, W, hudH);

    // Lives (hearts)
    const heartY = hudH * 0.52;
    for (let i = 0; i < 3; i++) {
      drawHeart(28 + i * 30, heartY, 22, i < lives);
    }

    // Progress bar + counter
    const barW = Math.min(180, W * 0.34);
    const barH = 14;
    const barX = (W - barW) / 2;
    const barY = (hudH - barH) / 2;
    roundRect(barX, barY, barW, barH, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    const pct = totalPaintable > 0 ? paintedCount / totalPaintable : 0;
    if (pct > 0) {
      roundRect(barX, barY, Math.max(14, barW * pct), barH, 7);
      ctx.fillStyle = '#ff4d6d';
      ctx.fill();
    }

    // Mute & Restart buttons
    btnMute = { x: W - 66, y: hudH / 2, r: 17 };
    btnRestart = { x: W - 26, y: hudH / 2, r: 17 };

    [btnMute, btnRestart].forEach((b) => {
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    });

    // Speaker icon
    ctx.save();
    ctx.translate(btnMute.x, btnMute.y);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(-6, -3); ctx.lineTo(-2, -3); ctx.lineTo(3, -7);
    ctx.lineTo(3, 7); ctx.lineTo(-2, 3); ctx.lineTo(-6, 3);
    ctx.closePath();
    ctx.fill();
    if (muted) {
      ctx.strokeStyle = '#ff4d6d';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-7, -7); ctx.lineTo(7, 7);
      ctx.stroke();
    }
    ctx.restore();

    // Restart icon
    ctx.save();
    ctx.translate(btnRestart.x, btnRestart.y);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0.3, Math.PI * 1.75);
    ctx.stroke();
    ctx.restore();

    // Win / Lose Overlay (icon-based, zero text)
    if (state !== 'play') {
      ctx.fillStyle = 'rgba(10, 12, 22, 0.72)';
      ctx.fillRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2;
      ctx.fillStyle = state === 'win' ? '#06d6a0' : '#ff4d6d';
      ctx.beginPath();
      ctx.arc(cx, cy - 36, 44, 0, Math.PI * 2);
      ctx.fill();

      // Checkmark or X
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      if (state === 'win') {
        ctx.moveTo(cx - 18, cy - 36);
        ctx.lineTo(cx - 4, cy - 22);
        ctx.lineTo(cx + 20, cy - 50);
      } else {
        ctx.moveTo(cx - 16, cy - 52);
        ctx.lineTo(cx + 16, cy - 20);
        ctx.moveTo(cx + 16, cy - 52);
        ctx.lineTo(cx - 16, cy - 20);
      }
      ctx.stroke();

      // Replay button
      btnReplay = { x: cx - 64, y: cy + 32, w: 128, h: 52 };
      roundRect(btnReplay.x, btnReplay.y, btnReplay.w, btnReplay.h, 26);
      ctx.fillStyle = '#ffd166';
      ctx.fill();
      ctx.strokeStyle = '#141829';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, btnReplay.y + 26, 12, 0.3, Math.PI * 1.75);
      ctx.stroke();
    }
  }

  // --- Main Loop ---
  initLevel();
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    draw();

    if (!firstFrameSent) {
      firstFrameSent = true;
      if (yt && yt.game) yt.game.firstFrameReady();
    }
    if (!gameReadySent) {
      gameReadySent = true;
      if (yt && yt.game) yt.game.gameReady();
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
