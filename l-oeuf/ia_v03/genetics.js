/**
 * L'Œuf IA v0.3 — genetics.js
 * Génome numérique diploïde (18 gènes), recombinaison, mutations bornées,
 * et neuroévolution des biais initiaux avec garde-fou de viabilité.
 * Sépare strictement l'héritage génétique de l'apprentissage culturel (souvenirs).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LOeufIA = root.LOeufIA || {};
    root.LOeufIA.Genetics = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * PRNG déterministe rapide (Mulberry32) pour reproductibilité des graines.
   */
  function createRNG(seed) {
    let a = (seed >>> 0) || 0x6d2b79f5;
    function next() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    next.gaussian = function () {
      let u = 0;
      let v = 0;
      while (u === 0) u = next();
      while (v === 0) v = next();
      return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    };
    next.range = function (min, max) {
      return min + next() * (max - min);
    };
    next.int = function (min, maxInclusive) {
      return Math.floor(min + next() * (maxInclusive - min + 1));
    };
    next.getState = function () { return a >>> 0; };
    next.setState = function (s) { a = (s >>> 0); };
    return next;
  }

  const DEFAULT_SCHEMA = {
    genes: {
      curiosity:         { min: 0.05, max: 0.98, default: 0.55, mutationSigma: 0.08 },
      sociability:       { min: 0.05, max: 0.98, default: 0.55, mutationSigma: 0.08 },
      aggressiveness:    { min: 0.02, max: 0.95, default: 0.25, mutationSigma: 0.07 },
      caution:           { min: 0.05, max: 0.98, default: 0.50, mutationSigma: 0.08 },
      courage:           { min: 0.05, max: 0.98, default: 0.50, mutationSigma: 0.08 },
      playfulness:       { min: 0.05, max: 0.98, default: 0.55, mutationSigma: 0.08 },
      metabolism:        { min: 0.50, max: 1.60, default: 1.00, mutationSigma: 0.08 },
      thermosensitivity: { min: 0.05, max: 0.98, default: 0.50, mutationSigma: 0.08 },
      endurance:         { min: 0.20, max: 0.98, default: 0.60, mutationSigma: 0.07 },
      memoryCapacity:    { min: 0.20, max: 0.98, default: 0.60, mutationSigma: 0.07 },
      learningRate:      { min: 0.20, max: 0.98, default: 0.60, mutationSigma: 0.07 },
      neuralPlasticity:  { min: 0.15, max: 0.98, default: 0.60, mutationSigma: 0.08 },
      rewardSensitivity: { min: 0.20, max: 0.98, default: 0.60, mutationSigma: 0.07 },
      exploration:       { min: 0.05, max: 0.98, default: 0.55, mutationSigma: 0.08 },
      attachment:        { min: 0.05, max: 0.98, default: 0.55, mutationSigma: 0.08 },
      morphology:        { min: 0.00, max: 1.00, default: 0.50, mutationSigma: 0.09 },
      colorHue:          { min: 0.00, max: 1.00, default: 0.33, mutationSigma: 0.09 },
      longevity:         { min: 0.40, max: 1.50, default: 1.00, mutationSigma: 0.08 }
    },
    reproduction: {
      mutationRatePerGene: 0.35,
      crossoverRate: 0.50,
      neuroEvolution: {
        priorVectorLength: 24,
        priorMutationRate: 0.25,
        priorMutationSigma: 0.05,
        priorClip: 0.80,
        viabilityAnchorWeight: 0.15
      }
    }
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  /**
   * Vecteur de biais d'actions innés viables (ancre évolutive douce empêchant
   * la dégénérescence catastrophique tout en laissant place à la diversité).
   */
  const VIABLE_PRIOR_ANCHOR = [
    0.05, 0.12, 0.15, 0.20, 0.28, 0.18, 0.25, 0.12,
    0.18, 0.14, 0.10, 0.08, 0.08, 0.08, 0.10, 0.08,
    0.12, 0.12, 0.12, 0.10, 0.02, 0.18, 0.10, 0.08
  ];

  class Genome {
    constructor(opts) {
      const cfg = opts || {};
      this.schema = cfg.schema || DEFAULT_SCHEMA;
      this.generation = cfg.generation || 1;
      this.parentIds = Array.isArray(cfg.parentIds) ? cfg.parentIds.slice() : [];
      this.loci = {};
      this.expressed = {};
      const rng = cfg.rng || createRNG(cfg.seed || 42);

      const geneDefs = this.schema.genes;
      const overrides = cfg.genes || {};

      for (const name of Object.keys(geneDefs)) {
        const def = geneDefs[name];
        if (cfg.loci && cfg.loci[name]) {
          const loc = cfg.loci[name];
          this.loci[name] = {
            a: clamp(loc.a, def.min, def.max),
            b: clamp(loc.b, def.min, def.max),
            dom: clamp(loc.dom !== undefined ? loc.dom : 0.5, 0.15, 0.85)
          };
        } else if (overrides[name] !== undefined) {
          const val = clamp(overrides[name], def.min, def.max);
          this.loci[name] = { a: val, b: val, dom: 0.5 };
        } else {
          const spread = def.mutationSigma * 1.4;
          const a = clamp(def.default + rng.gaussian() * spread, def.min, def.max);
          const b = clamp(def.default + rng.gaussian() * spread, def.min, def.max);
          this.loci[name] = { a, b, dom: clamp(0.5 + rng.gaussian() * 0.12, 0.2, 0.8) };
        }
        this.expressed[name] = this._expressLocus(this.loci[name], def);
      }

      const ne = this.schema.reproduction.neuroEvolution;
      const pLen = ne.priorVectorLength;
      if (Array.isArray(cfg.neuralPriors) && cfg.neuralPriors.length === pLen) {
        this.neuralPriors = cfg.neuralPriors.map((v) => clamp(v, -ne.priorClip, ne.priorClip));
      } else {
        this.neuralPriors = new Array(pLen);
        for (let i = 0; i < pLen; i++) {
          const anchor = VIABLE_PRIOR_ANCHOR[i] || 0;
          this.neuralPriors[i] = clamp(anchor + rng.gaussian() * 0.08, -ne.priorClip, ne.priorClip);
        }
      }
    }

    _expressLocus(loc, def) {
      const high = Math.max(loc.a, loc.b);
      const low = Math.min(loc.a, loc.b);
      const val = low + (high - low) * loc.dom;
      return clamp(val, def.min, def.max);
    }

    get(geneName) {
      if (this.expressed[geneName] !== undefined) return this.expressed[geneName];
      const def = this.schema.genes[geneName];
      return def ? def.default : 0.5;
    }

    clone(overrides) {
      const copiedLoci = {};
      for (const k of Object.keys(this.loci)) {
        copiedLoci[k] = { a: this.loci[k].a, b: this.loci[k].b, dom: this.loci[k].dom };
      }
      return new Genome({
        schema: this.schema,
        generation: this.generation,
        parentIds: this.parentIds.slice(),
        loci: copiedLoci,
        neuralPriors: this.neuralPriors.slice(),
        genes: overrides
      });
    }

    /**
     * Reproduit deux génomes parentaux avec recombinaison méiotique, mutations
     * bornées et neuroévolution stabilisée (aucune copie de mémoire culturelle).
     */
    static reproduce(genomeA, genomeB, opts) {
      const cfg = opts || {};
      const rng = cfg.rng || createRNG(cfg.seed || 1337);
      const schema = genomeA.schema || DEFAULT_SCHEMA;
      const repro = schema.reproduction;
      const ne = repro.neuroEvolution;
      const newLoci = {};

      for (const name of Object.keys(schema.genes)) {
        const def = schema.genes[name];
        const locA = genomeA.loci[name];
        const locB = genomeB.loci[name];

        // Un allèle tiré de chaque parent
        let alleleFromA = rng() < 0.5 ? locA.a : locA.b;
        let alleleFromB = rng() < 0.5 ? locB.a : locB.b;

        // Mutation bornée
        if (rng() < repro.mutationRatePerGene) {
          alleleFromA = clamp(alleleFromA + rng.gaussian() * def.mutationSigma, def.min, def.max);
        }
        if (rng() < repro.mutationRatePerGene) {
          alleleFromB = clamp(alleleFromB + rng.gaussian() * def.mutationSigma, def.min, def.max);
        }

        // Biais épigénétique léger optionnel lié à l'environnement d'incubation (température)
        if (cfg.incubationTempBias && name === 'thermosensitivity') {
          alleleFromA = clamp(alleleFromA + cfg.incubationTempBias * 0.08, def.min, def.max);
        }

        const dom = clamp((locA.dom + locB.dom) * 0.5 + rng.gaussian() * 0.05, 0.2, 0.8);
        newLoci[name] = { a: alleleFromA, b: alleleFromB, dom };
      }

      // Neuroévolution des biais d'actions initiaux avec ancre de viabilité anti-dégénérescence
      const priors = new Array(ne.priorVectorLength);
      for (let i = 0; i < ne.priorVectorLength; i++) {
        let base = rng() < repro.crossoverRate ? genomeA.neuralPriors[i] : genomeB.neuralPriors[i];
        // Légère dérive vers la moyenne parentale + ancre viable
        base = base * 0.85 + ((genomeA.neuralPriors[i] + genomeB.neuralPriors[i]) * 0.5) * 0.15;
        if (rng() < ne.priorMutationRate) {
          base += rng.gaussian() * ne.priorMutationSigma;
        }
        const anchor = VIABLE_PRIOR_ANCHOR[i] || 0;
        base = base * (1 - ne.viabilityAnchorWeight) + anchor * ne.viabilityAnchorWeight;
        priors[i] = clamp(base, -ne.priorClip, ne.priorClip);
      }

      return new Genome({
        schema,
        generation: Math.max(genomeA.generation, genomeB.generation) + 1,
        parentIds: [cfg.parentAId || 'parentA', cfg.parentBId || 'parentB'],
        loci: newLoci,
        neuralPriors: priors,
        rng
      });
    }

    /**
     * Vérifie qu'un génome est viable (aucun NaN, bornes respectées).
     */
    isViable() {
      for (const name of Object.keys(this.schema.genes)) {
        const def = this.schema.genes[name];
        const v = this.expressed[name];
        if (!Number.isFinite(v) || v < def.min - 1e-6 || v > def.max + 1e-6) return false;
      }
      for (let i = 0; i < this.neuralPriors.length; i++) {
        if (!Number.isFinite(this.neuralPriors[i])) return false;
      }
      return true;
    }

    toJSON() {
      const round3 = (n) => Math.round(n * 1000) / 1000;
      const lociOut = {};
      for (const k of Object.keys(this.loci)) {
        lociOut[k] = {
          a: round3(this.loci[k].a),
          b: round3(this.loci[k].b),
          dom: round3(this.loci[k].dom)
        };
      }
      return {
        generation: this.generation,
        parentIds: this.parentIds,
        loci: lociOut,
        neuralPriors: this.neuralPriors.map(round3)
      };
    }

    static fromJSON(data, schema) {
      return new Genome({
        schema: schema || DEFAULT_SCHEMA,
        generation: data.generation || 1,
        parentIds: data.parentIds || [],
        loci: data.loci,
        neuralPriors: data.neuralPriors
      });
    }
  }

  return {
    createRNG,
    DEFAULT_SCHEMA,
    VIABLE_PRIOR_ANCHOR,
    Genome
  };
});
