/**
 * L'Œuf IA v0.3 — brain.js
 * Moteur neuronal récurrent Actor-Critic léger :
 *   32 entrées sensorielles/internes
 *   -> 32 neurones cachés (tanh) + 16 unités récurrentes à porte (GRU-lite)
 *   -> 24 sorties décisionnelles (policy softmax) + 1 tête Critic V(s).
 * Entièrement basé sur Float32Array, zéro dépendance, sérialisable en JSON compact.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LOeufIA = root.LOeufIA || {};
    root.LOeufIA.Brain = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_DIMS = { inputs: 32, hidden: 32, recurrent: 16, outputs: 24 };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function sigmoid(x) {
    if (x < -15) return 0;
    if (x > 15) return 1;
    return 1.0 / (1.0 + Math.exp(-x));
  }

  function softmaxMasked(logits, mask, temperature) {
    const n = logits.length;
    const probs = new Float32Array(n);
    const invT = 1.0 / Math.max(0.1, temperature || 1.0);
    let maxL = -1e9;
    let validCount = 0;

    for (let i = 0; i < n; i++) {
      if (!mask || mask[i]) {
        const v = logits[i] * invT;
        if (v > maxL) maxL = v;
        validCount++;
      }
    }
    if (validCount === 0) {
      probs[0] = 1.0;
      return probs;
    }

    let sum = 0;
    for (let i = 0; i < n; i++) {
      if (!mask || mask[i]) {
        const e = Math.exp(clamp(logits[i] * invT - maxL, -30, 30));
        probs[i] = e;
        sum += e;
      } else {
        probs[i] = 0;
      }
    }
    const invSum = sum > 0 ? 1.0 / sum : 1.0 / validCount;
    for (let i = 0; i < n; i++) {
      probs[i] *= invSum;
    }
    return probs;
  }

  class NeuralBrain {
    constructor(opts) {
      const cfg = opts || {};
      const dims = cfg.dimensions || DEFAULT_DIMS;
      this.I = dims.inputs || 32;
      this.H = dims.hidden || 32;
      this.R = dims.recurrent || 16;
      this.O = dims.outputs || 24;
      this.F = this.H + this.R; // 48 features pour les têtes Actor et Critic

      // Poids principaux
      this.W_ih = new Float32Array(this.I * this.H);     // 32x32 = 1024
      this.W_rh = new Float32Array(this.R * this.H);     // 16x32 = 512
      this.b_h  = new Float32Array(this.H);              // 32

      this.W_hr = new Float32Array(this.H * this.R);     // 32x16 = 512
      this.W_hz = new Float32Array(this.H * this.R);     // 32x16 = 512 (porte de mise à jour)
      this.b_r  = new Float32Array(this.R);              // 16
      this.b_z  = new Float32Array(this.R);              // 16

      this.W_ho = new Float32Array(this.F * this.O);     // 48x24 = 1152 (Actor)
      this.b_o  = new Float32Array(this.O);              // 24

      this.W_hv = new Float32Array(this.F);              // 48 (Critic V(s))
      this.b_v  = 0.0;

      // État récurrent et dernières activations (pour apprentissage & diagnostic)
      this.recurrent = new Float32Array(this.R);
      this.lastInput = new Float32Array(this.I);
      this.lastHidden = new Float32Array(this.H);
      this.lastFeatures = new Float32Array(this.F);
      this.lastLogits = new Float32Array(this.O);
      this.lastProbs = new Float32Array(this.O);
      this.lastValue = 0.0;

      if (cfg.state) {
        this.loadJSON(cfg.state);
      } else {
        this._initWeights(cfg.rng, cfg.genome);
      }
    }

    _initWeights(rng, genome) {
      const rand = rng || (() => Math.random());
      const gauss = typeof rand.gaussian === 'function'
        ? () => rand.gaussian()
        : () => {
            let u = 0, v = 0;
            while (u === 0) u = rand();
            while (v === 0) v = rand();
            return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
          };

      const fillXavier = (arr, fanIn, fanOut) => {
        const scale = Math.sqrt(1.5 / (fanIn + fanOut));
        for (let i = 0; i < arr.length; i++) {
          arr[i] = clamp(gauss() * scale, -1.0, 1.0);
        }
      };

      fillXavier(this.W_ih, this.I, this.H);
      fillXavier(this.W_rh, this.R, this.H);
      fillXavier(this.W_hr, this.H, this.R);
      fillXavier(this.W_hz, this.H, this.R);
      fillXavier(this.W_ho, this.F, this.O);
      fillXavier(this.W_hv, this.F, 1);

      // Porte récurrente initialisée vers ~0.35 pour mémoriser sur plusieurs ticks
      for (let r = 0; r < this.R; r++) {
        this.b_z[r] = -0.6;
      }

      // Initialisation des biais de sortie avec les priors neuroévolutifs du génome
      if (genome && Array.isArray(genome.neuralPriors)) {
        for (let o = 0; o < this.O; o++) {
          this.b_o[o] = genome.neuralPriors[o] || 0;
        }
      }

      // Câblage inné léger (réflexes biologiques de base, surmontables par apprentissage)
      // Les neurones cachés 0..15 reçoivent un léger couplage direct avec les entrées clés
      // pour que la créature ne soit pas 100% paralysée au tick 0, tout en laissant le réseau
      // libre d'apprendre des associations nouvelles et contradictoires.
      const wire = (inp, hid, out, w) => {
        if (inp < this.I && hid < this.H && out < this.O) {
          this.W_ih[inp * this.H + hid] += w;
          this.W_ho[hid * this.O + out] += w;
        }
      };
      // Survie élémentaire (faibles poids initiaux, jamais déterministes)
      wire(0, 0, 3, 0.35);  // hunger -> SEEK_FOOD
      wire(0, 0, 4, 0.45);  // hunger -> EAT
      wire(20, 0, 4, 0.40); // foodVisible -> EAT
      wire(1, 1, 5, 0.35);  // thirst -> SEEK_WATER
      wire(1, 1, 6, 0.45);  // thirst -> DRINK
      wire(21, 1, 6, 0.40); // waterVisible -> DRINK
      wire(2, 2, 7, 0.30);  // fatigue -> SEEK_REFUGE
      wire(2, 2, 8, 0.40);  // fatigue -> SLEEP
      wire(19, 2, 8, 0.35); // melatonin -> SLEEP
      wire(7, 3, 21, 0.45); // pain -> FLEE_DANGER
      wire(25, 3, 21, 0.40);// dangerVisible -> FLEE_DANGER
      wire(13, 4, 9, 0.35); // playDrive -> PLAY_BALL_TOY
      wire(22, 4, 9, 0.35); // toyVisible -> PLAY_BALL_TOY
      wire(8, 5, 2, 0.35);  // curiosity -> EXPLORE_UNKNOWN
      wire(8, 5, 16, 0.30); // curiosity -> INSPECT_NATURE
      wire(10, 6, 17, 0.35);// loneliness -> APPROACH_PEER
      wire(26, 6, 18, 0.30);// peerVisible -> PLAY_WITH_PEER
      wire(28, 7, 22, 0.30);// playerPresent -> APPROACH_PLAYER
    }

    /**
     * Passe avant complète : met à jour la mémoire récurrente et calcule
     * logits (24), probabilités (24) et valeur Critic V(s).
     */
    forward(inputVec, opts) {
      const cfg = opts || {};
      const mask = cfg.actionMask || null;
      const temperature = cfg.temperature !== undefined ? cfg.temperature : 0.85;
      const updateRecurrent = cfg.updateRecurrent !== false;

      const I = this.I, H = this.H, R = this.R, O = this.O, F = this.F;
      for (let i = 0; i < I; i++) {
        this.lastInput[i] = Number.isFinite(inputVec[i]) ? clamp(inputVec[i], -2, 2) : 0;
      }

      // 1. Couche cachée 32 neurones : tanh(W_ih * x + W_rh * r_{t-1} + b_h)
      const hidden = new Float32Array(H);
      for (let h = 0; h < H; h++) {
        let sum = this.b_h[h];
        for (let i = 0; i < I; i++) {
          sum += this.lastInput[i] * this.W_ih[i * H + h];
        }
        for (let r = 0; r < R; r++) {
          sum += this.recurrent[r] * this.W_rh[r * H + h];
        }
        hidden[h] = Math.tanh(sum);
      }

      // 2. Mise à jour des 16 unités récurrentes à porte (GRU-lite)
      const nextRec = new Float32Array(R);
      for (let r = 0; r < R; r++) {
        let candSum = this.b_r[r];
        let gateSum = this.b_z[r];
        for (let h = 0; h < H; h++) {
          const hv = hidden[h];
          candSum += hv * this.W_hr[h * R + r];
          gateSum += hv * this.W_hz[h * R + r];
        }
        const z = sigmoid(gateSum);
        const cand = Math.tanh(candSum);
        nextRec[r] = (1 - z) * this.recurrent[r] + z * cand;
      }

      if (updateRecurrent) {
        this.recurrent.set(nextRec);
      }

      // 3. Concaténation [hidden(32), recurrent(16)] -> features(48)
      const features = new Float32Array(F);
      features.set(hidden, 0);
      features.set(nextRec, H);

      // 4. Tête Actor (24 logits) + biais externes optionnels (mémoire associative)
      const externalBias = cfg.memoryBias || null;
      const logits = new Float32Array(O);
      for (let o = 0; o < O; o++) {
        let sum = this.b_o[o];
        for (let f = 0; f < F; f++) {
          sum += features[f] * this.W_ho[f * O + o];
        }
        if (externalBias && Number.isFinite(externalBias[o])) {
          sum += externalBias[o];
        }
        logits[o] = clamp(sum, -12, 12);
      }

      // 5. Tête Critic V(s)
      let value = this.b_v;
      for (let f = 0; f < F; f++) {
        value += features[f] * this.W_hv[f];
      }
      value = clamp(value, -10, 10);

      const probs = softmaxMasked(logits, mask, temperature);

      this.lastHidden.set(hidden);
      this.lastFeatures.set(features);
      this.lastLogits.set(logits);
      this.lastProbs.set(probs);
      this.lastValue = value;

      return {
        hidden,
        recurrent: nextRec,
        features,
        logits,
        probs,
        value
      };
    }

    /**
     * Échantillonne une action à partir de la politique softmax (avec plancher epsilon).
     */
    selectAction(probs, mask, rng, epsilonFloor) {
      const rand = rng || Math.random;
      const eps = epsilonFloor !== undefined ? epsilonFloor : 0.04;
      const n = probs.length;

      if (rand() < eps) {
        const valid = [];
        for (let i = 0; i < n; i++) {
          if (!mask || mask[i]) valid.push(i);
        }
        if (valid.length > 0) {
          return valid[Math.floor(rand() * valid.length)];
        }
      }

      const r = rand();
      let acc = 0;
      let lastValid = 0;
      for (let i = 0; i < n; i++) {
        if (!mask || mask[i]) {
          lastValid = i;
          acc += probs[i];
          if (r <= acc) return i;
        }
      }
      return lastValid;
    }

    /**
     * Estime uniquement la valeur V(s) sans modifier l'état récurrent (pour calcul TD).
     */
    evaluateValue(inputVec) {
      const res = this.forward(inputVec, { updateRecurrent: false });
      return res.value;
    }

    resetRecurrent() {
      this.recurrent.fill(0);
    }

    getDiagnostics() {
      const arrRound = (a) => {
        const out = new Array(a.length);
        for (let i = 0; i < a.length; i++) out[i] = Math.round(a[i] * 1000) / 1000;
        return out;
      };
      return {
        dimensions: { inputs: this.I, hidden: this.H, recurrent: this.R, outputs: this.O },
        hiddenActivity: arrRound(this.lastHidden),
        recurrentState: arrRound(this.recurrent),
        actionProbs: arrRound(this.lastProbs),
        estimatedValue: Math.round(this.lastValue * 1000) / 1000
      };
    }

    static _encodeInt16B64(arrays) {
      let total = 0;
      for (let k = 0; k < arrays.length; k++) total += arrays[k].length;
      const bytes = new Uint8Array(total * 2);
      let pos = 0;
      for (let k = 0; k < arrays.length; k++) {
        const arr = arrays[k];
        for (let i = 0; i < arr.length; i++) {
          const q = clamp(Math.round(arr[i] * 10000), -32767, 32767);
          const u = q < 0 ? q + 65536 : q;
          bytes[pos++] = u & 0xff;
          bytes[pos++] = (u >>> 8) & 0xff;
        }
      }
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
      let out = '';
      for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i];
        const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
        const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
        out += chars[b0 >>> 2];
        out += chars[((b0 & 3) << 4) | (b1 >>> 4)];
        out += i + 1 < bytes.length ? chars[((b1 & 15) << 2) | (b2 >>> 6)] : '=';
        out += i + 2 < bytes.length ? chars[b2 & 63] : '=';
      }
      return out;
    }

    static _decodeInt16B64(b64, arrays) {
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
      const lut = new Int16Array(128).fill(-1);
      for (let i = 0; i < chars.length; i++) lut[chars.charCodeAt(i)] = i;
      const clean = String(b64).replace(/=+$/, '');
      const byteLen = Math.floor((clean.length * 3) / 4);
      const bytes = new Uint8Array(byteLen);
      let bi = 0;
      for (let i = 0; i < clean.length; i += 4) {
        const c0 = lut[clean.charCodeAt(i)] & 63;
        const c1 = lut[clean.charCodeAt(i + 1)] & 63;
        const c2 = i + 2 < clean.length ? (lut[clean.charCodeAt(i + 2)] & 63) : 0;
        const c3 = i + 3 < clean.length ? (lut[clean.charCodeAt(i + 3)] & 63) : 0;
        if (bi < byteLen) bytes[bi++] = (c0 << 2) | (c1 >>> 4);
        if (bi < byteLen) bytes[bi++] = ((c1 & 15) << 4) | (c2 >>> 2);
        if (bi < byteLen) bytes[bi++] = ((c2 & 3) << 6) | c3;
      }
      let pos = 0;
      for (let k = 0; k < arrays.length; k++) {
        const arr = arrays[k];
        for (let i = 0; i < arr.length && pos + 1 < bytes.length; i++) {
          const u = bytes[pos] | (bytes[pos + 1] << 8);
          pos += 2;
          const s = u >= 32768 ? u - 65536 : u;
          arr[i] = s / 10000.0;
        }
      }
    }

    toJSON() {
      const packed = NeuralBrain._encodeInt16B64([
        this.W_ih, this.W_rh, this.b_h,
        this.W_hr, this.W_hz, this.b_r, this.b_z,
        this.W_ho, this.b_o, this.W_hv, this.recurrent
      ]);
      return {
        dims: [this.I, this.H, this.R, this.O],
        b_v: Math.round(this.b_v * 10000) / 10000,
        w16b64: packed
      };
    }

    loadJSON(data) {
      if (!data) return;
      if (typeof data.b_v === 'number' && Number.isFinite(data.b_v)) this.b_v = data.b_v;
      if (typeof data.w16b64 === 'string') {
        NeuralBrain._decodeInt16B64(data.w16b64, [
          this.W_ih, this.W_rh, this.b_h,
          this.W_hr, this.W_hz, this.b_r, this.b_z,
          this.W_ho, this.b_o, this.W_hv, this.recurrent
        ]);
        return;
      }
      const load = (target, src) => {
        if (!Array.isArray(src)) return;
        const len = Math.min(target.length, src.length);
        for (let i = 0; i < len; i++) target[i] = Number.isFinite(src[i]) ? src[i] : 0;
      };
      load(this.W_ih, data.W_ih); load(this.W_rh, data.W_rh); load(this.b_h, data.b_h);
      load(this.W_hr, data.W_hr); load(this.W_hz, data.W_hz); load(this.b_r, data.b_r); load(this.b_z, data.b_z);
      load(this.W_ho, data.W_ho); load(this.b_o, data.b_o); load(this.W_hv, data.W_hv); load(this.recurrent, data.recurrent);
    }
  }

  return { NeuralBrain, DEFAULT_DIMS };
});
