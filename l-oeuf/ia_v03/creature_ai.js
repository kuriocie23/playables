/**
 * L'Œuf IA v0.3 — creature_ai.js
 * Coordination générale d'un individu artificiel autonome :
 * assemble Génome, Biologie, Cerveau récurrent (32->32+16->24), Apprentissage TD(lambda),
 * Mémoire 5 systèmes, Langage associatif, Relations sociales & Navigation cognitive.
 * Gère les fréquences adaptatives (LOD hors-caméra) et le mode diagnostic scientifique.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./genetics.js'),
      require('./biology.js'),
      require('./brain.js'),
      require('./learning.js'),
      require('./memory.js'),
      require('./language.js')
    );
  } else {
    root.LOeufIA = root.LOeufIA || {};
    root.LOeufIA.CreatureAI = factory(
      root.LOeufIA.Genetics,
      root.LOeufIA.Biology,
      root.LOeufIA.Brain,
      root.LOeufIA.Learning,
      root.LOeufIA.Memory,
      root.LOeufIA.Language
    );
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (
  GeneticsMod, BiologyMod, BrainMod, LearningMod, MemoryMod, LanguageMod
) {
  'use strict';

  const ACTION_CODES = [
    'IDLE_OBSERVE', 'WANDER_LOCAL', 'EXPLORE_UNKNOWN', 'SEEK_FOOD', 'EAT',
    'SEEK_WATER', 'DRINK', 'SEEK_REFUGE', 'SLEEP', 'PLAY_BALL_TOY',
    'USE_ELEVATOR', 'USE_CABLECAR', 'USE_MINECART', 'USE_DOOR_PASSAGE',
    'OPERATE_BUTTON_LEVER', 'INTERACT_MACHINE_LAB', 'INSPECT_NATURE_AQUARIUM',
    'APPROACH_PEER', 'PLAY_WITH_PEER', 'CARE_OFFSPRING', 'DEFEND_RESOURCE',
    'FLEE_DANGER', 'APPROACH_PLAYER', 'VOCALIZE'
  ];

  const ACTION_ANIMATIONS = [
    'idle', 'marche', 'marche', 'marche', 'mange',
    'marche', 'mange', 'marche', 'dort', 'joue',
    'marche', 'marche', 'marche', 'marche',
    'joue', 'joue', 'idle',
    'marche', 'danse', 'affection', 'bagarre',
    'peur', 'affection', 'rire'
  ];

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  class CreatureAI {
    constructor(opts) {
      const cfg = opts || {};
      this.id = cfg.id || ('creature_' + Math.floor(Math.random() * 1e6));
      this.name = cfg.name || this.id;
      this.seed = cfg.seed || 42;
      this.rng = cfg.rng || GeneticsMod.createRNG(this.seed);
      this.frozen = Boolean(cfg.frozen);

      this.genome = cfg.genome instanceof GeneticsMod.Genome
        ? cfg.genome
        : new GeneticsMod.Genome({
            schema: cfg.genomeSchema,
            genes: cfg.genes,
            rng: this.rng,
            generation: cfg.generation || 1,
            parentIds: cfg.parentIds || []
          });

      this.biology = new BiologyMod.Biology(this.genome, cfg.biologyState);
      if (cfg.stage) this.biology.stage = cfg.stage;

      this.brain = new BrainMod.NeuralBrain({
        dimensions: cfg.brainDimensions,
        genome: this.genome,
        rng: this.rng,
        state: cfg.brainState
      });

      this.learner = new LearningMod.ReinforcementLearner(this.brain, this.genome, {
        frozen: this.frozen,
        rewardConfig: cfg.rewardConfig
      });
      if (cfg.learnerState) this.learner.loadJSON(cfg.learnerState);

      this.memory = new MemoryMod.CreatureMemory(this.genome, {
        frozen: this.frozen,
        state: cfg.memoryState
      });

      this.language = new LanguageMod.AssociativeLanguage(this.genome, {
        frozen: this.frozen,
        lang: cfg.lang || 'fr',
        vocabDef: cfg.vocabDef,
        state: cfg.languageState
      });

      // Position & locomotion (vue latérale stricte 15360x3240, hauteur créature 135 px)
      this.x = cfg.x !== undefined ? cfg.x : 1500;
      this.y = cfg.y !== undefined ? cfg.y : 780;
      this.facing = 1;
      this.zoneId = cfg.zoneId || 'yggdrasil';
      this.path = [];
      this.activeTransportId = null;
      this.currentGoal = null;
      this.currentAction = 0;
      this.currentAnimation = 'idle';
      this.socialImitationHint = null;
      this.lastUtterance = '';

      // Planification multi-fréquences (optimisation CPU & LOD hors-caméra)
      this.onCamera = cfg.onCamera !== false;
      this._accumPerception = 0;
      this._accumDecision = 0;
      this._accumBiology = 0;
      this._accumConsolidate = 0;
      this._lastBioSnap = this.biology.snapshot();
      this._lastStepTransition = null;
      this.stats = {
        decisionsCount: 0,
        foodEaten: 0,
        waterDrunk: 0,
        dangerHits: 0,
        dangerAvoided: 0,
        elevatorsUsed: 0,
        toysPlayed: 0,
        actionHistogram: new Array(ACTION_CODES.length).fill(0)
      };

      if (cfg.fullState) {
        this.loadJSON(cfg.fullState);
      }
    }

    setFrozen(flag) {
      this.frozen = Boolean(flag);
      this.learner.frozen = this.frozen;
      this.memory.frozen = this.frozen;
      this.language.frozen = this.frozen;
    }

    /**
     * Construit le vecteur d'entrée sensoriel et interne (32 flottants normalisés).
     */
    buildInputVector(perception) {
      const s = this.biology.state;
      const n = this.biology.neuro;
      const p = perception || {};
      const zStats = this.memory.getZoneStats(this.zoneId);
      const pl = this.memory.longTerm.player;

      return new Float32Array([
        s.hunger,
        s.thirst,
        s.fatigue,
        s.energy,
        (s.bodyTemp - 0.5) * 2.0,
        s.stress,
        s.safety,
        s.pain,
        s.curiosity,
        s.boredom,
        s.loneliness,
        s.attachment,
        s.pleasure,
        s.playDrive,
        s.reproductiveDrive,
        s.health,
        n.dopamine,
        n.cortisol,
        n.oxytocin,
        n.melatonin,
        p.foodVisible ? 1 : 0,
        p.waterVisible ? 1 : 0,
        p.toyVisible ? 1 : 0,
        p.machineVisible ? 1 : 0,
        p.transportVisible ? 1 : 0,
        clamp((p.dangerVisible || 0) + this.memory.getDangerNear(this.x, this.y, 340), 0, 1),
        p.peerVisible ? 1 : 0,
        clamp(p.peerTrust || 0, -1, 1),
        p.playerPresent ? 1 : 0,
        clamp(pl.trust, -1, 1),
        zStats.familiarity,
        zStats.valence
      ]);
    }

    /**
     * Calcule le masque de faisabilité physique instantanée (sans court-circuiter la décision).
     * Les actions de recherche/exploration restent toujours disponibles : seul le geste
     * physique immédiat (manger, boire, manipuler un objet) requiert l'objet à portée.
     */
    buildActionMask(perception) {
      const p = perception || {};
      const mask = new Uint8Array(ACTION_CODES.length);
      mask.fill(1);
      if (!p.foodInReach) mask[4] = 0;         // EAT
      if (!p.waterInReach) mask[6] = 0;        // DRINK
      if (!p.toyInReach && !this.memory.findBestResource('toy', this.x, this.y)) mask[9] = 0;
      if (!p.elevatorInReach && !p.elevatorInZone) mask[10] = 0;
      if (!p.cablecarInReach) mask[11] = 0;
      if (!p.minecartInReach) mask[12] = 0;
      if (!p.doorInReach) mask[13] = 0;
      if (!p.buttonInReach) mask[14] = 0;
      if (!p.machineInReach) mask[15] = 0;
      if (!p.peerInReach && !p.peerVisible) {
        mask[17] = 0;
        mask[18] = 0;
        mask[19] = 0;
        mask[20] = 0;
      }
      if (!p.peerInReach) {
        mask[18] = 0;
        mask[19] = 0;
        mask[20] = 0;
      }
      if (!p.playerPresent) mask[22] = 0;
      return mask;
    }

    /**
     * Arbitrage neuronal d'une décision en tenant compte des motivations concurrentes,
     * de la mémoire associative et des indices d'imitation sociale.
     */
    decide(perception, tick) {
      const inputVec = this.buildInputVector(perception);
      const mask = this.buildActionMask(perception);
      const visibleTargetIds = (perception && perception.visibleObjectIds) ? perception.visibleObjectIds : ['*'];
      const memBias = this.memory.getActionBiases(this.zoneId, visibleTargetIds, ACTION_CODES.length);

      // Si une créature connaît une ressource alimentaire/eau/refuge/jouet, la mémoire
      // module les logits de SEEK_* proportionnellement au besoin (arbitrage, non règle dure)
      const s = this.biology.state;
      const knownFood = this.memory.findBestResource('food', this.x, this.y);
      const knownWater = this.memory.findBestResource('water', this.x, this.y);
      const knownToy = this.memory.findBestResource('toy', this.x, this.y);
      const knownRefuge = this.memory.findBestResource('refuge', this.x, this.y);

      if (knownFood && s.hunger > 0.35) {
        memBias[3] += knownFood.confidence * s.hunger * 3.10;
        if (perception && perception.foodInReach) memBias[4] += s.hunger * 3.60;
      } else if (perception && perception.foodInReach && s.hunger > 0.35) {
        memBias[4] += s.hunger * 3.00;
      }
      if (!knownFood && s.hunger > 0.50) {
        memBias[3] += s.hunger * 1.50;
        if (perception && (perception.elevatorInReach || perception.elevatorInZone)) {
          memBias[10] += (s.hunger + s.curiosity) * 1.35;
        }
      }
      if (knownWater && s.thirst > 0.35) {
        memBias[5] += knownWater.confidence * s.thirst * 2.20;
        if (perception && perception.waterInReach) memBias[6] += s.thirst * 2.80;
      }
      if (knownToy && s.playDrive > 0.30) {
        const pref = this.memory.longTerm.preferences[knownToy.objectId] || 0;
        const inReachBonus = (perception && perception.toyInReach) ? 1.55 : 0.0;
        memBias[9] += (knownToy.confidence * 0.9 + Math.max(0, pref) * 1.5 + inReachBonus) * s.playDrive;
      }
      if (knownRefuge && (s.fatigue > 0.55 || s.stress > 0.55)) {
        memBias[7] += knownRefuge.confidence * Math.max(s.fatigue, s.stress) * 1.6;
      }
      if (perception && (perception.elevatorInReach || perception.elevatorInZone) && s.curiosity > 0.55) {
        memBias[10] += s.curiosity * 1.25;
      }
      // Continuité motrice (persistance d'objectif pendant un trajet en cours, interrompue à portée de cible ou danger)
      const immediateGoalAtHand =
        (perception && perception.foodInReach && s.hunger > 0.40) ||
        (perception && perception.waterInReach && s.thirst > 0.40) ||
        (perception && perception.toyInReach && s.playDrive > 0.55 && s.hunger < 0.65);
      if (this.path && this.path.length > 0 && !immediateGoalAtHand && (!perception || (perception.dangerVisible || 0) < 0.30)) {
        const travelActions = [2, 3, 5, 7, 9, 10, 11, 12, 17, 22];
        if (travelActions.indexOf(this.currentAction) !== -1) {
          memBias[this.currentAction] += 1.85;
        }
      }

      // Évitement appris du danger proche
      const dangerNear = this.memory.getDangerNear(this.x, this.y, 380);
      if (dangerNear > 0.25 || (perception && perception.dangerVisible > 0.25)) {
        const caution = this.genome.get('caution');
        const courage = this.genome.get('courage');
        memBias[21] += (dangerNear + (perception ? perception.dangerVisible || 0 : 0)) * (1.2 + caution - courage * 0.45);
      }

      // Indice d'imitation sociale actif (biais vers l'action observée récemment)
      if (this.socialImitationHint && (tick || 0) <= this.socialImitationHint.expiresAtTick) {
        const hAct = this.socialImitationHint.actionId;
        if (hAct >= 0 && hAct < memBias.length) {
          memBias[hAct] += 0.95;
          if (hAct === 4) memBias[3] += 0.75; // Si a vu manger -> chercher nourriture
        }
      }

      // Température softmax modulée par curiosité/dopamine vs cortisol
      const temp = clamp(
        0.75 + this.genome.get('curiosity') * 0.45 + this.biology.neuro.dopamine * 0.25 - this.biology.neuro.cortisol * 0.35,
        0.30,
        1.55
      );

      const fwd = this.brain.forward(inputVec, {
        actionMask: mask,
        memoryBias: memBias,
        temperature: temp,
        updateRecurrent: true
      });

      const chosen = this.brain.selectAction(fwd.probs, mask, this.rng, 0.04);
      this.currentAction = chosen;
      this.currentAnimation = ACTION_ANIMATIONS[chosen] || 'idle';
      this.biology.isSleeping = (chosen === 8);
      this.stats.decisionsCount++;
      this.stats.actionHistogram[chosen]++;

      this._lastStepTransition = {
        input: inputVec,
        hidden: fwd.hidden,
        features: fwd.features,
        probs: fwd.probs,
        value: fwd.value,
        action: chosen,
        tick: tick || 0
      };

      return {
        actionId: chosen,
        actionCode: ACTION_CODES[chosen],
        animation: this.currentAnimation,
        probs: fwd.probs,
        value: fwd.value
      };
    }

    /**
     * Boucle de renforcement appelée après exécution de l'action dans le monde.
     */
    learnFromOutcome(nextPerception, eventReward, meta) {
      const m = meta || {};
      const nextBioSnap = this.biology.snapshot();
      const rewardInfo = this.learner.computeReward(this._lastBioSnap, nextBioSnap, eventReward, {
        tick: m.tick || 0,
        actionId: this.currentAction,
        targetId: m.targetId || null,
        zoneId: this.zoneId,
        isSleeping: this.biology.isSleeping
      });

      // Pic dopaminergique si récompense positive inattendue
      if (rewardInfo.total > 0.15) {
        this.biology.applyEffect({ dopamine: clamp(rewardInfo.total * 0.18, 0, 0.35), pleasure: clamp(rewardInfo.total * 0.10, 0, 0.20) });
      } else if (rewardInfo.total < -0.25) {
        this.biology.applyEffect({ cortisol: clamp(-rewardInfo.total * 0.15, 0, 0.30) });
      }

      if (this._lastStepTransition) {
        const nextVec = this.buildInputVector(nextPerception);
        const nextVal = this.brain.evaluateValue(nextVec);
        this.learner.observeTransition({
          input: this._lastStepTransition.input,
          hidden: this._lastStepTransition.hidden,
          features: this._lastStepTransition.features,
          probs: this._lastStepTransition.probs,
          value: this._lastStepTransition.value,
          action: this._lastStepTransition.action,
          reward: rewardInfo.total,
          nextValue: nextVal,
          done: !this.biology.alive,
          dopamine: this.biology.neuro.dopamine
        });
      }

      this.memory.pushShortTerm({
        tick: m.tick || 0,
        type: m.eventType || 'action',
        zoneId: this.zoneId,
        targetId: m.targetId || null,
        actionId: this.currentAction,
        reward: rewardInfo.total
      });

      if (Math.abs(rewardInfo.total) > 0.04) {
        this.memory.recordAssociation(this.zoneId, m.targetId || '*', this.currentAction, rewardInfo.total, m.tick || 0);
        this.memory.recordZoneVisit(this.zoneId, rewardInfo.total * 0.35, m.tick || 0);
      }

      this._lastBioSnap = nextBioSnap;
      return rewardInfo;
    }

    /**
     * Reçoit une interaction du joueur (caresse, réprimande, nourriture, jeu, mot enseigné).
     */
    receivePlayerAction(kind, payload, tick) {
      const p = payload || {};
      this.memory.recordPlayerEvent(kind, tick);

      if (kind === 'pet') {
        this.biology.applyEffect({ stress: -0.18, pleasure: +0.22, oxytocin: +0.22, attachment: +0.08, dopamine: +0.12 });
        return this.learnFromOutcome(p.perception, 0.55, { tick, targetId: 'player', eventType: 'player_pet' });
      }
      if (kind === 'scold') {
        this.biology.applyEffect({ stress: +0.25, cortisol: +0.22, pleasure: -0.20 });
        return this.learnFromOutcome(p.perception, -0.75, { tick, targetId: p.targetId || 'player', eventType: 'player_scold' });
      }
      if (kind === 'feed') {
        this.biology.applyEffect({ hunger: -0.40, energy: +0.12, pleasure: +0.18, oxytocin: +0.10 });
        this.stats.foodEaten++;
        return this.learnFromOutcome(p.perception, 0.70, { tick, targetId: p.targetId || 'player_food', eventType: 'player_feed' });
      }
      if (kind === 'teachWord') {
        const res = this.language.teach(p.word, p.concepts || [], { rng: this.rng });
        this.biology.applyEffect({ curiosity: +0.06, oxytocin: +0.05 });
        return { taught: res.learned, words: res.words };
      }
      if (kind === 'speak') {
        const comp = this.language.comprehend(p.text);
        // Autonomie : la créature comprend mais n'obéit pas aveuglément
        const trust = this.memory.longTerm.player.trust;
        const willComply = trust > -0.15 && this.biology.state.stress < 0.75 && this.rng() < (0.45 + trust * 0.40);
        return { comprehended: comp, willComply };
      }
      return null;
    }

    /**
     * Retourne un objet complet de diagnostic pour le Mode Scientifique facultatif de Gravity.
     */
    getDiagnostics() {
      const sortedMotivations = [
        { name: 'faim', value: this.biology.state.hunger },
        { name: 'soif', value: this.biology.state.thirst },
        { name: 'fatigue', value: this.biology.state.fatigue },
        { name: 'stress', value: this.biology.state.stress },
        { name: 'curiosite', value: this.biology.state.curiosity },
        { name: 'ennui', value: this.biology.state.boredom },
        { name: 'solitude', value: this.biology.state.loneliness },
        { name: 'jeu', value: this.biology.state.playDrive },
        { name: 'reproduction', value: this.biology.state.reproductiveDrive }
      ].sort((a, b) => b.value - a.value);

      return {
        id: this.id,
        name: this.name,
        position: { x: Math.round(this.x), y: Math.round(this.y), zoneId: this.zoneId, facing: this.facing },
        stage: this.biology.stage,
        alive: this.biology.alive,
        emotion: this.biology.lastEmotion,
        animation: this.currentAnimation,
        selectedDecision: { id: this.currentAction, code: ACTION_CODES[this.currentAction] },
        competingMotivations: sortedMotivations,
        biology: this.biology.toJSON(),
        brain: this.brain.getDiagnostics(),
        learning: this.learner.toJSON(),
        preferences: this.memory.getFavoritePreferences(6),
        knownResources: Object.values(this.memory.spatial.resources),
        knownDangers: Object.values(this.memory.spatial.dangers),
        knownTransports: Object.values(this.memory.spatial.transports),
        socialBonds: Object.values(this.memory.social),
        playerRelation: Object.assign({}, this.memory.longTerm.player),
        vocabulary: this.language.getKnownVocabulary(0.25),
        lastUtterance: this.language.lastUtterance,
        genome: this.genome.toJSON(),
        stats: this.stats
      };
    }

    toJSON() {
      return {
        id: this.id,
        name: this.name,
        seed: this.seed,
        rngState: this.rng.getState ? this.rng.getState() : this.seed,
        frozen: this.frozen,
        x: Math.round(this.x * 10) / 10,
        y: Math.round(this.y * 10) / 10,
        facing: this.facing,
        zoneId: this.zoneId,
        currentAction: this.currentAction,
        genome: this.genome.toJSON(),
        biology: this.biology.toJSON(),
        brain: this.brain.toJSON(),
        learner: this.learner.toJSON(),
        memory: this.memory.toJSON(),
        language: this.language.toJSON(),
        stats: this.stats
      };
    }

    loadJSON(data) {
      if (!data) return;
      if (data.id) this.id = data.id;
      if (data.name) this.name = data.name;
      if (typeof data.seed === 'number') this.seed = data.seed;
      if (typeof data.rngState === 'number' && this.rng.setState) this.rng.setState(data.rngState);
      if (typeof data.frozen === 'boolean') this.setFrozen(data.frozen);
      if (typeof data.x === 'number') this.x = data.x;
      if (typeof data.y === 'number') this.y = data.y;
      if (typeof data.facing === 'number') this.facing = data.facing;
      if (data.zoneId) this.zoneId = data.zoneId;
      if (typeof data.currentAction === 'number') this.currentAction = data.currentAction;
      if (data.genome) this.genome = GeneticsMod.Genome.fromJSON(data.genome);
      if (data.biology) this.biology.loadJSON(data.biology);
      if (data.brain) this.brain.loadJSON(data.brain);
      if (data.learner) this.learner.loadJSON(data.learner);
      if (data.memory) this.memory.loadJSON(data.memory);
      if (data.language) this.language.loadJSON(data.language);
      if (data.stats) this.stats = Object.assign({}, this.stats, data.stats);
      this._lastBioSnap = this.biology.snapshot();
    }
  }

  return { CreatureAI, ACTION_CODES, ACTION_ANIMATIONS };
});
