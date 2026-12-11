// \0rolldown/runtime.js
var __esmMin = (fn, res, err) => () => {
	if (err) throw err[0];
	try {
		return fn && (res = fn(fn = 0)), res;
	} catch (e) {
		throw err = [e], e;
	}
};
var __commonJSMin = (cb, mod) => () => (mod || (cb((mod = { exports: {} }).exports, mod, mod.exports), cb = null), mod.exports);
// \0vite/modulepreload-polyfill.js
(function polyfill() {
	const relList = document.createElement("link").relList;
	if (relList && relList.supports && relList.supports("modulepreload")) return;
	for (const link of document.querySelectorAll("link[rel=\"modulepreload\"]")) processPreload(link);
	new MutationObserver((mutations) => {
		for (const mutation of mutations) {
			if (mutation.type !== "childList") continue;
			for (const node of mutation.addedNodes) if (node.tagName === "LINK" && node.rel === "modulepreload") processPreload(node);
		}
	}).observe(document, {
		childList: true,
		subtree: true
	});
	function getFetchOpts(link) {
		const fetchOpts = {};
		if (link.integrity) fetchOpts.integrity = link.integrity;
		if (link.referrerPolicy) fetchOpts.referrerPolicy = link.referrerPolicy;
		if (link.crossOrigin === "use-credentials") fetchOpts.credentials = "include";
		else if (link.crossOrigin === "anonymous") fetchOpts.credentials = "omit";
		else fetchOpts.credentials = "same-origin";
		return fetchOpts;
	}
	function processPreload(link) {
		if (link.ep) return;
		link.ep = true;
		const fetchOpts = getFetchOpts(link);
		fetch(link.href, fetchOpts);
	}
})();
// src/ytSdk.js
var LOCAL_SAVE_KEY, YtSdkWrapper, ytSdk;
var init_ytSdk = __esmMin((() => {
	LOCAL_SAVE_KEY = "loeuf_v02_save";
	YtSdkWrapper = class {
		constructor() {
			this.yt = typeof window !== "undefined" ? window.ytgame : null;
			this.inPlayables = Boolean(this.yt && this.yt.IN_PLAYABLES_ENV);
			this.audioEnabled = true;
			this.paused = false;
			this.pauseCallbacks = [];
			this.resumeCallbacks = [];
			this.audioCallbacks = [];
			if (this.inPlayables && this.yt.system) {
				if (typeof this.yt.system.isAudioEnabled === "function") this.audioEnabled = this.yt.system.isAudioEnabled();
				if (typeof this.yt.system.onAudioEnabledChange === "function") this.yt.system.onAudioEnabledChange((enabled) => {
					this.audioEnabled = Boolean(enabled);
					this.audioCallbacks.forEach((cb) => cb(this.audioEnabled));
				});
				if (typeof this.yt.system.onPause === "function") this.yt.system.onPause(() => {
					this.paused = true;
					this.pauseCallbacks.forEach((cb) => cb());
				});
				if (typeof this.yt.system.onResume === "function") this.yt.system.onResume(() => {
					this.paused = false;
					this.resumeCallbacks.forEach((cb) => cb());
				});
			}
		}
		firstFrameReady() {
			if (this.inPlayables && this.yt.game && typeof this.yt.game.firstFrameReady === "function") this.yt.game.firstFrameReady();
		}
		gameReady() {
			if (this.inPlayables && this.yt.game && typeof this.yt.game.gameReady === "function") this.yt.game.gameReady();
		}
		async saveData(obj) {
			const payload = JSON.stringify(obj);
			if (this.inPlayables && this.yt.game && typeof this.yt.game.saveData === "function") try {
				await this.yt.game.saveData(payload);
				return true;
			} catch (e) {
				console.warn("ytgame.saveData error:", e);
			}
			try {
				localStorage.setItem(LOCAL_SAVE_KEY, payload);
				return true;
			} catch {
				return false;
			}
		}
		async loadData() {
			if (this.inPlayables && this.yt.game && typeof this.yt.game.loadData === "function") try {
				const raw = await this.yt.game.loadData();
				if (raw && raw.length > 0) return JSON.parse(raw);
			} catch (e) {
				console.warn("ytgame.loadData error:", e);
			}
			try {
				const raw = localStorage.getItem(LOCAL_SAVE_KEY);
				return raw ? JSON.parse(raw) : null;
			} catch {
				return null;
			}
		}
		onPause(cb) {
			this.pauseCallbacks.push(cb);
		}
		onResume(cb) {
			this.resumeCallbacks.push(cb);
		}
		onAudioChange(cb) {
			this.audioCallbacks.push(cb);
		}
		isAudioEnabled() {
			return this.audioEnabled;
		}
		isPaused() {
			return this.paused;
		}
	};
	ytSdk = new YtSdkWrapper();
}));
// src/audio.js
var CozyAudio, audio;
var init_audio = __esmMin((() => {
	init_ytSdk();
	CozyAudio = class {
		constructor() {
			this.sounds = {};
			this.ambientDay = null;
			this.ambientNight = null;
			this.volume = .7;
			this.isNight = false;
			ytSdk.onAudioChange((enabled) => this._syncMute(enabled && !ytSdk.isPaused()));
			ytSdk.onPause(() => this._syncMute(false));
			ytSdk.onResume(() => this._syncMute(ytSdk.isAudioEnabled()));
		}
		async loadManifest() {
			try {
				const cfg = await fetch("./sons_v0.3/sons_v0.3.json").then((r) => r.json());
				for (const s of cfg.sons || []) {
					const a = new Audio(`./sons_v0.3/${s.fichier}`);
					a.loop = Boolean(s.boucle);
					a.volume = (s.volume_relatif || .5) * this.volume;
					this.sounds[s.id] = {
						audio: a,
						baseVol: s.volume_relatif || .5
					};
				}
				this.ambientDay = this.sounds.ambiance_jour?.audio || null;
				this.ambientNight = this.sounds.ambiance_nuit?.audio || null;
			} catch {}
		}
		_syncMute(active) {
			Object.values(this.sounds).forEach(({ audio }) => {
				audio.muted = !active;
				if (!active && audio.loop) audio.pause();
			});
		}
		setNight(night) {
			this.isNight = night;
			if (!ytSdk.isAudioEnabled() || ytSdk.isPaused()) return;
			if (night) {
				if (this.ambientDay) this.ambientDay.pause();
				if (this.ambientNight) this.ambientNight.play().catch(() => {});
			} else {
				if (this.ambientNight) this.ambientNight.pause();
				if (this.ambientDay) this.ambientDay.play().catch(() => {});
			}
		}
		play(id) {
			if (!ytSdk.isAudioEnabled() || ytSdk.isPaused()) return;
			const entry = this.sounds[id];
			if (!entry) return;
			entry.audio.currentTime = 0;
			entry.audio.volume = entry.baseVol * this.volume;
			entry.audio.play().catch(() => {});
		}
		playPet() {
			this.play("geste_caresser");
		}
		playFeed() {
			this.play("geste_nourrir");
		}
		playScold() {
			this.play("geste_gronder");
		}
		playCarillon() {
			this.play("objet_carillon");
		}
		playHatch() {
			this.play("oeuf_eclosion");
		}
	};
	audio = new CozyAudio();
})), TILE_W, TILE_H, WORLD_W, WORLD_H, PROVISIONAL_SOLS, WorldManager;
var init_world = __esmMin((() => {
	TILE_W = 1920;
	TILE_H = 1080;
	WORLD_W = TILE_W * 8;
	WORLD_H = TILE_H * 3;
	PROVISIONAL_SOLS = {
		version: "0.3-provisional",
		sols: [
			{
				id: "ground_main",
				x1: 200,
				y1: 2850,
				x2: 15160,
				y2: 2850,
				type: "sol"
			},
			{
				id: "mid_left",
				x1: 1200,
				y1: 1850,
				x2: 6800,
				y2: 1850,
				type: "passerelle"
			},
			{
				id: "mid_right",
				x1: 8200,
				y1: 1850,
				x2: 13800,
				y2: 1850,
				type: "passerelle"
			},
			{
				id: "high_nest",
				x1: 4200,
				y1: 880,
				x2: 9600,
				y2: 880,
				type: "cabane"
			},
			{
				id: "ramp_ground_to_mid",
				x1: 1400,
				y1: 2850,
				x2: 2800,
				y2: 1850,
				type: "rampe"
			},
			{
				id: "ramp_mid_to_high",
				x1: 4400,
				y1: 1850,
				x2: 5600,
				y2: 880,
				type: "rampe"
			},
			{
				id: "ramp_mid_right_down",
				x1: 11800,
				y1: 1850,
				x2: 13400,
				y2: 2850,
				type: "rampe"
			}
		],
		ascenseurs: [{
			id: "lift_1",
			x: 7500,
			yMin: 880,
			yMax: 2850,
			width: 220
		}],
		nid: {
			x: 6800,
			y: 880
		}
	};
	WorldManager = class {
		constructor() {
			this.sols = PROVISIONAL_SOLS;
			this.tiles = /* @__PURE__ */ new Map();
		}
		async loadSols(url = "./monde_v0.3/sols.json") {
			try {
				const res = await fetch(url);
				if (res.ok) {
					this.sols = await res.json();
					return true;
				}
			} catch {}
			return false;
		}
		getLayerTile(layer, col, row, isNight = false) {
			const key = `${layer}_${isNight ? "n" : "d"}_${col}_${row}`;
			if (this.tiles.has(key)) {
				const val = this.tiles.get(key);
				return val instanceof Image && val.complete && val.naturalWidth > 0 ? val : null;
			}
			this.tiles.set(key, "loading");
			const img = new Image();
			img.onload = () => this.tiles.set(key, img);
			img.onerror = () => this.tiles.set(key, "missing");
			if (layer === "fond") img.src = isNight ? `./monde_v0.3/ILLUSTRATED_NIGHT_v0.3/monde_nuit_x${col}_y${row}.png` : `./monde_v0.3/ILLUSTRATED_DAY_v0.3/monde_x${col}_y${row}.png`;
			else return null;
			return null;
		}
		getFloorYAt(x, currentY) {
			let bestY = 2850;
			let bestDist = 1e400;
			for (const s of this.sols.sols) {
				const minX = Math.min(s.x1, s.x2);
				const maxX = Math.max(s.x1, s.x2);
				if (x >= minX && x <= maxX) {
					const t = (x - s.x1) / (s.x2 - s.x1 || 1);
					const y = s.y1 + t * (s.y2 - s.y1);
					const dist = Math.abs(y - currentY);
					if (dist < bestDist) {
						bestDist = dist;
						bestY = y;
					}
				}
			}
			return bestY;
		}
		render(ctx, camX, camY, zoom, viewW, viewH, dayPhase = 0) {
			const nightAlpha = Math.max(0, Math.sin(dayPhase) * .45);
			const grad = ctx.createLinearGradient(0, 0, 0, viewH);
			grad.addColorStop(0, nightAlpha > .2 ? "#1b263b" : "#8ecae6");
			grad.addColorStop(1, nightAlpha > .2 ? "#2b3a55" : "#e9f5db");
			ctx.fillStyle = grad;
			ctx.fillRect(0, 0, viewW, viewH);
			ctx.save();
			ctx.scale(zoom, zoom);
			ctx.translate(-camX, -camY);
			const startCol = Math.max(0, Math.floor(camX / TILE_W));
			const endCol = Math.min(7, Math.floor((camX + viewW / zoom) / TILE_W));
			const startRow = Math.max(0, Math.floor(camY / TILE_H));
			const endRow = Math.min(2, Math.floor((camY + viewH / zoom) / TILE_H));
			const isNight = Math.sin(dayPhase) > .3;
			for (let r = startRow; r <= endRow; r++) for (let c = startCol; c <= endCol; c++) {
				const tx = c * TILE_W;
				const ty = r * TILE_H;
				const fond = this.getLayerTile("fond", c, r, isNight);
				const sols = this.getLayerTile("sols", c, r, isNight);
				if (fond) ctx.drawImage(fond, tx, ty, 1921, 1081);
				if (sols) ctx.drawImage(sols, tx, ty, 1921, 1081);
			}
			ctx.restore();
		}
		renderForeground(ctx, camX, camY, zoom, viewW, viewH) {
			ctx.save();
			ctx.scale(zoom, zoom);
			ctx.translate(-camX, -camY);
			const startCol = Math.max(0, Math.floor(camX / TILE_W));
			const endCol = Math.min(7, Math.floor((camX + viewW / zoom) / TILE_W));
			const startRow = Math.max(0, Math.floor(camY / TILE_H));
			const endRow = Math.min(2, Math.floor((camY + viewH / zoom) / TILE_H));
			for (let r = startRow; r <= endRow; r++) for (let c = startCol; c <= endCol; c++) {
				const fg = this.getLayerTile("premier_plan", c, r, false);
				if (fg) ctx.drawImage(fg, c * TILE_W, r * TILE_H, 1921, 1081);
			}
			ctx.restore();
		}
	};
}));
// src/rig.js
async function loadRig(name) {
	const base = `./creatures_rig_v0.4/${name}`;
	const rigJson = await fetch(`${base}/rig.json`).then((r) => r.json());
	const entries = Object.entries(rigJson.parts || {});
	const imgs = {};
	await Promise.all(entries.map(([partName, part]) => new Promise((resolve) => {
		const img = new Image();
		img.onload = () => {
			imgs[partName] = img;
			resolve();
		};
		img.onerror = () => resolve();
		img.src = `${base}/${part.file || `${partName}.png`}`;
	})));
	return new CreatureRig(name, rigJson, imgs);
}
var CreatureRig;
var init_rig = __esmMin((() => {
	CreatureRig = class {
		constructor(name, rigJson, partsImages) {
			this.name = name;
			this.data = rigJson;
			this.images = partsImages;
		}
		draw(ctx, x, y, facing = 1, anim = "idle", emotion = "joie", t = 0) {
			const d = this.data;
			const scale = (d.target_height_px || 135) / (d.height_px || 135);
			const groundY = d.ground_y || 143;
			const cx = (d.canvas ? d.canvas[0] : 168) / 2;
			const isWalk = anim === "marche";
			const isSleep = anim === "dort";
			const isPlay = anim === "joue";
			const isEat = anim === "mange";
			const stride = isWalk ? Math.sin(t * 9) * .42 : 0;
			const breath = Math.sin(t * (isSleep ? 2 : 4)) * .04;
			const blink = t % 4.2 > 4.05;
			let eyesKey = "eyes_open";
			if (isSleep || blink) eyesKey = "eyes_closed";
			else if (emotion === "peur") eyesKey = "eyes_fear";
			else if (emotion === "joie" || emotion === "rire") eyesKey = "eyes_joy";
			else if (emotion === "fatigue") eyesKey = "eyes_half_closed";
			let mouthKey = "mouth_neutral";
			if (isEat) mouthKey = "mouth_chew";
			else if (emotion === "joie" || emotion === "rire") mouthKey = "mouth_smile";
			else if (emotion === "peur" || emotion === "pleurer") mouthKey = "mouth_sad";
			else if (isPlay) mouthKey = "mouth_open";
			ctx.save();
			ctx.translate(x, y);
			ctx.scale(facing * scale, scale);
			ctx.translate(-cx, -groundY);
			for (const partName of d.draw_order || []) {
				if (partName.startsWith("eyes_") && partName !== eyesKey) continue;
				if (partName.startsWith("mouth_") && partName !== mouthKey) continue;
				const part = d.parts[partName];
				const img = this.images[partName];
				if (!part || !img) continue;
				const pos = part.position || [0, 0];
				const piv = part.pivot || [0, 0];
				let rot = 0;
				if (partName.includes("leg_front_near") || partName.includes("leg_near")) rot = stride;
				else if (partName.includes("leg_front_far") || partName.includes("leg_far")) rot = -stride;
				else if (partName.includes("arm_near")) rot = isWalk ? -stride * .8 : isPlay ? Math.sin(t * 8) * .5 : 0;
				else if (partName.includes("arm_far")) rot = isWalk ? stride * .8 : 0;
				else if (partName.includes("leg_hind_near")) rot = -stride * .85;
				else if (partName.includes("leg_hind_far")) rot = stride * .85;
				else if (partName.startsWith("tail_")) rot = Math.sin(t * 5 + partName.length) * .15;
				else if (partName === "head") rot = isEat ? Math.sin(t * 10) * .12 : breath * .8;
				else if (partName.startsWith("ear_")) rot = Math.sin(t * 3.5) * .08;
				ctx.save();
				ctx.translate(pos[0] + piv[0], pos[1] + piv[1]);
				ctx.rotate(rot);
				ctx.drawImage(img, -piv[0], -piv[1]);
				ctx.restore();
			}
			ctx.restore();
		}
	};
}));
(/* @__PURE__ */ __commonJSMin((() => {
	init_ytSdk();
	init_audio();
	init_world();
	init_rig();
	var OBJECT_POSITIONS = {
		coussins: [1200, 780],
		hamac: [1950, 780],
		lunette: [14350, 780],
		pomme: [2400, 1860],
		poire: [2650, 1860],
		raisin: [2900, 1860],
		carotte: [3150, 1860],
		citrouille: [3400, 1860],
		navet: [3650, 1860],
		tomate: [3850, 1860],
		prune: [4050, 1860],
		sachet_graines: [4200, 1860],
		pot_pousse: [4350, 1860],
		seau_graines: [4480, 1860],
		pot_miel: [4850, 1860],
		rayon_miel: [5100, 1860],
		orties: [5350, 1860],
		ballon_basket: [6350, 1860],
		panier: [6650, 1860],
		coquillages: [9850, 1860],
		console_adn: [10900, 1860],
		cristal_bleu: [1800, 2940],
		cristal_ambre: [2200, 2940],
		cristal_eclats: [2600, 2940],
		champignons: [5600, 2940],
		levier: [10600, 2940],
		engrenages: [11200, 2940],
		papillon_orange: [2500, 1650],
		papillon_bleu: [3300, 1620],
		papillon_rose: [4100, 1680],
		abeille_doree: [4800, 1620],
		abeille_rousse: [5050, 1580],
		abeille_bourdon: [5250, 1640],
		luciole_ambre: [5400, 2720],
		luciole_verte: [6100, 2700],
		luciole_mauve: [12200, 2720],
		poisson_orange: [8100, 2350],
		poisson_olive: [8500, 2450],
		poisson_bleu: [8900, 2250]
	};
	var canvas = document.getElementById("game-canvas");
	var ctx = canvas.getContext("2d");
	var world = new WorldManager();
	var images = {};
	var rigs = {};
	var sim = null;
	var textesCfg = null;
	var lang = "fr";
	var selectedTool = "pet";
	var selectedCreatureId = "gromo";
	var sheetOpen = false;
	var isNightMode = false;
	var worldObjects = [];
	var floatingIcons = [];
	var toastTimer = null;
	var pointerWorld = {
		x: 0,
		y: 0,
		down: false,
		active: false
	};
	var camX = 850;
	var camY = 1320;
	var zoom = 1;
	var cameraFramed = false;
	function loadImage(name, src) {
		return new Promise((resolve) => {
			const img = new Image();
			img.onload = () => {
				images[name] = img;
				resolve(img);
			};
			img.onerror = () => resolve(null);
			img.src = src;
		});
	}
	function showToast(msg) {
		const el = document.getElementById("toast");
		el.textContent = msg;
		el.classList.add("show");
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
	}
	function buildUI() {
		const pills = document.getElementById("room-pills");
		if (pills) pills.style.display = "none";
		const t = textesCfg[lang] || textesCfg.fr;
		const sheetBtn = document.getElementById("btn-sheet");
		sheetBtn.textContent = `🐾 ${t.boutons.fiche}`;
		sheetBtn.setAttribute("aria-label", t.boutons.fiche);
		sheetBtn.onclick = () => openSheet(selectedCreatureId);
		const tools = [
			{
				id: "pet",
				label: `💛 ${t.boutons.caresser}`
			},
			{
				id: "feed",
				label: `🍎 ${t.boutons.nourrir}`
			},
			{
				id: "scold",
				label: `⚡ ${t.boutons.gronder}`
			},
			{
				id: "focus_gromo",
				label: "👁️ Gromo"
			},
			{
				id: "focus_mina",
				label: "👁️ Mina"
			},
			{
				id: "toggle_night",
				label: isNightMode ? "☀️ Jour" : "🌙 Nuit"
			}
		];
		const bar = document.getElementById("bottom-bar");
		bar.innerHTML = "";
		tools.forEach((tool) => {
			const btn = document.createElement("button");
			btn.className = "action-btn" + (selectedTool === tool.id ? " selected" : "");
			btn.textContent = tool.label;
			btn.onclick = () => {
				if (tool.id === "toggle_night") {
					isNightMode = !isNightMode;
					audio.setNight(isNightMode);
					buildUI();
					return;
				}
				if (tool.id === "focus_gromo" || tool.id === "focus_mina") {
					const cid = tool.id === "focus_gromo" ? "gromo" : "mina";
					const c = sim?.creatures.find((x) => x.id === cid);
					if (c) {
						camX = Math.max(0, Math.min(WORLD_W - canvas.width / zoom, c.x - canvas.width / zoom * .5));
						camY = Math.max(0, Math.min(WORLD_H - canvas.height / zoom, c.y - canvas.height / zoom * .55));
					}
					return;
				}
				selectedTool = tool.id;
				buildUI();
			};
			bar.appendChild(btn);
		});
	}
	function openSheet(cid) {
		const c = sim.creatures.find((x) => x.id === cid) || sim.creatures[0];
		if (!c) return;
		selectedCreatureId = c.id;
		sheetOpen = true;
		const d = c.getDiagnostics();
		const s = d.biology.state;
		const modal = document.getElementById("sheet-modal");
		const content = document.getElementById("sheet-content");
		const bar = (label, val, col) => `
    <div class="bar-row">
      <div class="bar-label">${label} (${Math.round(val * 100)}%)</div>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.round(val * 100)}%;background:${col}"></div></div>
    </div>`;
		const switcher = sim.creatures.map((cr) => `<button class="room-pill ${cr.id === c.id ? "active" : ""}" data-cid="${cr.id}">${cr.name}</button>`).join("");
		content.innerHTML = `
    <div class="modal-header">
      <div class="modal-title">${c.name} · Gen ${d.genome.generation}</div>
      <button class="close-btn" id="close-sheet">Fermer</button>
    </div>
    <div style="display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap;">${switcher}</div>
    <div class="sheet-section">
      <h3>Besoins</h3>
      ${bar("Faim", s.hunger, "#e89b3c")}
      ${bar("Soif", s.thirst, "#5bc0eb")}
      ${bar("Fatigue", s.fatigue, "#9b72cf")}
      ${bar("Stress", s.stress, "#e85d3c")}
    </div>
    <div class="sheet-section">
      <h3>Décision & Parole</h3>
      <div>Action: <b>${d.selectedDecision?.code || "-"}</b> · "${d.lastUtterance || "..."}"</div>
    </div>
  `;
		modal.classList.add("open");
		content.querySelectorAll("[data-cid]").forEach((b) => {
			b.onclick = () => openSheet(b.getAttribute("data-cid"));
		});
		document.getElementById("close-sheet").onclick = () => {
			sheetOpen = false;
			modal.classList.remove("open");
		};
	}
	function saveWorld() {
		if (!sim || !window.LOeufIA?.SaveState) return;
		const raw = window.LOeufIA.SaveState.serializeWorld(sim);
		ytSdk.saveData(raw);
	}
	var dragStart = null;
	var dragMoved = false;
	var grabbedCreature = null;
	var grabbedObj = null;
	var honeyLevel = 40;
	var basketScore = 0;
	var telescopeMode = false;
	canvas.addEventListener("pointerdown", (e) => {
		canvas.setPointerCapture?.(e.pointerId);
		const dpr = window.devicePixelRatio || 1;
		const wx = camX + e.clientX * dpr / zoom;
		const wy = camY + e.clientY * dpr / zoom;
		pointerWorld.down = true;
		pointerWorld.active = true;
		pointerWorld.x = wx;
		pointerWorld.y = wy;
		dragMoved = false;
		grabbedCreature = null;
		grabbedObj = null;
		dragStart = null;
		if (sim) {
			const cHit = sim.creatures.find((c) => Math.abs(c.x - wx) < 110 && Math.abs(c.y - 68 - wy) < 110);
			if (cHit) {
				grabbedCreature = cHit;
				return;
			}
			const oHit = worldObjects.find((o) => !o.id.startsWith("abeille_") && !o.id.startsWith("papillon_") && !o.id.startsWith("poisson_") && !o.id.startsWith("luciole_") && !o.id.startsWith("oiseau_") && Math.abs(o.x - wx) < 70 && Math.abs(o.y - o.h / 2 - wy) < 70);
			if (oHit) {
				grabbedObj = oHit;
				return;
			}
		}
		dragStart = {
			x: e.clientX,
			y: e.clientY,
			cx: camX,
			cy: camY
		};
	});
	canvas.addEventListener("pointermove", (e) => {
		const dpr = window.devicePixelRatio || 1;
		pointerWorld.active = true;
		pointerWorld.x = camX + e.clientX * dpr / zoom;
		pointerWorld.y = camY + e.clientY * dpr / zoom;
		if (grabbedCreature) {
			dragMoved = true;
			grabbedCreature.x = Math.max(200, Math.min(WORLD_W - 200, pointerWorld.x));
			grabbedCreature.y = Math.max(400, Math.min(WORLD_H - 100, pointerWorld.y + 68));
			grabbedCreature.currentAnimation = "joue";
			return;
		}
		if (grabbedObj) {
			dragMoved = true;
			grabbedObj.x = Math.max(100, Math.min(WORLD_W - 100, pointerWorld.x));
			grabbedObj.y = Math.max(200, Math.min(WORLD_H - 50, pointerWorld.y + grabbedObj.h / 2));
			return;
		}
		if (!dragStart) return;
		const dx = e.clientX - dragStart.x;
		const dy = e.clientY - dragStart.y;
		if (Math.hypot(dx, dy) > 10) dragMoved = true;
		if (dragMoved) {
			camX = Math.max(0, Math.min(WORLD_W - canvas.width / zoom, dragStart.cx - dx * dpr / zoom));
			camY = Math.max(0, Math.min(WORLD_H - canvas.height / zoom, dragStart.cy - dy * dpr / zoom));
		}
	});
	canvas.addEventListener("pointerup", (e) => {
		pointerWorld.down = false;
		const dpr = window.devicePixelRatio || 1;
		const wx = camX + e.clientX * dpr / zoom;
		const wy = camY + e.clientY * dpr / zoom;
		if (grabbedCreature) {
			if (dragMoved) {
				grabbedCreature.y = world.getFloorYAt(grabbedCreature.x, grabbedCreature.y);
				grabbedCreature.currentAnimation = "marche";
				showToast(`✋ ${grabbedCreature.name} déposé !`);
			} else {
				const p = sim.buildPerception(grabbedCreature);
				grabbedCreature.receivePlayerAction(selectedTool, { perception: p }, sim.tickCount);
				if (selectedTool === "pet") {
					audio.playPet();
					grabbedCreature.currentAnimation = "joue";
					grabbedCreature.biology.lastEmotion = "joie";
					showToast(`💛 ${grabbedCreature.name} ronronne !`);
				} else if (selectedTool === "feed") {
					audio.playFeed();
					grabbedCreature.currentAnimation = "mange";
					grabbedCreature.biology.lastEmotion = "joie";
					showToast(`🍎 ${grabbedCreature.name} mange !`);
				} else {
					audio.playScold();
					grabbedCreature.currentAnimation = "peur";
					grabbedCreature.biology.lastEmotion = "peur";
					grabbedCreature.x = Math.max(300, Math.min(WORLD_W - 300, grabbedCreature.x - 90));
					showToast(`⚡ ${grabbedCreature.name} sursaute !`);
				}
				floatingIcons.push({
					x: grabbedCreature.x,
					y: grabbedCreature.y - 160,
					img: selectedTool === "scold" ? "icone_moins" : "icone_plus",
					alpha: 1
				});
				saveWorld();
			}
			grabbedCreature = null;
			return;
		}
		if (grabbedObj) {
			if (dragMoved && sim) {
				const targetC = sim.creatures.find((c) => Math.abs(c.x - grabbedObj.x) < 130 && Math.abs(c.y - 60 - grabbedObj.y) < 130);
				if (targetC) {
					if (grabbedObj.id === "miel" || grabbedObj.id === "pomme" || grabbedObj.id === "poire" || grabbedObj.id === "prune") {
						if (targetC.biology.state.hunger > .1 || grabbedObj.id === "miel") {
							targetC.biology.applyEffect({
								hunger: -.35,
								pleasure: .25
							});
							targetC.currentAnimation = "mange";
							targetC.biology.lastEmotion = "joie";
							audio.playFeed();
							floatingIcons.push({
								x: targetC.x,
								y: targetC.y - 160,
								img: "icone_plus",
								alpha: 1
							});
							showToast(`🍯 ${targetC.name} savoure ${grabbedObj.id} !`);
						} else showToast(`😒 ${targetC.name} n'a pas faim !`);
					}
				} else if ((grabbedObj.id === "ballon" || grabbedObj.id === "balle_rebondissante") && Math.abs(grabbedObj.x - 6650) < 220) {
					basketScore += 1;
					audio.playCarillon();
					showToast(`🏀 Panier ! Score : ${basketScore}`);
				} else grabbedObj.y = world.getFloorYAt(grabbedObj.x, grabbedObj.y);
			} else if (grabbedObj.id === "console_adn") openSheet(selectedCreatureId);
			else if (grabbedObj.id === "lunette") {
				telescopeMode = !telescopeMode;
				if (telescopeMode && sim?.creatures[1]) {
					const target = sim.creatures[1];
					camX = Math.max(0, target.x - canvas.width / .7 * .5);
					camY = Math.max(0, target.y - canvas.height / .7 * .55);
					zoom = .7;
					showToast(`🔭 Télescope : ${target.name} observé(e) !`);
				} else {
					zoom = .34;
					showToast("🔭 Fin observation");
				}
			} else if (grabbedObj.id === "levier") {
				audio.playCarillon();
				showToast("⚙️ Levier activé : passage & ascenseur débloqués !");
			} else if (grabbedObj.id === "coquillage") {
				audio.playCarillon();
				showToast("🐚 Chut... le rivage murmure un indice !");
			} else if (grabbedObj.id === "miel") showToast(`🍯 Miel de ruche (${Math.round(honeyLevel)}%) — glisse vers une créature !`);
			grabbedObj = null;
			return;
		}
		if (!dragMoved && sim && selectedTool === "feed") {
			const floorY = world.getFloorYAt(wx, wy);
			worldObjects.push({
				id: "pomme",
				x: wx,
				y: floorY,
				w: 48,
				h: 48
			});
			audio.playFeed();
			showToast("🍎 Pomme posée au sol !");
			const nearest = sim.creatures[0];
			if (nearest) {
				nearest.targetWalkX = wx;
				nearest.currentAnimation = "marche";
			}
		}
		dragStart = null;
	});
	canvas.addEventListener("wheel", (e) => {
		e.preventDefault();
		zoom = Math.max(.25, Math.min(1, zoom - e.deltaY * 5e-4));
	}, { passive: false });
	function render() {
		const w = canvas.width = window.innerWidth * (window.devicePixelRatio || 1);
		const h = canvas.height = window.innerHeight * (window.devicePixelRatio || 1);
		if (sim) {
			const minZoomFor3Levels = h / WORLD_H;
			if (!cameraFramed && sim.creatures.length) {
				const g = sim.creatures.find((c) => c.id === "gromo") || sim.creatures[0];
				const m = sim.creatures.find((c) => c.id === "mina") || g;
				camX = (g.x + m.x) * .5 - w / (2 * zoom);
				camY = g.y - h / (2 * zoom);
				cameraFramed = true;
			}
			if (zoom < minZoomFor3Levels) zoom = minZoomFor3Levels;
			camX = Math.max(0, Math.min(Math.max(0, WORLD_W - w / zoom), camX));
			camY = Math.max(0, Math.min(Math.max(0, WORLD_H - h / zoom), camY));
			sim.cameraRect = {
				x: camX,
				y: camY,
				w: w / zoom,
				h: h / zoom
			};
		}
		world.render(ctx, camX, camY, zoom, w, h, isNightMode ? Math.PI * .5 : 0);
		const t = performance.now() * .001;
		ctx.save();
		for (let c = 0; c < 5; c++) {
			const cx = (c * 420 + t * (28 + c * 6)) % (w + 300) - 150;
			const cy = 55 + c % 3 * 48;
			ctx.fillStyle = isNightMode ? "rgba(180, 200, 235, 0.14)" : "rgba(255, 255, 255, 0.28)";
			ctx.beginPath();
			ctx.ellipse(cx, cy, 110, 32, 0, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.restore();
		if (!sim) return;
		ctx.save();
		ctx.scale(zoom, zoom);
		ctx.translate(-camX, -camY);
		worldObjects.forEach((o, idx) => {
			if (o.id.startsWith("poisson_") || o.id === "cabine_ascenseur" || o.id === "wagonnet" || o.id === "nacelle_telepherique") return;
			const img = images[`obj_${o.id}`];
			if (!img) return;
			let ox = o.x;
			let oy = o.y;
			let flip = 1;
			if (o.id.startsWith("papillon_") || o.id.startsWith("abeille_") || o.id.startsWith("luciole_")) {
				ox = o.x + Math.sin(t * 1.8 + idx) * 180;
				oy = o.y + Math.cos(t * 2.4 + idx) * 60;
				flip = Math.cos(t * 1.8 + idx) >= 0 ? 1 : -1;
			}
			ctx.save();
			ctx.translate(ox, oy - o.h / 2);
			ctx.scale(flip, 1);
			if (img.width >= img.height * 2.5) {
				const fw = img.width / 3;
				const frame = Math.floor(t * 8 + idx) % 3;
				ctx.drawImage(img, frame * fw, 0, fw, img.height, -o.w * .75, -o.h * .75, o.w * 1.5, o.h * 1.5);
			} else ctx.drawImage(img, -o.w * .75, -o.h * .75, o.w * 1.5, o.h * 1.5);
			ctx.restore();
		});
		sim.creatures.forEach((c) => {
			const rig = rigs[c.id === "mina" ? "mina" : c.id === "lumi" ? "lumi" : "gromo"];
			const anim = c.currentAnimation || "marche";
			const emo = c.biology?.lastEmotion || "joie";
			ctx.fillStyle = "rgba(0,0,0,0.28)";
			ctx.beginPath();
			ctx.ellipse(c.x, c.y, 44, 12, 0, 0, Math.PI * 2);
			ctx.fill();
			if (anim === "marche" && images[`walk_${c.id}`]) {
				const sheet = images[`walk_${c.id}`];
				const cols = c.id === "mina" ? 2 : 4;
				const frame = Math.floor(t * 8 + (c.id === "mina" ? 1 : 0)) % 4;
				const fw = sheet.width / cols;
				const fh = sheet.height / (4 / cols);
				const sx = frame % cols * fw;
				const sy = Math.floor(frame / cols) * fh;
				const hSprite = 150;
				const wSprite = hSprite * fw / fh;
				ctx.save();
				ctx.translate(c.x, c.y);
				ctx.scale(c.facing || 1, 1);
				ctx.drawImage(sheet, sx, sy, fw, fh, -wSprite / 2, -hSprite, wSprite, hSprite);
				ctx.restore();
			} else if (rig) rig.draw(ctx, c.x, c.y, c.facing || 1, anim, emo, t);
			else {
				ctx.fillStyle = c.id === "mina" ? "#e87a3c" : "#6ab04c";
				ctx.beginPath();
				ctx.arc(c.x, c.y - 68, 48, 0, Math.PI * 2);
				ctx.fill();
			}
			const ico = images[{
				joie: "ui_icone_joie",
				faim: "ui_icone_faim",
				peur: "ui_icone_peur",
				fatigue: "ui_icone_fatigue",
				soif: "ui_icone_soif",
				chaleur: "ui_icone_chaleur"
			}[emo] || "ui_icone_joie"];
			if (ico) ctx.drawImage(ico, c.x - 20, c.y - 185, 40, 40);
			ctx.fillStyle = "rgba(26,18,11,0.78)";
			ctx.fillRect(c.x - 45, c.y + 8, 90, 22);
			ctx.fillStyle = "#fff8eb";
			ctx.font = "bold 14px sans-serif";
			ctx.textAlign = "center";
			ctx.fillText(`${c.name}`, c.x, c.y + 24);
		});
		floatingIcons.forEach((f) => {
			const img = images[f.img];
			if (!img) return;
			ctx.save();
			ctx.globalAlpha = Math.max(0, f.alpha);
			ctx.drawImage(img, f.x - 24, f.y - 24, 48, 48);
			ctx.restore();
		});
		if (pointerWorld.active) {
			const handImg = images[selectedTool === "pet" ? "ui_main_caresse" : pointerWorld.down ? "ui_main_fermee" : "ui_main_ouverte"];
			if (handImg) ctx.drawImage(handImg, pointerWorld.x - 32, pointerWorld.y - 32, 64, 64);
		}
		ctx.restore();
		world.renderForeground(ctx, camX, camY, zoom, w, h);
	}
	var lastTime = performance.now();
	var saveAcc = 0;
	function loop(now) {
		const dt = Math.min(.1, (now - lastTime) / 1e3);
		lastTime = now;
		if (sim && !ytSdk.isPaused() && !sheetOpen) {
			sim.step(dt * 1.5);
			sim.creatures.forEach((c, i) => {
				if (c._lastAnimation !== c.currentAnimation) {
					c._lastAnimation = c.currentAnimation;
					if (["mange", "joue", "peur", "dort"].includes(c.currentAnimation)) c._animHold = 1.1;
				}
				if (c._animHold > 0) { c._animHold -= dt; return; }
				if (c.targetWalkX !== void 0 || grabbedCreature === c) return;
				if (!c._walkCycle) c._walkCycle = { phase: "marche", time: 0, direction: c.facing || (i ? -1 : 1), anchor: c.x, turned: false, delay: i ? .9 : 0 };
				const a = c._walkCycle;
				if (a.delay > 0) { a.delay -= dt; c.currentAnimation = "idle"; return; }
				a.time += dt;
				if (a.phase === "marche") {
					c.facing = a.direction;
					c.x += a.direction * 68 * dt;
					c.currentAnimation = "marche";
					if (Math.abs(c.x - a.anchor) >= 150 || a.time >= 2.25) { a.phase = "regarde"; a.time = 0; a.turned = false; }
				} else {
					c.currentAnimation = "idle";
					if (!a.turned && a.time >= .42) { c.facing *= -1; a.turned = true; if (c.biology) c.biology.lastEmotion = "curiosite"; }
					if (a.time >= 1.05) { a.phase = "marche"; a.time = 0; a.anchor = c.x; a.direction = c.facing || -a.direction; }
				}
			});
			sim.creatures.forEach((c) => {
				if (c.targetWalkX !== void 0 && Math.abs(c.targetWalkX - c.x) > 18) {
					c.facing = c.targetWalkX > c.x ? 1 : -1;
					c.x += c.facing * 140 * dt;
					c.currentAnimation = "marche";
				} else if (c.targetWalkX !== void 0) {
					c.targetWalkX = void 0;
					c.currentAnimation = "mange";
					c.biology.applyEffect({
						hunger: -.35,
						pleasure: .2
					});
					floatingIcons.push({
						x: c.x,
						y: c.y - 160,
						img: "icone_plus",
						alpha: 1
					});
				}
			});
			if (sim.creatures.length >= 2) {
				const [g, m] = sim.creatures;
				if (Math.abs(g.x - m.x) < 220 && Math.random() < .01) {
					g.facing = m.x > g.x ? 1 : -1;
					m.facing = g.x > m.x ? 1 : -1;
					g.currentAnimation = "joue";
					m.currentAnimation = "joue";
				}
			}
			floatingIcons.forEach((f) => {
				f.y -= 50 * dt;
				f.alpha -= .8 * dt;
			});
			floatingIcons = floatingIcons.filter((f) => f.alpha > 0);
			saveAcc += dt;
			if (saveAcc >= 10) {
				saveAcc = 0;
				saveWorld();
			}
		}
		render();
		requestAnimationFrame(loop);
	}
	async function init() {
		ytSdk.firstFrameReady();
		const [t, objIndex, betesIndex, uiJson, gRig, mRig, lRig] = await Promise.all([
			fetch("./data/textes.json").then((r) => r.json()),
			fetch("./objets_v0.4/objets/index.json").then((r) => r.json()).catch(() => ({ assets: [] })),
			fetch("./objets_v0.4/betes/index.json").then((r) => r.json()).catch(() => ({ assets: [] })),
			fetch("./objets_v0.3/ui/ui.json").then((r) => r.json()).catch(() => ({ sprites: [] })),
			loadRig("gromo").catch(() => null),
			loadRig("mina").catch(() => null),
			loadRig("lumi").catch(() => null),
			world.loadSols("./monde_v0.3/sols.json"),
			audio.loadManifest(),
			loadImage("icone_plus", "./assets/icone_plus.png"),
			loadImage("icone_moins", "./assets/icone_moins.png"),
			loadImage("walk_gromo", "./creatures_anim_v0.4/gromo_marche_4f.png"),
			loadImage("walk_mina", "./creatures_anim_v0.4/mina_marche_4f.png"),
			loadImage("walk_lumi", "./creatures_anim_v0.4/lumi_marche_4f.png")
		]);
		if (gRig) rigs.gromo = gRig;
		if (mRig) rigs.mina = mRig;
		if (lRig) rigs.lumi = lRig;
		(uiJson.sprites || []).forEach((u) => {
			loadImage(`ui_${u.id}`, `./objets_v0.3/ui/${u.fichier}`);
		});
		(objIndex.objets || objIndex.assets || []).forEach((a) => {
			const key = a.id || a.nom;
			loadImage(`obj_${key}`, `./objets_v0.4/objets/${a.fichier}`);
			const pos = OBJECT_POSITIONS[key];
			if (pos) {
				const sz = a.echelle_conseillee?.dimension_max_px || a.echelle_conseillee?.largeur_px || 64;
				worldObjects.push({
					id: key,
					x: pos[0],
					y: pos[1],
					w: sz,
					h: sz
				});
			}
		});
		(betesIndex.entites || betesIndex.assets || []).forEach((a) => {
			const key = a.id || a.nom;
			loadImage(`obj_${key}`, `./objets_v0.4/betes/${a.fichier}`);
			const pos = OBJECT_POSITIONS[key];
			if (pos) {
				const sz = a.echelle_conseillee?.dimension_max_px || a.echelle_conseillee?.largeur_px || 48;
				worldObjects.push({
					id: key,
					x: pos[0],
					y: pos[1],
					w: sz,
					h: sz
				});
			}
		});
		textesCfg = t;
		const navLang = (navigator.language || "fr").slice(0, 2).toLowerCase();
		lang = textesCfg[navLang] ? navLang : "fr";
		const savedRaw = await ytSdk.loadData();
		if (savedRaw && typeof savedRaw === "string" && window.LOeufIA?.SaveState) try {
			sim = window.LOeufIA.SaveState.deserializeWorld(savedRaw);
		} catch {}
		if (!sim) {
			sim = new window.LOeufIA.Simulation.WorldSimulation({
				seed: 2026,
				geometry: world.sols
			});
			sim.addCreature({
				id: "gromo",
				name: "Gromo",
				x: 1500,
				y: 1860,
				stage: "adulte"
			});
			sim.addCreature({
				id: "mina",
				name: "Mina",
				x: 1950,
				y: 1860,
				stage: "adulte"
			});
		}
		ytSdk.onPause(() => saveWorld());
		buildUI();
		ytSdk.gameReady();
		requestAnimationFrame(loop);
	}
	init();
})))();
