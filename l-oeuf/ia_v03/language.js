/**
 * L'Œuf IA v0.3 — language.js
 * Système de langage associatif local inspiré de Creatures (FR / EN).
 * Matrice associative mot <-> concept apprise par exposition en contexte,
 * incluant erreurs précoces, confusions contextuelles, désambiguïsation et
 * production d'énoncés courts reflétant l'état et l'intention réels.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LOeufIA = root.LOeufIA || {};
    root.LOeufIA.Language = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function normalizeWord(w) {
    return String(w || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9_-]/g, '')
      .trim();
  }

  const DEFAULT_CONCEPTS = [
    { id: 'self',       fr: ['moi'],             en: ['me'] },
    { id: 'want',       fr: ['veux'],            en: ['want'] },
    { id: 'eat',        fr: ['manger'],          en: ['eat'] },
    { id: 'drink',      fr: ['boire'],           en: ['drink'] },
    { id: 'sleep',      fr: ['dormir'],          en: ['sleep'] },
    { id: 'play',       fr: ['jouer'],           en: ['play'] },
    { id: 'come',       fr: ['venir'],           en: ['come'] },
    { id: 'go',         fr: ['partir'],          en: ['go'] },
    { id: 'friend',     fr: ['ami'],             en: ['friend'] },
    { id: 'food',       fr: ['nourriture', 'pomme'], en: ['food', 'apple'] },
    { id: 'water',      fr: ['eau'],             en: ['water'] },
    { id: 'ball',       fr: ['ballon'],          en: ['ball'] },
    { id: 'elevator',   fr: ['ascenseur'],       en: ['elevator'] },
    { id: 'fish',       fr: ['poisson'],         en: ['fish'] },
    { id: 'machine',    fr: ['machine'],         en: ['machine'] },
    { id: 'garden',     fr: ['jardin'],          en: ['garden'] },
    { id: 'nest',       fr: ['nid'],             en: ['nest'] },
    { id: 'mine',       fr: ['mine'],            en: ['mine'] },
    { id: 'hungry',     fr: ['faim'],            en: ['hungry'] },
    { id: 'thirsty',    fr: ['soif'],            en: ['thirsty'] },
    { id: 'tired',      fr: ['fatigue'],         en: ['tired'] },
    { id: 'scared',     fr: ['peur'],            en: ['scared'] },
    { id: 'happy',      fr: ['content'],         en: ['happy'] },
    { id: 'cold',       fr: ['froid'],           en: ['cold'] },
    { id: 'hot',        fr: ['chaud'],           en: ['hot'] }
  ];

  class AssociativeLanguage {
    constructor(genome, opts) {
      const cfg = opts || {};
      this.genome = genome;
      this.frozen = Boolean(cfg.frozen);
      this.lang = cfg.lang || 'fr';
      this.vocabDef = cfg.vocabDef || DEFAULT_CONCEPTS;

      // Matrice associative : word -> { conceptId: strength [0..1] }
      this.wordToConcept = {};
      // Historique d'exposition par mot : word -> count
      this.exposureCount = {};
      this.lastUtterance = '';
      this.lastHeard = null;

      if (cfg.state) {
        this.loadJSON(cfg.state);
      }
    }

    _lr() {
      const g = this.genome && typeof this.genome.get === 'function' ? this.genome.get('learningRate') : 0.6;
      return 0.30 + g * 0.28; // 0.35..0.58 (apprentissage naturel en 3-4 expositions)
    }

    /**
     * Enseigne un mot ou une courte phrase dans un contexte actif (liste de concepts perçus).
     * L'apprentissage Hebbien renforce les concepts co-présents et affaiblit doucement
     * les associations concurrentes absentes (désambiguïsation progressive).
     */
    teach(rawText, activeConcepts, opts) {
      if (this.frozen) return { learned: false, words: [] };
      const cfg = opts || {};
      const rng = cfg.rng || Math.random;
      const tokens = String(rawText || '').split(/\s+/).map(normalizeWord).filter(Boolean);
      const concepts = Array.isArray(activeConcepts) ? activeConcepts.filter(Boolean) : [];
      if (tokens.length === 0 || concepts.length === 0) return { learned: false, words: [] };

      const lr = this._lr();
      const updatedWords = [];

      for (let t = 0; t < tokens.length; t++) {
        const w = tokens[t];
        if (!this.wordToConcept[w]) this.wordToConcept[w] = {};
        const map = this.wordToConcept[w];
        this.exposureCount[w] = (this.exposureCount[w] || 0) + 1;

        // 1. Renforcement des concepts présents (plus précis si moins de concepts ambigus)
        const share = 1.0 / Math.sqrt(concepts.length);
        for (let c = 0; c < concepts.length; c++) {
          const cid = concepts[c];
          const prev = map[cid] || 0;
          // Bruit réaliste d'apprentissage précoce
          const noise = (rng() - 0.45) * 0.06;
          map[cid] = clamp(prev + lr * share * (1.0 - prev) + noise, 0.01, 1.0);
        }

        // 2. Compétition / désambiguïsation : affaiblit les anciens concepts non présents
        for (const existingCid of Object.keys(map)) {
          if (concepts.indexOf(existingCid) === -1) {
            map[existingCid] = clamp(map[existingCid] * (1.0 - lr * 0.45), 0, 1);
            if (map[existingCid] < 0.03) delete map[existingCid];
          }
        }

        updatedWords.push(w);
      }

      return { learned: true, words: updatedWords };
    }

    /**
     * Comprend un mot ou une phrase entendue : retourne les concepts activés
     * avec leur niveau de confiance (peut produire une confusion si mal appris).
     */
    comprehend(rawText) {
      const tokens = String(rawText || '').split(/\s+/).map(normalizeWord).filter(Boolean);
      const conceptScores = {};
      const unknownWords = [];

      for (let i = 0; i < tokens.length; i++) {
        const w = tokens[i];
        const map = this.wordToConcept[w];
        if (!map) {
          unknownWords.push(w);
          continue;
        }
        for (const cid of Object.keys(map)) {
          const s = map[cid];
          conceptScores[cid] = Math.max(conceptScores[cid] || 0, s);
        }
      }

      const ranked = Object.keys(conceptScores)
        .map((cid) => ({ concept: cid, confidence: Math.round(conceptScores[cid] * 1000) / 1000 }))
        .sort((a, b) => b.confidence - a.confidence);

      this.lastHeard = { text: rawText, ranked, unknownWords };
      return this.lastHeard;
    }

    /**
     * Retourne le meilleur mot connu pour un concept donné (ou null si pas encore appris).
     */
    findWordForConcept(conceptId, minStrength, rng) {
      const threshold = minStrength !== undefined ? minStrength : 0.35;
      let bestWord = null;
      let bestScore = 0;
      const candidates = [];

      for (const w of Object.keys(this.wordToConcept)) {
        const s = this.wordToConcept[w][conceptId] || 0;
        if (s >= threshold) {
          candidates.push({ word: w, score: s });
          if (s > bestScore) {
            bestScore = s;
            bestWord = w;
          }
        }
      }

      if (!bestWord) return null;

      // Si le mot est encore fragile (< 0.65), possibilité de lapsus / approximation réaliste
      if (bestScore < 0.65 && candidates.length > 1 && rng && rng() < 0.25) {
        return candidates[Math.floor(rng() * candidates.length)].word;
      }
      return bestWord;
    }

    /**
     * Produit une courte expression ancrée dans l'état biologique et l'intention courante.
     * Exemples : "Moi faim.", "Veux jouer.", "Peur machine.", "Ami venir.", "Jardin manger."
     */
    produceUtterance(context, rng) {
      const ctx = context || {};
      const bio = ctx.bioState || {};
      const parts = [];

      // Déterminer le concept d'état ou d'intention prioritaire
      const conceptOrder = [];
      if (bio.pain > 0.35 || bio.stress > 0.65) {
        conceptOrder.push('scared');
        if (ctx.dangerConcept) conceptOrder.push(ctx.dangerConcept);
      } else if (bio.hunger > 0.60) {
        conceptOrder.push('self', 'hungry');
        if (ctx.targetPlaceConcept) conceptOrder.push(ctx.targetPlaceConcept);
        conceptOrder.push('eat');
      } else if (bio.thirst > 0.60) {
        conceptOrder.push('self', 'thirsty', 'drink');
      } else if (bio.fatigue > 0.70) {
        conceptOrder.push('self', 'tired', 'sleep');
      } else if (bio.playDrive > 0.58) {
        conceptOrder.push('want', 'play');
        if (ctx.targetObjectConcept) conceptOrder.push(ctx.targetObjectConcept);
      } else if (bio.loneliness > 0.55) {
        conceptOrder.push('friend', 'come');
      } else if (bio.bodyTemp < 0.32) {
        conceptOrder.push('self', 'cold');
      } else if (bio.bodyTemp > 0.68) {
        conceptOrder.push('self', 'hot');
      } else if (bio.pleasure > 0.60) {
        conceptOrder.push('self', 'happy');
      }

      for (let i = 0; i < conceptOrder.length && parts.length < 3; i++) {
        const w = this.findWordForConcept(conceptOrder[i], 0.32, rng);
        if (w && parts.indexOf(w) === -1) {
          parts.push(w);
        }
      }

      if (parts.length === 0) {
        // Babillage si aucun mot appris ne correspond encore
        const babbles = ['mrr...', 'piko?', 'krr...', 'mmh?'];
        const pick = babbles[Math.floor((rng ? rng() : Math.random()) * babbles.length)];
        this.lastUtterance = pick;
        return pick;
      }

      const sentence = parts.join(' ');
      const formatted = sentence.charAt(0).toUpperCase() + sentence.slice(1) + '.';
      this.lastUtterance = formatted;
      return formatted;
    }

    getKnownVocabulary(minStrength) {
      const thr = minStrength !== undefined ? minStrength : 0.30;
      const list = [];
      for (const w of Object.keys(this.wordToConcept)) {
        const map = this.wordToConcept[w];
        let bestC = null;
        let bestS = 0;
        for (const cid of Object.keys(map)) {
          if (map[cid] > bestS) {
            bestS = map[cid];
            bestC = cid;
          }
        }
        if (bestC && bestS >= thr) {
          list.push({ word: w, concept: bestC, strength: Math.round(bestS * 1000) / 1000, exposures: this.exposureCount[w] || 0 });
        }
      }
      list.sort((a, b) => b.strength - a.strength);
      return list;
    }

    toJSON() {
      const cleanW2C = {};
      for (const w of Object.keys(this.wordToConcept)) {
        cleanW2C[w] = {};
        for (const c of Object.keys(this.wordToConcept[w])) {
          cleanW2C[w][c] = Math.round(this.wordToConcept[w][c] * 1000) / 1000;
        }
      }
      return {
        frozen: this.frozen,
        lang: this.lang,
        wordToConcept: cleanW2C,
        exposureCount: this.exposureCount,
        lastUtterance: this.lastUtterance
      };
    }

    loadJSON(data) {
      if (!data) return;
      if (typeof data.frozen === 'boolean') this.frozen = data.frozen;
      if (typeof data.lang === 'string') this.lang = data.lang;
      if (data.wordToConcept) this.wordToConcept = JSON.parse(JSON.stringify(data.wordToConcept));
      if (data.exposureCount) this.exposureCount = Object.assign({}, data.exposureCount);
      if (typeof data.lastUtterance === 'string') this.lastUtterance = data.lastUtterance;
    }
  }

  return { AssociativeLanguage, normalizeWord, DEFAULT_CONCEPTS };
});
