/**
 * L'Œuf IA v0.3 — memory.js
 * Mémoire individuelle persistante à 5 sous-systèmes bornés :
 *  1. Mémoire à court terme (STM : événements récents, perceptions actives)
 *  2. Mémoire associative (objet/lieu/action -> conséquence attendue & confiance)
 *  3. Mémoire spatiale (zones visitées, ressources, transports, dangers, invalidation si déplacé)
 *  4. Mémoire sociale (reconnaissance individuelle, confiance, affinité, compétences observées)
 *  5. Mémoire à long terme (LTM : préférences consolidées, habitudes, relation joueur)
 * Inclut consolidation périodique et oubli sélectif.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LOeufIA = root.LOeufIA || {};
    root.LOeufIA.Memory = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  class CreatureMemory {
    constructor(genome, opts) {
      const cfg = opts || {};
      this.genome = genome;
      this.frozen = Boolean(cfg.frozen);

      const capGene = genome && typeof genome.get === 'function' ? genome.get('memoryCapacity') : 0.6;
      this.maxSTM = 16;
      this.maxAssociative = Math.round(48 + capGene * 80); // 64..126 entrées
      this.maxLTM = Math.round(20 + capGene * 40);         // 28..59 épisodes/préférences

      // 1. Court terme
      this.shortTerm = []; // [{ tick, type, zoneId, targetId, actionId, reward }]

      // 2. Associative : key = "zoneId|targetType|actionId" -> { value, confidence, count, lastTick }
      this.associative = {};

      // 3. Spatiale : découverte progressive (un nouveau-né ne connaît rien)
      this.spatial = {
        visitedZones: {},     // zoneId -> { visits, valence, lastTick, dangerLevel }
        resources: {},        // key ("food:jardin:pommier") -> { kind, zoneId, objectId, x, y, confidence, value, lastTick }
        transports: {},       // transportId -> { id, type, knownUsages, successRate, fromY, toY, x, lastTick }
        dangers: {}           // key -> { zoneId, objectId, x, y, severity, lastTick }
      };

      // 4. Sociale : peerId -> { peerId, familiarity, trust, affinity, lastTick, playCount, conflictCount, observedTags }
      this.social = {};

      // 5. Long terme : préférences acquises + épisodes marquants + relation joueur
      this.longTerm = {
        preferences: {},      // objectOrSectorKey -> score [-1, 1]
        episodes: [],         // [{ tick, summary, valence, zoneId, targetId }]
        player: {
          trust: 0.15,        // [-1, 1]
          attachment: 0.10,   // [0, 1]
          cares: 0,
          pets: 0,
          scolds: 0,
          feeds: 0,
          plays: 0,
          wordsTaught: 0,
          rescues: 0,
          lastInteractionTick: 0
        }
      };

      if (cfg.state) {
        this.loadJSON(cfg.state);
      }
    }

    // --- 1. MÉMOIRE À COURT TERME ---
    pushShortTerm(event) {
      if (this.frozen) return;
      this.shortTerm.push({
        tick: event.tick || 0,
        type: event.type || 'action',
        zoneId: event.zoneId || null,
        targetId: event.targetId || null,
        actionId: event.actionId !== undefined ? event.actionId : -1,
        reward: event.reward || 0
      });
      if (this.shortTerm.length > this.maxSTM) {
        this.shortTerm.shift();
      }
    }

    // --- 2. MÉMOIRE ASSOCIATIVE ---
    recordAssociation(zoneId, targetKey, actionId, reward, tick, alphaOverride) {
      if (this.frozen) return;
      const key = `${zoneId || '*'}|${targetKey || '*'}|${actionId}`;
      let entry = this.associative[key];
      const alpha = alphaOverride !== undefined ? alphaOverride : 0.35;
      if (!entry) {
        entry = { value: reward, confidence: 0.25, count: 1, lastTick: tick || 0 };
        this.associative[key] = entry;
      } else {
        entry.value = clamp(entry.value + alpha * (reward - entry.value), -2.0, 2.0);
        entry.confidence = clamp(entry.confidence + 0.15, 0, 1);
        entry.count++;
        entry.lastTick = tick || 0;
      }

      // Mise à jour de préférence long terme si objet ou secteur notable
      if (targetKey && targetKey !== '*') {
        const prevPref = this.longTerm.preferences[targetKey] || 0;
        this.longTerm.preferences[targetKey] = clamp(prevPref * 0.88 + reward * 0.22, -1.0, 1.0);
      }

      // Épisode marquant en LTM si très positif ou très négatif
      if (Math.abs(reward) >= 0.75) {
        this.longTerm.episodes.push({
          tick: tick || 0,
          zoneId: zoneId || 'unknown',
          targetId: targetKey || 'none',
          valence: Math.round(reward * 100) / 100
        });
        if (this.longTerm.episodes.length > this.maxLTM) {
          this.longTerm.episodes.shift();
        }
      }
    }

    getAssociation(zoneId, targetKey, actionId) {
      const exact = this.associative[`${zoneId || '*'}|${targetKey || '*'}|${actionId}`];
      if (exact) return exact;
      const generic = this.associative[`${zoneId || '*'}|*|${actionId}`];
      return generic || null;
    }

    /**
     * Calcule un vecteur de biais léger (24 actions) issu des associations connues
     * dans la zone courante (guide le réseau sans le court-circuiter).
     */
    getActionBiases(zoneId, visibleTargets, numActions) {
      const bias = new Float32Array(numActions || 24);
      const targets = visibleTargets && visibleTargets.length ? visibleTargets : ['*'];
      for (let a = 0; a < bias.length; a++) {
        let acc = 0;
        let weightSum = 0;
        for (let t = 0; t < targets.length; t++) {
          const assoc = this.getAssociation(zoneId, targets[t], a);
          if (assoc) {
            acc += assoc.value * assoc.confidence;
            weightSum += assoc.confidence;
          }
        }
        if (weightSum > 0) {
          bias[a] = clamp((acc / weightSum) * 0.75, -1.5, 1.5);
        }
      }
      return bias;
    }

    // --- 3. MÉMOIRE SPATIALE ---
    recordZoneVisit(zoneId, valenceDelta, tick) {
      if (this.frozen || !zoneId) return;
      let z = this.spatial.visitedZones[zoneId];
      if (!z) {
        z = { visits: 1, valence: clamp(valenceDelta || 0, -1, 1), lastTick: tick || 0, dangerLevel: 0 };
        this.spatial.visitedZones[zoneId] = z;
      } else {
        z.visits++;
        z.valence = clamp(z.valence * 0.90 + (valenceDelta || 0) * 0.25, -1, 1);
        z.lastTick = tick || 0;
      }
    }

    getZoneStats(zoneId) {
      const z = this.spatial.visitedZones[zoneId];
      if (!z) return { familiarity: 0, valence: 0, dangerLevel: 0 };
      return {
        familiarity: clamp(Math.log1p(z.visits) / 3.5, 0, 1),
        valence: z.valence,
        dangerLevel: z.dangerLevel || 0
      };
    }

    rememberResource(kind, zoneId, objectId, x, y, value, tick) {
      if (this.frozen) return;
      const key = `${kind}:${objectId}`;
      const prev = this.spatial.resources[key];
      if (!prev) {
        this.spatial.resources[key] = {
          kind, zoneId, objectId, x, y,
          confidence: 0.60,
          value: clamp(value || 0.7, 0, 1.5),
          lastTick: tick || 0
        };
      } else {
        prev.zoneId = zoneId;
        prev.x = x;
        prev.y = y;
        prev.confidence = clamp(prev.confidence + 0.25, 0, 1);
        prev.value = clamp(prev.value * 0.7 + (value || 0.7) * 0.3, 0, 1.5);
        prev.lastTick = tick || 0;
      }
    }

    /**
     * Invalide une ressource si la créature arrive à l'emplacement mémorisé
     * et constate que la nourriture/source a été déplacée ou épuisée.
     */
    markResourceAbsent(kind, objectId, x, y, tick) {
      if (this.frozen) return;
      const keys = Object.keys(this.spatial.resources);
      for (let i = 0; i < keys.length; i++) {
        const r = this.spatial.resources[keys[i]];
        if (r.kind !== kind) continue;
        const matchObj = objectId && r.objectId === objectId;
        const matchPos = (x !== undefined && y !== undefined) &&
          Math.abs(r.x - x) < 260 && Math.abs(r.y - y) < 120;
        if (matchObj || matchPos) {
          r.confidence = clamp(r.confidence - 0.80, 0, 1);
          r.value = clamp(r.value * 0.3, 0, 1.5);
          r.lastTick = tick || 0;
          if (r.confidence <= 0.25) {
            delete this.spatial.resources[keys[i]];
          }
        }
      }
    }

    findBestResource(kind, currentX, currentY) {
      let best = null;
      let bestScore = -1e9;
      for (const k of Object.keys(this.spatial.resources)) {
        const r = this.spatial.resources[k];
        if (r.kind !== kind || r.confidence < 0.18) continue;
        const dist = Math.hypot((r.x || 0) - (currentX || 0), ((r.y || 0) - (currentY || 0)) * 2.5);
        const pref = this.longTerm.preferences[r.objectId] || 0;
        const zoneDanger = this.getZoneStats(r.zoneId).dangerLevel;
        const score = r.confidence * 1.4 + r.value + pref * 0.8 - zoneDanger * 1.8 - dist / 9000;
        if (score > bestScore) {
          bestScore = score;
          best = r;
        }
      }
      return best;
    }

    rememberTransport(id, type, x, fromY, toY, success, tick) {
      if (this.frozen) return;
      let tr = this.spatial.transports[id];
      if (!tr) {
        tr = { id, type, x, fromY, toY, knownUsages: 1, successRate: success ? 0.75 : 0.25, lastTick: tick || 0 };
        this.spatial.transports[id] = tr;
      } else {
        tr.knownUsages++;
        tr.successRate = clamp(tr.successRate * 0.75 + (success ? 1.0 : 0.0) * 0.25, 0, 1);
        tr.lastTick = tick || 0;
      }
    }

    knowsTransport(id) {
      const tr = this.spatial.transports[id];
      return Boolean(tr && tr.knownUsages > 0 && tr.successRate >= 0.30);
    }

    rememberDanger(zoneId, objectId, x, y, severity, tick) {
      if (this.frozen) return;
      const key = `${zoneId}:${objectId || 'hazard'}`;
      const prev = this.spatial.dangers[key];
      const sev = clamp(severity || 0.7, 0.1, 1.0);
      if (!prev) {
        this.spatial.dangers[key] = { zoneId, objectId, x, y, severity: sev, count: 1, lastTick: tick || 0 };
      } else {
        prev.severity = clamp(prev.severity * 0.6 + sev * 0.4 + 0.12, 0.1, 1.0);
        prev.count++;
        prev.x = x;
        prev.y = y;
        prev.lastTick = tick || 0;
      }
      if (!this.spatial.visitedZones[zoneId]) {
        this.spatial.visitedZones[zoneId] = { visits: 1, valence: -0.6, lastTick: tick || 0, dangerLevel: sev };
      } else {
        const z = this.spatial.visitedZones[zoneId];
        z.dangerLevel = clamp(Math.max(z.dangerLevel || 0, sev), 0, 1);
        z.valence = clamp(z.valence - 0.35, -1, 1);
      }
    }

    getDangerNear(x, y, radius) {
      const rad = radius || 320;
      let maxSev = 0;
      for (const k of Object.keys(this.spatial.dangers)) {
        const d = this.spatial.dangers[k];
        const dist = Math.hypot((d.x || 0) - x, ((d.y || 0) - y) * 2.0);
        if (dist <= rad && d.severity > maxSev) {
          maxSev = d.severity;
        }
      }
      return maxSev;
    }

    // --- 4. MÉMOIRE SOCIALE ---
    recordPeerInteraction(peerId, outcomeDelta, tag, tick) {
      if (this.frozen || !peerId) return;
      let p = this.social[peerId];
      if (!p) {
        p = {
          peerId,
          familiarity: 0.20,
          trust: clamp(outcomeDelta * 0.5, -1, 1),
          affinity: clamp(outcomeDelta * 0.6, -1, 1),
          playCount: 0,
          conflictCount: 0,
          observedTags: [],
          lastTick: tick || 0
        };
        this.social[peerId] = p;
      } else {
        p.familiarity = clamp(p.familiarity + 0.12, 0, 1);
        p.trust = clamp(p.trust + outcomeDelta * 0.32, -1, 1);
        p.affinity = clamp(p.affinity + outcomeDelta * 0.38, -1, 1);
        p.lastTick = tick || 0;
      }
      if (tag === 'play') p.playCount++;
      if (tag === 'conflict') p.conflictCount++;
      if (tag && p.observedTags.indexOf(tag) === -1) {
        p.observedTags.push(tag);
        if (p.observedTags.length > 8) p.observedTags.shift();
      }
    }

    getPeerBond(peerId) {
      return this.social[peerId] || { peerId, familiarity: 0, trust: 0, affinity: 0, playCount: 0, conflictCount: 0 };
    }

    // --- 5. RELATION JOUEUR ---
    recordPlayerEvent(kind, tick) {
      if (this.frozen) return;
      const pl = this.longTerm.player;
      pl.lastInteractionTick = tick || 0;
      if (kind === 'pet') {
        pl.pets++;
        pl.trust = clamp(pl.trust + 0.10, -1, 1);
        pl.attachment = clamp(pl.attachment + 0.08, 0, 1);
      } else if (kind === 'feed') {
        pl.feeds++;
        pl.cares++;
        pl.trust = clamp(pl.trust + 0.14, -1, 1);
        pl.attachment = clamp(pl.attachment + 0.10, 0, 1);
      } else if (kind === 'play') {
        pl.plays++;
        pl.trust = clamp(pl.trust + 0.08, -1, 1);
        pl.attachment = clamp(pl.attachment + 0.07, 0, 1);
      } else if (kind === 'rescue') {
        pl.rescues++;
        pl.cares++;
        pl.trust = clamp(pl.trust + 0.22, -1, 1);
        pl.attachment = clamp(pl.attachment + 0.15, 0, 1);
      } else if (kind === 'word') {
        pl.wordsTaught++;
        pl.trust = clamp(pl.trust + 0.04, -1, 1);
      } else if (kind === 'scold') {
        pl.scolds++;
        pl.trust = clamp(pl.trust - 0.18, -1, 1);
        pl.attachment = clamp(pl.attachment - 0.05, 0, 1);
      }
    }

    /**
     * Consolidation périodique (renforcée pendant le sommeil / mélatonine)
     * et oubli progressif des souvenirs associatifs peu utilisés.
     */
    consolidate(currentTick, isSleeping) {
      if (this.frozen) return;
      const decayRate = isSleeping ? 0.015 : 0.035;
      const keys = Object.keys(this.associative);

      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const e = this.associative[k];
        const age = Math.max(0, (currentTick || 0) - (e.lastTick || 0));
        if (age > 120) {
          e.confidence = clamp(e.confidence - decayRate, 0, 1);
          if (e.confidence < 0.08 && Math.abs(e.value) < 0.35) {
            delete this.associative[k];
          }
        }
      }

      // Élagage si au-dessus de la capacité génétique
      const remaining = Object.keys(this.associative);
      if (remaining.length > this.maxAssociative) {
        remaining.sort((a, b) => {
          const ea = this.associative[a];
          const eb = this.associative[b];
          const sa = Math.abs(ea.value) * ea.confidence + ea.count * 0.05;
          const sb = Math.abs(eb.value) * eb.confidence + eb.count * 0.05;
          return sa - sb;
        });
        const toDrop = remaining.length - this.maxAssociative;
        for (let i = 0; i < toDrop; i++) {
          delete this.associative[remaining[i]];
        }
      }

      // Oubli très lent des dangers anciens non réobservés
      for (const dk of Object.keys(this.spatial.dangers)) {
        const d = this.spatial.dangers[dk];
        if ((currentTick || 0) - d.lastTick > 1500) {
          d.severity = clamp(d.severity - 0.05, 0, 1);
          if (d.severity < 0.10) delete this.spatial.dangers[dk];
        }
      }
    }

    getFavoritePreferences(limit) {
      const entries = Object.keys(this.longTerm.preferences).map((k) => ({
        key: k,
        score: Math.round(this.longTerm.preferences[k] * 1000) / 1000
      }));
      entries.sort((a, b) => b.score - a.score);
      return entries.slice(0, limit || 5);
    }

    toJSON() {
      return {
        frozen: this.frozen,
        shortTerm: this.shortTerm.slice(-8),
        associative: this.associative,
        spatial: this.spatial,
        social: this.social,
        longTerm: this.longTerm
      };
    }

    loadJSON(data) {
      if (!data) return;
      if (typeof data.frozen === 'boolean') this.frozen = data.frozen;
      if (Array.isArray(data.shortTerm)) this.shortTerm = data.shortTerm.slice(-this.maxSTM);
      if (data.associative) this.associative = JSON.parse(JSON.stringify(data.associative));
      if (data.spatial) this.spatial = JSON.parse(JSON.stringify(data.spatial));
      if (data.social) this.social = JSON.parse(JSON.stringify(data.social));
      if (data.longTerm) this.longTerm = JSON.parse(JSON.stringify(data.longTerm));
    }
  }

  return { CreatureMemory };
});
