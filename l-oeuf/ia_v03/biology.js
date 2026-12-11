/**
 * L'Œuf IA v0.3 — biology.js
 * Biologie artificielle légère : 16 états internes couplés + 4 neuromodulateurs
 * (dopamine, cortisol, ocytocine, mélatonine) + émergence des émotions visibles.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LOeufIA = root.LOeufIA || {};
    root.LOeufIA.Biology = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  class Biology {
    constructor(genome, initialState) {
      this.genome = genome;
      // 16 états internes dans [0, 1]
      this.state = {
        hunger: 0.25,
        thirst: 0.20,
        fatigue: 0.15,
        energy: 0.85,
        bodyTemp: 0.50,        // 0.50 = confort thermique optimal
        stress: 0.10,
        safety: 0.80,
        pain: 0.00,
        curiosity: 0.55,
        boredom: 0.20,
        loneliness: 0.15,
        attachment: 0.30,
        pleasure: 0.45,
        playDrive: 0.40,
        reproductiveDrive: 0.10,
        health: 1.00
      };

      // 4 neuromodulateurs bio-inspirés dans [0, 1]
      this.neuro = {
        dopamine: 0.45,        // prédiction de récompense / motivation
        cortisol: 0.15,        // stress / vigilance / évitement
        oxytocin: 0.35,        // lien social / confiance / apaisement
        melatonin: 0.15        // cycle veille-sommeil / consolidation mémoire
      };

      this.ageSec = 0;
      this.stage = 'bebe';     // bebe | jeune | adulte | senior
      this.isSleeping = false;
      this.alive = true;
      this.lastEmotion = 'curiosite';

      if (initialState) {
        this.loadJSON(initialState);
      }
    }

    _gene(name, fallback) {
      return this.genome && typeof this.genome.get === 'function'
        ? this.genome.get(name)
        : fallback;
    }

    /**
     * Retourne un instantané des besoins critiques pour le calcul des récompenses homéostatiques.
     */
    snapshot() {
      return {
        hunger: this.state.hunger,
        thirst: this.state.thirst,
        fatigue: this.state.fatigue,
        energy: this.state.energy,
        pain: this.state.pain,
        stress: this.state.stress,
        safety: this.state.safety,
        boredom: this.state.boredom,
        loneliness: this.state.loneliness,
        pleasure: this.state.pleasure,
        health: this.state.health
      };
    }

    /**
     * Avance la biologie interne de dt secondes selon l'environnement et l'activité.
     * env = { ambientTemp, isNight, inRefuge, dangerLevel, peerNearby, playerNearby, actionEnergyCost }
     */
    step(dt, env) {
      if (!this.alive) return;
      const e = env || {};
      const cDt = clamp(dt, 0, 10);
      this.ageSec += cDt;

      const longevity = this._gene('longevity', 1.0);
      const maxAge = 28800 * longevity; // ~8h de base
      const ageRatio = this.ageSec / maxAge;
      if (ageRatio < 0.08) this.stage = 'bebe';
      else if (ageRatio < 0.28) this.stage = 'jeune';
      else if (ageRatio < 0.78) this.stage = 'adulte';
      else this.stage = 'senior';

      const met = this._gene('metabolism', 1.0);
      const endurance = this._gene('endurance', 0.6);
      const thermoPref = this._gene('thermosensitivity', 0.5);
      const curiosityG = this._gene('curiosity', 0.55);
      const sociabilityG = this._gene('sociability', 0.55);
      const playfulnessG = this._gene('playfulness', 0.55);
      const cautionG = this._gene('caution', 0.50);

      const s = this.state;
      const n = this.neuro;

      // 1. Métabolisme de base (ralenti pendant le sommeil)
      const sleepFactor = this.isSleeping ? 0.35 : 1.0;
      const cost = e.actionEnergyCost !== undefined ? e.actionEnergyCost : 0.004;

      s.hunger = clamp(s.hunger + 0.0042 * met * sleepFactor * cDt, 0, 1);
      s.thirst = clamp(s.thirst + 0.0048 * met * sleepFactor * cDt, 0, 1);

      if (this.isSleeping) {
        s.fatigue = clamp(s.fatigue - 0.032 * (0.7 + endurance * 0.5) * cDt, 0, 1);
        s.energy = clamp(s.energy + 0.036 * (0.7 + endurance * 0.5) * cDt, 0, 1);
        s.stress = clamp(s.stress - 0.015 * cDt, 0, 1);
      } else {
        const effort = Math.max(0, cost) * (1.25 - endurance * 0.5);
        s.fatigue = clamp(s.fatigue + (0.0028 + effort * 0.45) * cDt, 0, 1);
        s.energy = clamp(s.energy - (0.0022 * met + effort * 0.65) * cDt, 0, 1);
      }

      // 2. Thermorégulation (écart par rapport au confort génétique)
      const ambientTemp = e.ambientTemp !== undefined ? e.ambientTemp : 0.5;
      const targetTemp = 0.5 + (ambientTemp - thermoPref) * 0.55;
      s.bodyTemp = clamp(s.bodyTemp + (targetTemp - s.bodyTemp) * 0.12 * cDt, 0, 1);
      const tempDiscomfort = Math.abs(s.bodyTemp - 0.5) * 2.0; // 0..1

      // 3. Sécurité, Stress et Douleur (couplages)
      const danger = clamp(e.dangerLevel || 0, 0, 1);
      const refugeBonus = e.inRefuge ? 0.25 : 0;
      const targetSafety = clamp(0.85 - danger * 0.85 + refugeBonus - (e.isNight && !e.inRefuge ? 0.15 * cautionG : 0), 0, 1);
      s.safety = clamp(s.safety + (targetSafety - s.safety) * 0.20 * cDt, 0, 1);

      const needStress =
        Math.max(0, s.hunger - 0.72) * 0.5 +
        Math.max(0, s.thirst - 0.72) * 0.5 +
        tempDiscomfort * 0.25 +
        s.pain * 0.85 +
        danger * (0.65 + cautionG * 0.45);
      const calming = (e.inRefuge ? 0.018 : 0.006) + n.oxytocin * 0.020;
      s.stress = clamp(s.stress + (needStress * 0.08 - calming) * cDt, 0, 1);

      // Douleur décroît lentement sauf blessure ou famine extrême
      const painDecay = s.health > 0.5 ? 0.025 : 0.01;
      s.pain = clamp(s.pain - painDecay * cDt, 0, 1);

      // 4. Besoins cognitifs, ludiques et sociaux (inhibés par fatigue/stress/douleur)
      const vitalityMod = clamp((1 - s.fatigue * 0.75) * (1 - s.stress * 0.65) * (1 - s.pain * 0.8), 0.05, 1);
      s.boredom = clamp(s.boredom + (0.005 * (0.6 + playfulnessG * 0.7) * (this.isSleeping ? 0.1 : 1.0)) * cDt, 0, 1);
      const curiosityTarget = clamp(curiosityG * 0.85 + s.boredom * 0.35 - s.stress * 0.45 - s.fatigue * 0.40, 0.05, 1);
      s.curiosity = clamp(s.curiosity + (curiosityTarget - s.curiosity) * 0.12 * cDt, 0, 1);

      const playTarget = clamp((playfulnessG * 0.6 + s.boredom * 0.55) * vitalityMod, 0, 1);
      s.playDrive = clamp(s.playDrive + (playTarget - s.playDrive) * 0.15 * cDt, 0, 1);

      if (e.peerNearby || e.playerNearby) {
        s.loneliness = clamp(s.loneliness - 0.022 * cDt, 0, 1);
      } else {
        s.loneliness = clamp(s.loneliness + 0.004 * (0.4 + sociabilityG * 0.9) * cDt, 0, 1);
      }

      // Plaisir décroît doucement vers un équilibre neutre
      s.pleasure = clamp(s.pleasure + (0.40 - s.pleasure) * 0.03 * cDt, 0, 1);

      // Instinct reproducteur (adulte en bonne santé, calme et rassasié)
      if (this.stage === 'adulte' && s.health > 0.70 && s.hunger < 0.55 && s.stress < 0.45) {
        s.reproductiveDrive = clamp(s.reproductiveDrive + 0.0025 * cDt, 0, 1);
      } else {
        s.reproductiveDrive = clamp(s.reproductiveDrive - 0.006 * cDt, 0, 1);
      }

      // 5. Santé globale
      const healthDrain =
        (s.hunger > 0.92 ? 0.015 : 0) +
        (s.thirst > 0.92 ? 0.018 : 0) +
        (s.pain > 0.65 ? 0.014 : 0) +
        (tempDiscomfort > 0.80 ? 0.008 : 0);
      if (healthDrain > 0) {
        s.health = clamp(s.health - healthDrain * cDt, 0, 1);
      } else if (s.hunger < 0.60 && s.thirst < 0.60 && s.pain < 0.15) {
        s.health = clamp(s.health + (this.isSleeping ? 0.012 : 0.004) * cDt, 0, 1);
      }
      if (s.health <= 0.001) {
        this.alive = false;
      }

      // 6. Neuromodulateurs
      const cortTarget = clamp(s.stress * 0.75 + s.pain * 0.55 + (1 - s.safety) * 0.30, 0, 1);
      n.cortisol = clamp(n.cortisol + (cortTarget - n.cortisol) * 0.18 * cDt, 0, 1);

      const melTarget = clamp(s.fatigue * 0.65 + (e.isNight ? 0.30 : 0.0) + (e.inRefuge ? 0.10 : 0) - n.cortisol * 0.35, 0, 1);
      n.melatonin = clamp(n.melatonin + (melTarget - n.melatonin) * 0.14 * cDt, 0, 1);

      const oxyTarget = clamp((e.peerNearby ? 0.45 : 0.20) + s.attachment * 0.35 - n.cortisol * 0.25, 0.05, 1);
      n.oxytocin = clamp(n.oxytocin + (oxyTarget - n.oxytocin) * 0.10 * cDt, 0, 1);

      // La dopamine revient vers son niveau tonique entre les pics de récompense
      const dopaBaseline = clamp(0.35 + s.pleasure * 0.25 - n.cortisol * 0.20, 0.10, 0.75);
      n.dopamine = clamp(n.dopamine + (dopaBaseline - n.dopamine) * 0.15 * cDt, 0, 1);

      this.lastEmotion = this.computeVisibleEmotion();
    }

    /**
     * Applique un effet direct (manger, boire, jouer, danger, caresse, réprimande).
     */
    applyEffect(delta) {
      if (!delta) return;
      for (const k of Object.keys(delta)) {
        if (this.state[k] !== undefined) {
          this.state[k] = clamp(this.state[k] + delta[k], 0, 1);
        } else if (this.neuro[k] !== undefined) {
          this.neuro[k] = clamp(this.neuro[k] + delta[k], 0, 1);
        }
      }
      this.lastEmotion = this.computeVisibleEmotion();
    }

    /**
     * Émotion visible émergeant des états internes + neuromodulateurs
     * (compatible directement avec les sprites émotions L'Œuf v0.2/v0.3).
     */
    computeVisibleEmotion() {
      const s = this.state;
      const n = this.neuro;
      if (s.health < 0.35) return 'malade';
      if (s.pain > 0.45 || (s.stress > 0.72 && s.safety < 0.35)) return 'peur';
      if (s.pain > 0.25 && s.loneliness > 0.55) return 'pleurer';
      if (this.isSleeping || s.fatigue > 0.75 || n.melatonin > 0.78) return 'fatigue';
      if (s.hunger > 0.68 || s.thirst > 0.70) return 'faim';
      if (s.stress > 0.60 && this._gene('aggressiveness', 0.25) > 0.55) return 'bagarre';
      if (s.stress > 0.55 && n.oxytocin < 0.25) return 'bouder';
      if (n.oxytocin > 0.68 && s.pleasure > 0.55) return 'affection';
      if (n.dopamine > 0.72 && s.pleasure > 0.65) return s.playDrive > 0.55 ? 'danse' : 'rire';
      if (s.pleasure > 0.60 && s.stress < 0.30) return 'joie';
      if (s.curiosity > 0.58) return 'curiosite';
      return 'joie';
    }

    toJSON() {
      const r3 = (v) => Math.round(v * 1000) / 1000;
      const st = {};
      const ne = {};
      for (const k of Object.keys(this.state)) st[k] = r3(this.state[k]);
      for (const k of Object.keys(this.neuro)) ne[k] = r3(this.neuro[k]);
      return {
        state: st,
        neuro: ne,
        ageSec: Math.round(this.ageSec * 10) / 10,
        stage: this.stage,
        isSleeping: this.isSleeping,
        alive: this.alive
      };
    }

    loadJSON(data) {
      if (!data) return;
      if (data.state) {
        for (const k of Object.keys(this.state)) {
          if (typeof data.state[k] === 'number' && Number.isFinite(data.state[k])) {
            this.state[k] = clamp(data.state[k], 0, 1);
          }
        }
      }
      if (data.neuro) {
        for (const k of Object.keys(this.neuro)) {
          if (typeof data.neuro[k] === 'number' && Number.isFinite(data.neuro[k])) {
            this.neuro[k] = clamp(data.neuro[k], 0, 1);
          }
        }
      }
      if (typeof data.ageSec === 'number') this.ageSec = data.ageSec;
      if (typeof data.stage === 'string') this.stage = data.stage;
      if (typeof data.isSleeping === 'boolean') this.isSleeping = data.isSleeping;
      if (typeof data.alive === 'boolean') this.alive = data.alive;
      this.lastEmotion = this.computeVisibleEmotion();
    }
  }

  return { Biology };
});
