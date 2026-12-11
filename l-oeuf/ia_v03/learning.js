/**
 * L'Œuf IA v0.3 — learning.js
 * Apprentissage par renforcement TD(lambda) Actor-Critic avec traces d'éligibilité
 * (récompenses différées sur séquences d'actions), shaping homéostatique réel,
 * et protections anti-boucles / anti-exploitation.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LOeufIA = root.LOeufIA || {};
    root.LOeufIA.Learning = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  const DEFAULT_REWARD_CFG = {
    homeostaticWeights: {
      hungerReduction: 2.4,
      thirstReduction: 2.1,
      fatigueReduction: 1.6,
      energyGain: 1.2,
      painIncreasePenalty: -3.2,
      stressIncreasePenalty: -1.4,
      safetyGain: 1.1,
      boredomReduction: 1.3,
      lonelinessReduction: 1.2,
      pleasureGain: 0.9
    },
    antiExploit: {
      repeatWindowTicks: 25,
      diminishingRate: 0.65,
      maxRewardPerStep: 2.0,
      minRewardPerStep: -2.5,
      loopPenaltyThreshold: 4,
      loopPenaltyValue: -0.20,
      noveltyDecayFactor: 0.55
    }
  };

  class ReinforcementLearner {
    constructor(brain, genome, opts) {
      const cfg = opts || {};
      this.brain = brain;
      this.genome = genome;
      this.frozen = Boolean(cfg.frozen);
      this.rewardCfg = cfg.rewardConfig || DEFAULT_REWARD_CFG;

      this.baseLR = cfg.baseLearningRate || 0.035;
      this.criticLR = cfg.criticLearningRate || 0.05;
      this.gamma = cfg.gamma !== undefined ? cfg.gamma : 0.92;
      this.lambda = cfg.lambda !== undefined ? cfg.lambda : 0.72;
      this.weightClip = cfg.weightClip || 3.0;
      this.l2Decay = cfg.l2Decay || 0.0002;

      // Traces d'éligibilité pour Actor (W_ho, b_o), Critic (W_hv, b_v) et couche cachée (W_ih)
      this.e_ho = new Float32Array(brain.F * brain.O);
      this.e_bo = new Float32Array(brain.O);
      this.e_hv = new Float32Array(brain.F);
      this.e_bv = 0.0;
      this.e_ih = new Float32Array(brain.I * brain.H);

      // Historique anti-exploitation (fenêtre glissante des actions récentes)
      this.recentSignatures = []; // [{ key, tick }]
      this.noveltyCounts = {};    // key -> count
      this.totalUpdates = 0;
      this.cumulativeReward = 0;
      this.lastReward = 0;
      this.lastTDError = 0;
      this.loopPenaltiesTriggered = 0;
    }

    _gene(name, fallback) {
      return this.genome && typeof this.genome.get === 'function'
        ? this.genome.get(name)
        : fallback;
    }

    /**
     * Calcule la récompense réelle à partir des variations homéostatiques observées
     * + événements directs, avec protection anti-boucles et rendements décroissants.
     */
    computeReward(prevBioSnap, nextBioSnap, eventReward, context) {
      const hw = this.rewardCfg.homeostaticWeights;
      const ae = this.rewardCfg.antiExploit;
      const ctx = context || {};

      // 1. Variation réelle des besoins internes (homéostasie)
      let homeo = 0;
      if (prevBioSnap && nextBioSnap) {
        const dHunger = prevBioSnap.hunger - nextBioSnap.hunger;
        const dThirst = prevBioSnap.thirst - nextBioSnap.thirst;
        const dFatigue = prevBioSnap.fatigue - nextBioSnap.fatigue;
        const dEnergy = nextBioSnap.energy - prevBioSnap.energy;
        const dPain = nextBioSnap.pain - prevBioSnap.pain;
        const dStress = nextBioSnap.stress - prevBioSnap.stress;
        const dSafety = nextBioSnap.safety - prevBioSnap.safety;
        const dBoredom = prevBioSnap.boredom - nextBioSnap.boredom;
        const dLonely = prevBioSnap.loneliness - nextBioSnap.loneliness;
        const dPleasure = nextBioSnap.pleasure - prevBioSnap.pleasure;

        if (dHunger > 0.005) homeo += dHunger * hw.hungerReduction;
        if (dThirst > 0.005) homeo += dThirst * hw.thirstReduction;
        if (dFatigue > 0.005) homeo += dFatigue * hw.fatigueReduction;
        if (dEnergy > 0.005) homeo += dEnergy * hw.energyGain;
        if (dPain > 0.005) homeo += dPain * hw.painIncreasePenalty;
        if (dStress > 0.01) homeo += dStress * hw.stressIncreasePenalty;
        if (dSafety > 0.01) homeo += dSafety * hw.safetyGain;
        if (dBoredom > 0.005) homeo += dBoredom * hw.boredomReduction;
        if (dLonely > 0.005) homeo += dLonely * hw.lonelinessReduction;
        if (dPleasure > 0.005) homeo += dPleasure * hw.pleasureGain;
      }

      // 2. Modulation génétique de sensibilité aux récompenses
      const rewardSens = 0.65 + this._gene('rewardSensitivity', 0.6) * 0.7;
      let rawEvent = (eventReward || 0) * rewardSens;

      // 3. Anti-boucle / rendements décroissants pour événements non homéostatiques
      const tick = ctx.tick || 0;
      const sig = `${ctx.actionId !== undefined ? ctx.actionId : 'x'}:${ctx.targetId || 'none'}:${ctx.zoneId || 'z'}`;

      // Purge fenêtre glissante
      while (this.recentSignatures.length > 0 && (tick - this.recentSignatures[0].tick) > ae.repeatWindowTicks) {
        this.recentSignatures.shift();
      }

      let repeats = 0;
      for (let i = 0; i < this.recentSignatures.length; i++) {
        if (this.recentSignatures[i].key === sig) repeats++;
      }
      this.recentSignatures.push({ key: sig, tick });

      // Si aucun besoin vital réel n'a diminué significativement, on applique
      // une décroissance exponentielle des récompenses positives répétées
      const hasVitalRelief = homeo > 0.12;
      let loopPenalty = 0;
      if (rawEvent > 0 && repeats > 0 && !hasVitalRelief) {
        rawEvent *= Math.exp(-ae.diminishingRate * repeats);
      }
      if (repeats >= ae.loopPenaltyThreshold && !hasVitalRelief && !ctx.isSleeping) {
        loopPenalty = ae.loopPenaltyValue;
        this.loopPenaltiesTriggered++;
      }

      const total = clamp(homeo + rawEvent + loopPenalty, ae.minRewardPerStep, ae.maxRewardPerStep);
      return {
        total,
        homeostatic: homeo,
        event: rawEvent,
        loopPenalty,
        repeats
      };
    }

    /**
     * Récompense de nouveauté avec décroissance forte pour empêcher le farming.
     */
    computeNoveltyBonus(key, baseBonus) {
      const count = this.noveltyCounts[key] || 0;
      this.noveltyCounts[key] = count + 1;
      const curGene = this._gene('curiosity', 0.55);
      const decay = Math.pow(this.rewardCfg.antiExploit.noveltyDecayFactor, count);
      return (baseBonus || 0.5) * (0.5 + curGene) * decay;
    }

    /**
     * Enregistre une transition (s, a) dans les traces d'éligibilité et met à jour
     * les poids Actor-Critic à partir de l'erreur TD delta = r + gamma * V(s') - V(s).
     */
    observeTransition(transition) {
      const r = transition.reward || 0;
      this.lastReward = r;
      this.cumulativeReward += r;

      if (this.frozen) {
        this.lastTDError = 0;
        return { delta: 0, updated: false };
      }

      const b = this.brain;
      const features = transition.features || b.lastFeatures;
      const inputVec = transition.input || b.lastInput;
      const hidden = transition.hidden || b.lastHidden;
      const probs = transition.probs || b.lastProbs;
      const action = transition.action;
      const vCurr = transition.value !== undefined ? transition.value : b.lastValue;
      const vNext = transition.done ? 0 : (transition.nextValue !== undefined ? transition.nextValue : 0);

      // Erreur de différence temporelle (TD error)
      const delta = clamp(r + this.gamma * vNext - vCurr, -2.5, 2.5);
      this.lastTDError = delta;

      // Taux d'apprentissage modulé par génome (learningRate, neuralPlasticity) et dopamine
      const lrGene = 0.5 + this._gene('learningRate', 0.6);
      const plastGene = 0.5 + this._gene('neuralPlasticity', 0.6);
      const dopaBoost = 0.8 + (transition.dopamine !== undefined ? transition.dopamine : 0.45) * 0.5;
      const alphaActor = this.baseLR * lrGene * plastGene * dopaBoost;
      const alphaCritic = this.criticLR * lrGene;

      const decay = this.gamma * this.lambda;
      const F = b.F, O = b.O, I = b.I, H = b.H;

      // 1. Mise à jour des traces d'éligibilité Critic (V(s)) et poids Critic
      this.e_bv = decay * this.e_bv + 1.0;
      b.b_v = clamp(b.b_v + alphaCritic * delta * this.e_bv, -this.weightClip, this.weightClip);
      for (let f = 0; f < F; f++) {
        this.e_hv[f] = decay * this.e_hv[f] + features[f];
        b.W_hv[f] = clamp(
          b.W_hv[f] * (1 - this.l2Decay) + alphaCritic * delta * this.e_hv[f],
          -this.weightClip,
          this.weightClip
        );
      }

      // 2. Mise à jour des traces d'éligibilité Actor (policy gradient REINFORCE + baseline TD)
      // grad log pi(a|s) wrt logit_o = (1_{o == a} - probs[o])
      const dLogit = new Float32Array(O);
      for (let o = 0; o < O; o++) {
        dLogit[o] = (o === action ? 1.0 : 0.0) - probs[o];
        this.e_bo[o] = decay * this.e_bo[o] + dLogit[o];
        b.b_o[o] = clamp(
          b.b_o[o] * (1 - this.l2Decay) + alphaActor * delta * this.e_bo[o],
          -this.weightClip,
          this.weightClip
        );
      }

      for (let f = 0; f < F; f++) {
        const fv = features[f];
        const rowOff = f * O;
        for (let o = 0; o < O; o++) {
          const idx = rowOff + o;
          this.e_ho[idx] = decay * this.e_ho[idx] + fv * dLogit[o];
          b.W_ho[idx] = clamp(
            b.W_ho[idx] * (1 - this.l2Decay) + alphaActor * delta * this.e_ho[idx],
            -this.weightClip,
            this.weightClip
          );
        }
      }

      // 3. Rétropropagation légère dans W_ih (plasticité représentationnelle)
      const alphaHidden = alphaActor * 0.25;
      for (let h = 0; h < H; h++) {
        let backErr = 0;
        const rowOff = h * O;
        for (let o = 0; o < O; o++) {
          backErr += dLogit[o] * b.W_ho[rowOff + o];
        }
        const tanhDeriv = 1.0 - hidden[h] * hidden[h];
        const dH = clamp(backErr * tanhDeriv, -1.0, 1.0);
        for (let i = 0; i < I; i++) {
          const idx = i * H + h;
          this.e_ih[idx] = decay * this.e_ih[idx] + inputVec[i] * dH;
          b.W_ih[idx] = clamp(
            b.W_ih[idx] * (1 - this.l2Decay) + alphaHidden * delta * this.e_ih[idx],
            -this.weightClip,
            this.weightClip
          );
        }
      }

      this.totalUpdates++;
      return { delta, updated: true, alphaActor };
    }

    resetTraces() {
      this.e_ho.fill(0);
      this.e_bo.fill(0);
      this.e_hv.fill(0);
      this.e_bv = 0;
      this.e_ih.fill(0);
    }

    toJSON() {
      return {
        frozen: this.frozen,
        totalUpdates: this.totalUpdates,
        cumulativeReward: Math.round(this.cumulativeReward * 1000) / 1000,
        loopPenaltiesTriggered: this.loopPenaltiesTriggered,
        noveltyCounts: this.noveltyCounts
      };
    }

    loadJSON(data) {
      if (!data) return;
      if (typeof data.frozen === 'boolean') this.frozen = data.frozen;
      if (typeof data.totalUpdates === 'number') this.totalUpdates = data.totalUpdates;
      if (typeof data.cumulativeReward === 'number') this.cumulativeReward = data.cumulativeReward;
      if (typeof data.loopPenaltiesTriggered === 'number') this.loopPenaltiesTriggered = data.loopPenaltiesTriggered;
      if (data.noveltyCounts && typeof data.noveltyCounts === 'object') {
        this.noveltyCounts = Object.assign({}, data.noveltyCounts);
      }
      this.resetTraces();
    }
  }

  return { ReinforcementLearner, DEFAULT_REWARD_CFG };
});
