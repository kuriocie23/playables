/**
 * L'Œuf IA v0.3 — social.js
 * Intelligence sociale : reconnaissance individuelle, affinités, entraide,
 * jeu à deux, défense de ressources, soin aux jeunes et véritable apprentissage
 * social par observation/imitation (sans copie magique des souvenirs).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LOeufIA = root.LOeufIA || {};
    root.LOeufIA.Social = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  class SocialSystem {
    constructor(opts) {
      const cfg = opts || {};
      this.sightRangePx = cfg.sightRangePx || 680;
      this.interactionRangePx = cfg.interactionRangePx || 240;
    }

    /**
     * Retourne les congénères visibles dans le même plan/secteur.
     */
    perceivePeers(creature, allCreatures) {
      const peers = [];
      for (let i = 0; i < allCreatures.length; i++) {
        const other = allCreatures[i];
        if (!other || other.id === creature.id || !other.biology.alive) continue;
        const dy = Math.abs(other.y - creature.y);
        const dx = Math.abs(other.x - creature.x);
        if (dy <= 140 && dx <= this.sightRangePx) {
          const bond = creature.memory.getPeerBond(other.id);
          peers.push({
            id: other.id,
            creature: other,
            dist: Math.hypot(dx, dy),
            trust: bond.trust,
            affinity: bond.affinity,
            familiarity: bond.familiarity,
            stage: other.biology.stage
          });
        }
      }
      peers.sort((a, b) => a.dist - b.dist);
      return peers;
    }

    /**
     * Interaction sociale directe entre deux créatures proches (jeu, réconfort, défense, soin).
     */
    interact(actor, target, mode, tick) {
      if (!actor || !target || actor.id === target.id) return { reward: 0, type: 'none' };

      const actorSoc = actor.genome.get('sociability');
      const actorAgg = actor.genome.get('aggressiveness');
      const targetAgg = target.genome.get('aggressiveness');
      const bond = actor.memory.getPeerBond(target.id);

      if (mode === 'play') {
        const mutualWillingness = (actorSoc + target.genome.get('playfulness')) * 0.5 + bond.affinity * 0.35;
        if (mutualWillingness >= 0.35 && target.biology.state.fatigue < 0.78) {
          actor.biology.applyEffect({ boredom: -0.22, loneliness: -0.28, pleasure: +0.20, oxytocin: +0.16, dopamine: +0.12 });
          target.biology.applyEffect({ boredom: -0.20, loneliness: -0.25, pleasure: +0.18, oxytocin: +0.16, dopamine: +0.10 });
          actor.memory.recordPeerInteraction(target.id, +0.45, 'play', tick);
          target.memory.recordPeerInteraction(actor.id, +0.45, 'play', tick);
          return { reward: 0.55, type: 'play_together' };
        }
        return { reward: -0.05, type: 'play_declined' };
      }

      if (mode === 'care') {
        // Un adulte réconforte / aide un jeune (ou un proche stressé)
        if (target.biology.stage === 'bebe' || target.biology.stage === 'jeune' || target.biology.state.stress > 0.5) {
          target.biology.applyEffect({ stress: -0.25, safety: +0.22, loneliness: -0.25, oxytocin: +0.22, attachment: +0.12 });
          actor.biology.applyEffect({ oxytocin: +0.18, pleasure: +0.14, loneliness: -0.15 });
          actor.memory.recordPeerInteraction(target.id, +0.50, 'care', tick);
          target.memory.recordPeerInteraction(actor.id, +0.60, 'cared_by', tick);
          return { reward: 0.60, type: 'care_offspring' };
        }
      }

      if (mode === 'defend') {
        if (actorAgg > 0.45 && bond.affinity < 0.25) {
          target.biology.applyEffect({ stress: +0.25, safety: -0.20, pain: +0.10, cortisol: +0.22 });
          actor.biology.applyEffect({ stress: +0.10, cortisol: +0.10 });
          actor.memory.recordPeerInteraction(target.id, -0.45, 'conflict', tick);
          target.memory.recordPeerInteraction(actor.id, -0.65, 'conflict', tick);
          return { reward: targetAgg > actorAgg ? -0.40 : 0.15, type: 'resource_conflict' };
        }
      }

      // Approche pacifique par défaut
      const compat = 0.25 + (actorSoc - Math.abs(actorAgg - targetAgg) * 0.4);
      actor.biology.applyEffect({ loneliness: -0.16, oxytocin: +0.08, safety: bond.trust > 0 ? +0.08 : 0 });
      target.biology.applyEffect({ loneliness: -0.14, oxytocin: +0.08 });
      actor.memory.recordPeerInteraction(target.id, clamp(compat * 0.4, -0.3, 0.45), 'greet', tick);
      target.memory.recordPeerInteraction(actor.id, clamp(compat * 0.4, -0.3, 0.45), 'greet', tick);
      return { reward: 0.25, type: 'social_greet' };
    }

    /**
     * VÉRITABLE APPRENTISSAGE SOCIAL PAR OBSERVATION / IMITATION :
     * Lorsqu'un démonstrateur (ex. adulte expérimenté) réalise une action réussie
     * sur un objet/ressource/transport, tout observateur à portée visuelle enregistre
     * un indice social (curiosité + léger biais associatif + localisation perçue)
     * qui l'incite à essayer lui-même. Aucune copie de poids ou de mémoire !
     */
    broadcastObservation(demonstrator, event, allCreatures, tick) {
      if (!demonstrator || !event || event.reward <= 0.15) return 0;
      let observersInfluenced = 0;

      for (let i = 0; i < allCreatures.length; i++) {
        const obs = allCreatures[i];
        if (!obs || obs.id === demonstrator.id || !obs.biology.alive || obs.memory.frozen) continue;
        const dy = Math.abs(obs.y - demonstrator.y);
        const dx = Math.abs(obs.x - demonstrator.x);
        if (dy > 160 || dx > this.sightRangePx) continue;

        const bond = obs.memory.getPeerBond(demonstrator.id);
        const isYoung = obs.biology.stage === 'bebe' || obs.biology.stage === 'jeune';
        const trustFactor = clamp(0.45 + bond.trust * 0.4 + (isYoung ? 0.35 : 0.0), 0.10, 1.10);
        const socialWeight = trustFactor * (0.4 + obs.genome.get('sociability') * 0.6);

        // 1. Biais associatif exploratoire léger (inférieur à l'expérience directe)
        const socialHintReward = clamp(event.reward * 0.38 * socialWeight, 0.08, 0.55);
        obs.memory.recordAssociation(event.zoneId, event.targetId, event.actionId, socialHintReward, tick, 0.25);

        // 2. Si ressource ou transport observé en usage réel, l'observateur note l'indice spatial
        if (event.resourceKind && event.targetId) {
          obs.memory.rememberResource(
            event.resourceKind,
            event.zoneId,
            event.targetId,
            event.x,
            event.y,
            0.45 * trustFactor,
            tick
          );
        }
        if (event.transportId) {
          obs.memory.rememberTransport(
            event.transportId,
            event.transportType || 'elevator',
            event.x,
            event.y,
            event.toY || event.y,
            true,
            tick
          );
        }

        // 3. L'observateur met à jour son intention sociale / curiosité d'imitation
        obs.socialImitationHint = {
          demonstratorId: demonstrator.id,
          actionId: event.actionId,
          targetId: event.targetId,
          zoneId: event.zoneId,
          x: event.x,
          y: event.y,
          expiresAtTick: (tick || 0) + 45
        };

        obs.memory.recordPeerInteraction(demonstrator.id, +0.18, `observed_${event.actionId}`, tick);
        obs.biology.applyEffect({ curiosity: +0.08, dopamine: +0.05 });
        observersInfluenced++;
      }

      return observersInfluenced;
    }

    /**
     * Vérifie si deux adultes peuvent se reproduire (affinité + instinct + proximité).
     */
    canReproduce(a, b) {
      if (!a || !b || a.id === b.id) return false;
      if (!a.biology.alive || !b.biology.alive) return false;
      if (a.biology.stage !== 'adulte' || b.biology.stage !== 'adulte') return false;
      if (a.biology.state.reproductiveDrive < 0.55 || b.biology.state.reproductiveDrive < 0.55) return false;
      const dist = Math.hypot(a.x - b.x, (a.y - b.y) * 2);
      if (dist > this.interactionRangePx * 1.4) return false;
      const bondAB = a.memory.getPeerBond(b.id);
      const bondBA = b.memory.getPeerBond(a.id);
      return bondAB.affinity >= 0.45 && bondBA.affinity >= 0.45;
    }
  }

  return { SocialSystem };
});
