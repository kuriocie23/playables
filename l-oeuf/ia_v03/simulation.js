/**
 * L'Œuf IA v0.3 — simulation.js
 * Simulateur autonome du monde de L'Œuf (15360 x 3240 px, 14 secteurs, vue latérale stricte).
 * Permet d'exécuter, observer et tester les comportements émergents hors ligne
 * avant le branchement graphique par Gravity.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./genetics.js'),
      require('./navigation.js'),
      require('./social.js'),
      require('./creature_ai.js')
    );
  } else {
    root.LOeufIA = root.LOeufIA || {};
    root.LOeufIA.Simulation = factory(
      root.LOeufIA.Genetics,
      root.LOeufIA.Navigation,
      root.LOeufIA.Social,
      root.LOeufIA.CreatureAI
    );
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (
  GeneticsMod, NavigationMod, SocialMod, CreatureAIMod
) {
  'use strict';

  /**
   * Les 14 secteurs complets du monde L'Œuf v0.3 (calés sur monde_v0.3/zones.json & sols.json).
   */
  const DEFAULT_SECTORS = [
    { id: 'yggdrasil',      name: 'Yggdrasil',          x: 400,   y: 780,  w: 2200, temp: 0.55, isRefuge: true,  concept: 'nest' },
    { id: 'telepherique',   name: 'Téléphérique',       x: 2600,  y: 780,  w: 1600, temp: 0.42, isRefuge: false, concept: 'cablecar' },
    { id: 'phare',          name: 'Phare',              x: 13200, y: 780,  w: 1700, temp: 0.38, isRefuge: true,  concept: 'lighthouse' },
    { id: 'jardin',         name: 'Jardin',             x: 1600,  y: 1860, w: 2000, temp: 0.58, isRefuge: false, concept: 'garden' },
    { id: 'serre',          name: 'Serre',              x: 3600,  y: 1860, w: 800,  temp: 0.72, isRefuge: false, concept: 'garden' },
    { id: 'ruches',         name: 'Ruches',             x: 4400,  y: 1860, w: 1200, temp: 0.62, isRefuge: false, concept: 'honey' },
    { id: 'basket',         name: 'Basket',             x: 5600,  y: 1860, w: 1800, temp: 0.55, isRefuge: false, concept: 'ball' },
    { id: 'aquarium',       name: 'Aquarium',           x: 7400,  y: 1860, w: 2200, temp: 0.48, isRefuge: false, concept: 'aquarium' },
    { id: 'rivage',         name: 'Rivage',             x: 9600,  y: 1860, w: 600,  temp: 0.45, isRefuge: false, concept: 'shore' },
    { id: 'laboratoire',    name: 'Laboratoire',        x: 10200, y: 1860, w: 1600, temp: 0.52, isRefuge: false, concept: 'lab' },
    { id: 'mine',           name: 'Mine',               x: 300,   y: 2940, w: 4300, temp: 0.35, isRefuge: false, concept: 'mine' },
    { id: 'grotte',         name: 'Grotte',             x: 4600,  y: 2940, w: 2600, temp: 0.40, isRefuge: false, concept: 'cave' },
    { id: 'salle_machines', name: 'Salle des machines', x: 9800,  y: 2940, w: 2200, temp: 0.68, isRefuge: false, concept: 'machine' },
    { id: 'ruines',         name: 'Ruines',             x: 12000, y: 2940, w: 2800, temp: 0.36, isRefuge: false, concept: 'ruins' }
  ];

  function createDefaultObjects() {
    return [
      { id: 'nid_oeuf',          kind: 'refuge',  zoneId: 'yggdrasil',      x: 1100,  y: 780,  stock: 99, maxStock: 99, concept: 'nest' },
      { id: 'pommier_jardin',    kind: 'food',    zoneId: 'jardin',         x: 2600,  y: 1860, stock: 8,  maxStock: 8,  regrowRate: 0.08, concept: 'food' },
      { id: 'fontaine_jardin',   kind: 'water',   zoneId: 'jardin',         x: 3200,  y: 1860, stock: 99, maxStock: 99, concept: 'water' },
      { id: 'plantes_serre',     kind: 'nature',  zoneId: 'serre',          x: 4000,  y: 1860, stock: 5,  maxStock: 5,  regrowRate: 0.06, concept: 'plant' },
      { id: 'pot_miel',          kind: 'food',    zoneId: 'ruches',         x: 4900,  y: 1860, stock: 4,  maxStock: 4,  regrowRate: 0.04, concept: 'honey' },
      { id: 'essaim_abeilles',   kind: 'danger',  zoneId: 'ruches',         x: 5250,  y: 1860, severity: 0.70, active: true, concept: 'danger' },
      { id: 'ballon_basket',     kind: 'toy',     zoneId: 'basket',         x: 6400,  y: 1860, stock: 99, maxStock: 99, funValue: 0.85, concept: 'ball' },
      { id: 'bassin_poissons',   kind: 'nature',  zoneId: 'aquarium',       x: 8400,  y: 1860, stock: 99, maxStock: 99, concept: 'fish' },
      { id: 'maree_rivage',      kind: 'water',   zoneId: 'rivage',         x: 9900,  y: 1860, stock: 99, maxStock: 99, concept: 'water' },
      { id: 'console_labo',      kind: 'machine', zoneId: 'laboratoire',    x: 10900, y: 1860, state: false, concept: 'machine' },
      { id: 'hamac_refuge',      kind: 'refuge',  zoneId: 'laboratoire',    x: 12200, y: 1860, stock: 99, maxStock: 99, concept: 'nest' },
      { id: 'lunette_phare',     kind: 'nature',  zoneId: 'phare',          x: 14400, y: 780,  stock: 99, maxStock: 99, concept: 'lighthouse' },
      { id: 'cristaux_mine',     kind: 'nature',  zoneId: 'mine',           x: 2200,  y: 2940, stock: 99, maxStock: 99, concept: 'crystal' },
      { id: 'champignons_grotte',kind: 'food',    zoneId: 'grotte',         x: 5800,  y: 2940, stock: 5,  maxStock: 5,  regrowRate: 0.05, concept: 'mushroom' },
      { id: 'bouton_machines',   kind: 'button',  zoneId: 'salle_machines', x: 10600, y: 2940, state: false, unlocksDoor: 'passage_secret_ruines', concept: 'machine' },
      { id: 'levier_ruines',     kind: 'button',  zoneId: 'ruines',         x: 12800, y: 2940, state: false, concept: 'machine' }
    ];
  }

  class WorldSimulation {
    constructor(opts) {
      const cfg = opts || {};
      this.seed = cfg.seed || 42;
      this.rng = GeneticsMod.createRNG(this.seed);
      this.nav = new NavigationMod.NavigationGraph(cfg.geometry);
      this.social = new SocialMod.SocialSystem(cfg.socialConfig);
      this.sectors = (cfg.sectors || DEFAULT_SECTORS).map((s) => Object.assign({}, s));
      this.objects = cfg.objects ? cfg.objects.map((o) => Object.assign({}, o)) : createDefaultObjects();
      this.creatures = [];
      this.eggs = [];
      this.familyTree = []; // [{ id, name, generation, parentIds, bornTick }]
      this.tickCount = 0;
      this.timeSec = 0;
      this.dayLengthSec = 600;
      this.tidePhase = 0;
      this.playerPosition = { x: 1500, y: 780, active: false };
      this.cameraRect = { x: 0, y: 0, w: 15360, h: 3240 };
      this.violationCount = 0; // Compteur de violations de contraintes de navigation
    }

    getSectorAt(x, y) {
      let best = this.sectors[0];
      let bestScore = Infinity;
      for (let i = 0; i < this.sectors.length; i++) {
        const s = this.sectors[i];
        const dy = Math.abs(s.y - y);
        const insideX = x >= s.x && x <= s.x + s.w;
        const dx = insideX ? 0 : Math.min(Math.abs(x - s.x), Math.abs(x - (s.x + s.w)));
        const score = dy * 10 + dx;
        if (score < bestScore) {
          bestScore = score;
          best = s;
        }
      }
      return best;
    }

    addCreature(opts) {
      const cfg = opts || {};
      const id = cfg.id || ('c_' + (this.creatures.length + 1));
      const cSeed = cfg.seed !== undefined ? cfg.seed : (this.seed * 31 + this.creatures.length * 997 + 17);
      const creature = new CreatureAIMod.CreatureAI(Object.assign({
        id,
        name: cfg.name || id,
        seed: cSeed,
        x: 1500,
        y: 780
      }, cfg));
      creature.zoneId = this.getSectorAt(creature.x, creature.y).id;
      this.creatures.push(creature);
      this.familyTree.push({
        id: creature.id,
        name: creature.name,
        generation: creature.genome.generation,
        parentIds: creature.genome.parentIds.slice(),
        bornTick: this.tickCount
      });
      return creature;
    }

    getCreature(id) {
      for (let i = 0; i < this.creatures.length; i++) {
        if (this.creatures[i].id === id) return this.creatures[i];
      }
      return null;
    }

    getObject(id) {
      for (let i = 0; i < this.objects.length; i++) {
        if (this.objects[i].id === id) return this.objects[i];
      }
      return null;
    }

    moveObject(objectId, newX, newY) {
      const obj = this.getObject(objectId);
      if (!obj) return false;
      obj.x = newX;
      obj.y = newY;
      obj.zoneId = this.getSectorAt(newX, newY).id;
      return true;
    }

    /**
     * Calcule les perceptions locales d'une créature (portée visuelle strictement locale).
     */
    buildPerception(creature) {
      const sight = 650;
      const reach = 190;
      const visibleObjects = [];
      const visibleObjectIds = [];
      let foodVisible = false, foodInReach = null;
      let waterVisible = false, waterInReach = null;
      let toyVisible = false, toyInReach = null;
      let machineVisible = false, machineInReach = null;
      let buttonInReach = null;
      let natureInReach = null;
      let dangerVisible = 0, dangerObj = null;

      for (let i = 0; i < this.objects.length; i++) {
        const o = this.objects[i];
        if (Math.abs(o.y - creature.y) > 130) continue;
        const dist = Math.abs(o.x - creature.x);
        if (dist > sight) continue;

        if (o.kind === 'food' && (o.stock === undefined || o.stock > 0)) {
          foodVisible = true;
          visibleObjects.push(o);
          visibleObjectIds.push(o.id);
          if (dist <= reach && !foodInReach) foodInReach = o;
        } else if (o.kind === 'water') {
          waterVisible = true;
          visibleObjects.push(o);
          visibleObjectIds.push(o.id);
          if (dist <= reach && !waterInReach) waterInReach = o;
        } else if (o.kind === 'toy') {
          toyVisible = true;
          visibleObjects.push(o);
          visibleObjectIds.push(o.id);
          if (dist <= reach && !toyInReach) toyInReach = o;
        } else if (o.kind === 'machine') {
          machineVisible = true;
          visibleObjects.push(o);
          visibleObjectIds.push(o.id);
          if (dist <= reach && !machineInReach) machineInReach = o;
        } else if (o.kind === 'button') {
          machineVisible = true;
          visibleObjects.push(o);
          visibleObjectIds.push(o.id);
          if (dist <= reach && !buttonInReach) buttonInReach = o;
        } else if (o.kind === 'nature') {
          visibleObjects.push(o);
          visibleObjectIds.push(o.id);
          if (dist <= reach && !natureInReach) natureInReach = o;
        } else if (o.kind === 'danger' && o.active !== false) {
          const sev = (o.severity || 0.7) * (1 - dist / (sight + 100));
          if (sev > dangerVisible) {
            dangerVisible = sev;
            dangerObj = o;
          }
          visibleObjects.push(o);
          visibleObjectIds.push(o.id);
        } else if (o.kind === 'refuge') {
          visibleObjects.push(o);
          visibleObjectIds.push(o.id);
        }
      }

      // Transports à portée / visibles
      let transportVisible = false, elevatorInReach = null, elevatorInZone = null;
      let cablecarInReach = null, minecartInReach = null, doorInReach = null;

      for (const a of this.nav.ascenseurs) {
        if (a.arrets.indexOf(Math.round(creature.y)) !== -1 || a.arrets.some((sy) => Math.abs(sy - creature.y) <= 15)) {
          const dist = Math.abs(a.x - creature.x);
          if (dist <= sight) {
            transportVisible = true;
            elevatorInZone = a;
          }
          if (dist <= reach + 60) elevatorInReach = a;
        }
      }
      for (const tr of this.nav.transports) {
        const dA = Math.hypot(tr.x1 - creature.x, (tr.y1 - creature.y) * 2);
        const dB = Math.hypot(tr.x2 - creature.x, (tr.y2 - creature.y) * 2);
        if (Math.min(dA, dB) <= sight) transportVisible = true;
        if (Math.min(dA, dB) <= reach + 80) {
          if (tr.type === 'telepherique') cablecarInReach = tr;
          if (tr.type === 'wagonnet') minecartInReach = tr;
        }
      }
      for (const d of this.nav.portes) {
        if (Math.abs(d.y - creature.y) <= 20 && Math.abs(d.x - creature.x) <= reach + 40) {
          doorInReach = d;
        }
      }

      // Congénères
      const peers = this.social.perceivePeers(creature, this.creatures);
      const nearestPeer = peers.length > 0 ? peers[0] : null;

      // Joueur
      const playerDist = Math.hypot(this.playerPosition.x - creature.x, (this.playerPosition.y - creature.y) * 2);
      const playerPresent = this.playerPosition.active && playerDist <= sight;

      // Enregistrement passif des ressources visibles dans la mémoire spatiale
      for (let i = 0; i < visibleObjects.length; i++) {
        const vo = visibleObjects[i];
        if (vo.kind === 'food' || vo.kind === 'water' || vo.kind === 'toy' || vo.kind === 'refuge') {
          creature.memory.rememberResource(vo.kind, vo.zoneId, vo.id, vo.x, vo.y, 0.65, this.tickCount);
        }
      }
      // Invalidation perceptive immédiate si la source alimentaire mémorisée n'existe plus à cet endroit (déplacée/supprimée)
      const memF = creature.memory.findBestResource('food', creature.x, creature.y);
      if (memF && Math.abs(memF.x - creature.x) <= 220 && Math.abs(memF.y - creature.y) <= 90) {
        const sourceStillThere = this.objects.some((o) =>
          o.kind === 'food' && Math.abs(o.x - memF.x) <= 240 && Math.abs(o.y - memF.y) <= 90
        );
        if (!sourceStillThere) {
          creature.memory.markResourceAbsent('food', memF.objectId, memF.x, memF.y, this.tickCount);
        }
      }

      return {
        visibleObjects,
        visibleObjectIds,
        foodVisible, foodInReach,
        waterVisible, waterInReach,
        toyVisible, toyInReach,
        machineVisible, machineInReach, buttonInReach, natureInReach,
        dangerVisible, dangerObj,
        transportVisible, elevatorInReach, elevatorInZone, cablecarInReach, minecartInReach, doorInReach,
        peers,
        peerVisible: peers.length > 0,
        peerInReach: nearestPeer && nearestPeer.dist <= this.social.interactionRangePx ? nearestPeer : null,
        peerTrust: nearestPeer ? nearestPeer.trust : 0,
        playerPresent
      };
    }

    /**
     * Exécute l'action décidée par le cerveau de la créature et calcule ses conséquences réelles.
     */
    _executeAction(creature, actionId, perception, dt) {
      let eventReward = 0;
      let targetId = null;
      let eventType = 'action';
      let broadcastEvent = null;

      const sector = this.getSectorAt(creature.x, creature.y);

      // Protection physique : ne jamais interrompre un trajet en cours dans un ascenseur/téléphérique/wagonnet
      if (creature.activeTransportId && creature.path && creature.path.length > 0) {
        const moveTr = this.nav.stepAlongPath(creature, dt, 220);
        if (!this.nav.validatePosition(creature.x, creature.y, creature.activeTransportId)) {
          this.violationCount++;
        }
        if (moveTr.usedTransport) {
          creature.memory.rememberTransport(moveTr.usedTransport, moveTr.edgeType, creature.x, creature.y, creature.y, true, this.tickCount);
          if (moveTr.edgeType === 'elevator') {
            creature.stats.elevatorsUsed++;
            eventReward += creature.learner.computeNoveltyBonus('tr:' + moveTr.usedTransport + ':' + Math.round(creature.y), 0.45);
          }
        }
        creature.zoneId = this.getSectorAt(creature.x, creature.y).id;
        return { eventReward, targetId: creature.activeTransportId, eventType: 'transport_transit' };
      }

      // 0: IDLE_OBSERVE
      if (actionId === 0) {
        creature.path = [];
      }
      // 1: WANDER_LOCAL
      else if (actionId === 1) {
        if (!creature.path || creature.path.length === 0) {
          const offset = (creature.rng() - 0.5) * 900;
          const tx = Math.max(sector.x + 40, Math.min(sector.x + sector.w - 40, creature.x + offset));
          const p = this.nav.findPath(creature.x, creature.y, tx, sector.y, { memory: creature.memory });
          if (p) creature.path = p;
        }
      }
      // 2: EXPLORE_UNKNOWN
      else if (actionId === 2) {
        if (!creature.path || creature.path.length === 0) {
          // Prioriser les secteurs peu visités du même étage avant de changer d'étage
          const sameFloorUnvisited = this.sectors.filter((s) =>
            Math.abs(s.y - creature.y) <= 20 &&
            s.id !== sector.id &&
            (!creature.memory.spatial.visitedZones[s.id] || creature.memory.spatial.visitedZones[s.id].visits <= 1)
          );
          let pick;
          if (sameFloorUnvisited.length > 0 && creature.rng() < 0.85) {
            sameFloorUnvisited.sort((a, b) =>
              Math.abs((a.x + a.w * 0.5) - creature.x) - Math.abs((b.x + b.w * 0.5) - creature.x)
            );
            pick = sameFloorUnvisited[Math.floor(creature.rng() * Math.min(2, sameFloorUnvisited.length))];
          } else {
            const ranked = this.sectors.slice().sort((a, b) => {
              const va = creature.memory.spatial.visitedZones[a.id] ? creature.memory.spatial.visitedZones[a.id].visits : 0;
              const vb = creature.memory.spatial.visitedZones[b.id] ? creature.memory.spatial.visitedZones[b.id].visits : 0;
              return va - vb;
            });
            pick = ranked[Math.floor(creature.rng() * Math.min(4, ranked.length))];
          }
          const tx = pick.x + pick.w * (0.25 + creature.rng() * 0.5);
          const p = this.nav.findPath(creature.x, creature.y, tx, pick.y, { memory: creature.memory });
          if (p) creature.path = p;
        }
        const zVis = creature.memory.spatial.visitedZones[sector.id];
        if (!zVis || zVis.visits <= 1) {
          eventReward += creature.learner.computeNoveltyBonus('zone:' + sector.id, 0.70);
          creature.biology.applyEffect({ curiosity: -0.15, boredom: -0.18, dopamine: +0.10 });
          eventType = 'discover_zone';
          targetId = sector.id;
        }
      }
      // 3: SEEK_FOOD
      else if (actionId === 3) {
        const memFood = creature.memory.findBestResource('food', creature.x, creature.y);
        if (memFood) {
          const dist = Math.hypot(memFood.x - creature.x, (memFood.y - creature.y) * 2);
          if (dist <= 180) {
            // Vérifier si la nourriture est toujours là ou a été déplacée !
            if (!perception.foodInReach) {
              creature.memory.markResourceAbsent('food', memFood.objectId, memFood.x, memFood.y, this.tickCount);
              eventReward -= 0.35; // Erreur de prédiction négative -> force ré-exploration
              eventType = 'resource_missing';
              targetId = memFood.objectId;
              // Lancer immédiatement une recherche sur les secteurs voisins du même étage
              const sameFloor = this.sectors.filter((s) => Math.abs(s.y - creature.y) <= 20 && s.id !== sector.id);
              const pool = sameFloor.length > 0 ? sameFloor : this.sectors;
              const alt = pool[Math.floor(creature.rng() * pool.length)];
              const pAlt = this.nav.findPath(creature.x, creature.y, alt.x + alt.w * 0.5, alt.y, { memory: creature.memory });
              if (pAlt) creature.path = pAlt;
            }
          } else if (!creature.path || creature.path.length === 0) {
            const p = this.nav.findPath(creature.x, creature.y, memFood.x, memFood.y, { memory: creature.memory });
            if (p) creature.path = p;
          }
          targetId = memFood.objectId;
        } else if (!creature.path || creature.path.length === 0) {
          // Ne connaît pas encore de nourriture -> recherche d'abord les secteurs proches peu visités du même étage
          const sameFloor = this.sectors.filter((s) => Math.abs(s.y - creature.y) <= 20 && s.id !== sector.id);
          let pick;
          if (sameFloor.length > 0 && creature.rng() < 0.85) {
            sameFloor.sort((a, b) => {
              const va = creature.memory.spatial.visitedZones[a.id] ? creature.memory.spatial.visitedZones[a.id].visits : 0;
              const vb = creature.memory.spatial.visitedZones[b.id] ? creature.memory.spatial.visitedZones[b.id].visits : 0;
              if (va !== vb) return va - vb;
              return Math.abs((a.x + a.w * 0.5) - creature.x) - Math.abs((b.x + b.w * 0.5) - creature.x);
            });
            pick = sameFloor[Math.floor(creature.rng() * Math.min(2, sameFloor.length))];
          } else {
            pick = this.sectors[Math.floor(creature.rng() * this.sectors.length)];
          }
          const p = this.nav.findPath(creature.x, creature.y, pick.x + pick.w * 0.5, pick.y, { memory: creature.memory });
          if (p) creature.path = p;
        }
      }
      // 4: EAT
      else if (actionId === 4 && perception.foodInReach) {
        const f = perception.foodInReach;
        targetId = f.id;
        const wasHungry = creature.biology.state.hunger > 0.18;
        if (f.stock > 0) {
          f.stock = Math.max(0, f.stock - 1);
          creature.biology.applyEffect({ hunger: -0.45, energy: +0.12, pleasure: wasHungry ? +0.18 : -0.05 });
          creature.memory.rememberResource('food', f.zoneId, f.id, f.x, f.y, 1.0, this.tickCount);
          creature.stats.foodEaten++;
          eventReward += wasHungry ? 0.95 : -0.25; // Anti-exploit : manger sans faim n'est pas récompensé
          eventType = 'eat';
          if (wasHungry) {
            broadcastEvent = { actionId: 4, targetId: f.id, zoneId: f.zoneId, x: f.x, y: f.y, reward: 0.95, resourceKind: 'food' };
          }
        }
      }
      // 5: SEEK_WATER
      else if (actionId === 5) {
        const memWater = creature.memory.findBestResource('water', creature.x, creature.y);
        if (memWater && (!creature.path || creature.path.length === 0)) {
          const p = this.nav.findPath(creature.x, creature.y, memWater.x, memWater.y, { memory: creature.memory });
          if (p) creature.path = p;
          targetId = memWater.objectId;
        } else if (!creature.path || creature.path.length === 0) {
          const pick = this.sectors[Math.floor(creature.rng() * this.sectors.length)];
          const p = this.nav.findPath(creature.x, creature.y, pick.x + pick.w * 0.5, pick.y, { memory: creature.memory });
          if (p) creature.path = p;
        }
      }
      // 6: DRINK
      else if (actionId === 6 && perception.waterInReach) {
        const w = perception.waterInReach;
        targetId = w.id;
        const wasThirsty = creature.biology.state.thirst > 0.18;
        creature.biology.applyEffect({ thirst: -0.48, pleasure: wasThirsty ? +0.12 : -0.04 });
        creature.memory.rememberResource('water', w.zoneId, w.id, w.x, w.y, 0.9, this.tickCount);
        creature.stats.waterDrunk++;
        eventReward += wasThirsty ? 0.85 : -0.20;
        eventType = 'drink';
      }
      // 7: SEEK_REFUGE
      else if (actionId === 7) {
        const memRef = creature.memory.findBestResource('refuge', creature.x, creature.y);
        if (memRef && (!creature.path || creature.path.length === 0)) {
          const p = this.nav.findPath(creature.x, creature.y, memRef.x, memRef.y, { memory: creature.memory });
          if (p) creature.path = p;
          targetId = memRef.objectId;
        }
      }
      // 8: SLEEP
      else if (actionId === 8) {
        creature.path = [];
        creature.biology.isSleeping = true;
        if (creature.biology.state.fatigue > 0.40) {
          eventReward += 0.35;
        }
        eventType = 'sleep';
      }
      // 9: PLAY_BALL_TOY
      else if (actionId === 9) {
        if (perception.toyInReach) {
          const toy = perception.toyInReach;
          targetId = toy.id;
          const neededPlay = creature.biology.state.boredom > 0.15 || creature.biology.state.playDrive > 0.25;
          creature.biology.applyEffect({ boredom: -0.32, playDrive: -0.25, pleasure: +0.24, dopamine: +0.16 });
          creature.memory.rememberResource('toy', toy.zoneId, toy.id, toy.x, toy.y, toy.funValue || 0.85, this.tickCount);
          creature.stats.toysPlayed++;
          eventReward += neededPlay ? (toy.funValue || 0.70) : 0.05;
          eventType = 'play_toy';
          broadcastEvent = { actionId: 9, targetId: toy.id, zoneId: toy.zoneId, x: toy.x, y: toy.y, reward: 0.70, resourceKind: 'toy' };
        } else {
          const memToy = creature.memory.findBestResource('toy', creature.x, creature.y);
          if (memToy && (!creature.path || creature.path.length === 0)) {
            const p = this.nav.findPath(creature.x, creature.y, memToy.x, memToy.y, { memory: creature.memory });
            if (p) creature.path = p;
            targetId = memToy.objectId;
          }
        }
      }
      // 10: USE_ELEVATOR
      else if (actionId === 10 && (perception.elevatorInReach || perception.elevatorInZone)) {
        const asc = perception.elevatorInReach || perception.elevatorInZone;
        const otherStops = asc.arrets.filter((sy) => Math.abs(sy - creature.y) > 40);
        if (otherStops.length > 0) {
          const destY = otherStops[Math.floor(creature.rng() * otherStops.length)];
          const p = this.nav.findPath(creature.x, creature.y, asc.x, destY, { memory: creature.memory });
          if (p) {
            creature.path = p;
            targetId = asc.id;
            eventType = 'use_elevator';
          }
        }
      }
      // 11: USE_CABLECAR
      else if (actionId === 11 && perception.cablecarInReach) {
        const tr = perception.cablecarInReach;
        const atA = Math.hypot(tr.x1 - creature.x, tr.y1 - creature.y) < Math.hypot(tr.x2 - creature.x, tr.y2 - creature.y);
        const destX = atA ? tr.x2 : tr.x1;
        const destY = atA ? tr.y2 : tr.y1;
        const p = this.nav.findPath(creature.x, creature.y, destX, destY, { memory: creature.memory });
        if (p) creature.path = p;
        targetId = tr.id;
        eventType = 'use_cablecar';
      }
      // 12: USE_MINECART
      else if (actionId === 12 && perception.minecartInReach) {
        const tr = perception.minecartInReach;
        const atA = Math.abs(tr.x1 - creature.x) < Math.abs(tr.x2 - creature.x);
        const destX = atA ? tr.x2 : tr.x1;
        const p = this.nav.findPath(creature.x, creature.y, destX, tr.y1, { memory: creature.memory });
        if (p) creature.path = p;
        targetId = tr.id;
        eventType = 'use_minecart';
      }
      // 14: OPERATE_BUTTON_LEVER
      else if (actionId === 14 && perception.buttonInReach) {
        const btn = perception.buttonInReach;
        targetId = btn.id;
        const firstToggle = !btn.state;
        btn.state = !btn.state;
        if (btn.unlocksDoor && btn.state) {
          this.nav.setDoorLocked(btn.unlocksDoor, false);
          eventReward += creature.learner.computeNoveltyBonus('unlock:' + btn.unlocksDoor, 0.95);
        } else {
          eventReward += creature.learner.computeNoveltyBonus('btn:' + btn.id, firstToggle ? 0.45 : 0.15);
        }
        creature.biology.applyEffect({ curiosity: -0.15, boredom: -0.15 });
        eventType = 'operate_button';
      }
      // 15: INTERACT_MACHINE_LAB
      else if (actionId === 15 && perception.machineInReach) {
        const m = perception.machineInReach;
        targetId = m.id;
        m.state = !m.state;
        eventReward += creature.learner.computeNoveltyBonus('machine:' + m.id, 0.50);
        creature.biology.applyEffect({ curiosity: -0.18, boredom: -0.15 });
        eventType = 'interact_machine';
      }
      // 16: INSPECT_NATURE_AQUARIUM
      else if (actionId === 16 && perception.natureInReach) {
        const nat = perception.natureInReach;
        targetId = nat.id;
        eventReward += creature.learner.computeNoveltyBonus('nature:' + nat.id, 0.55);
        creature.biology.applyEffect({ curiosity: -0.20, stress: -0.08, boredom: -0.16, pleasure: +0.10 });
        eventType = 'inspect_nature';
      }
      // 17..20: SOCIAL
      else if (actionId >= 17 && actionId <= 20) {
        const peer = perception.peerInReach || (perception.peers && perception.peers[0]);
        if (peer) {
          targetId = peer.id;
          if (actionId === 17 && peer.dist > 140) {
            const p = this.nav.findPath(creature.x, creature.y, peer.creature.x, peer.creature.y, { memory: creature.memory });
            if (p) creature.path = p;
          } else {
            const mode = actionId === 18 ? 'play' : (actionId === 19 ? 'care' : (actionId === 20 ? 'defend' : 'greet'));
            const res = this.social.interact(creature, peer.creature, mode, this.tickCount);
            eventReward += res.reward;
            eventType = res.type;
          }
        }
      }
      // 21: FLEE_DANGER
      else if (actionId === 21) {
        const dangerX = perception.dangerObj ? perception.dangerObj.x : creature.x;
        const fleeDir = creature.x >= dangerX ? 1 : -1;
        const safeX = Math.max(sector.x + 50, Math.min(sector.x + sector.w - 50, creature.x + fleeDir * 650));
        const p = this.nav.findPath(creature.x, creature.y, safeX, sector.y, { memory: creature.memory });
        if (p) creature.path = p;
        if (perception.dangerVisible > 0.25) {
          creature.stats.dangerAvoided++;
          eventReward += 0.50;
          creature.biology.applyEffect({ safety: +0.12 });
        }
        eventType = 'flee_danger';
        targetId = perception.dangerObj ? perception.dangerObj.id : 'danger';
      }
      // 22: APPROACH_PLAYER
      else if (actionId === 22 && perception.playerPresent) {
        const p = this.nav.findPath(creature.x, creature.y, this.playerPosition.x, this.playerPosition.y, { memory: creature.memory });
        if (p) creature.path = p;
        targetId = 'player';
        eventType = 'approach_player';
      }
      // 23: VOCALIZE
      else if (actionId === 23) {
        const utt = creature.language.produceUtterance({
          bioState: creature.biology.state,
          targetPlaceConcept: sector.concept,
          dangerConcept: perception.dangerObj ? perception.dangerObj.concept : null
        }, creature.rng);
        creature.lastUtterance = utt;
        eventType = 'vocalize';
      }

      // Danger physique réel si trop proche d'un danger actif sans fuir
      if (perception.dangerObj && Math.abs(perception.dangerObj.x - creature.x) <= 105 && actionId !== 21) {
        const dObj = perception.dangerObj;
        creature.biology.applyEffect({ pain: +0.38, stress: +0.40, safety: -0.45, cortisol: +0.35 });
        creature.memory.rememberDanger(dObj.zoneId, dObj.id, dObj.x, dObj.y, dObj.severity || 0.75, this.tickCount);
        creature.stats.dangerHits++;
        eventReward -= 1.65;
        targetId = dObj.id;
        eventType = 'danger_hit';
      }

      // Déplacement le long du graphe de navigation (vitesse ~220 px/s)
      const moveRes = this.nav.stepAlongPath(creature, dt, 220);
      if (!this.nav.validatePosition(creature.x, creature.y, creature.activeTransportId)) {
        this.violationCount++;
      }

      if (moveRes.usedTransport) {
        creature.memory.rememberTransport(moveRes.usedTransport, moveRes.edgeType, creature.x, creature.y, creature.y, true, this.tickCount);
        if (moveRes.edgeType === 'elevator') {
          creature.stats.elevatorsUsed++;
          eventReward += creature.learner.computeNoveltyBonus('tr:' + moveRes.usedTransport + ':' + Math.round(creature.y), 0.45);
          broadcastEvent = broadcastEvent || {
            actionId: 10,
            targetId: moveRes.usedTransport,
            zoneId: this.getSectorAt(creature.x, creature.y).id,
            x: creature.x,
            y: creature.y,
            reward: 0.45,
            transportId: moveRes.usedTransport,
            transportType: 'elevator',
            toY: creature.y
          };
        }
      }

      creature.zoneId = this.getSectorAt(creature.x, creature.y).id;
      creature.memory.recordZoneVisit(creature.zoneId, 0, this.tickCount);

      if (broadcastEvent) {
        this.social.broadcastObservation(creature, broadcastEvent, this.creatures, this.tickCount);
      }

      return { eventReward, targetId, eventType };
    }

    /**
     * Avance l'ensemble du monde d'un pas de temps dt (en secondes).
     */
    step(dt) {
      const cDt = Math.min(Math.max(dt || 0.5, 0.05), 2.0);
      this.tickCount++;
      this.timeSec += cDt;
      const isNight = ((this.timeSec % this.dayLengthSec) / this.dayLengthSec) >= 0.65;
      this.tidePhase = (Math.sin(this.timeSec * 0.02) + 1) * 0.5;

      // Repousse progressive des plantes/ressources
      for (let i = 0; i < this.objects.length; i++) {
        const o = this.objects[i];
        if (o.regrowRate && o.stock < o.maxStock) {
          o.stock = Math.min(o.maxStock, o.stock + o.regrowRate * cDt);
        }
      }

      // Mise à jour de chaque créature avec séparation des fréquences (LOD)
      for (let i = 0; i < this.creatures.length; i++) {
        const c = this.creatures[i];
        if (!c.biology.alive) continue;

        // Vérifier présence caméra pour fréquence décisionnelle adaptative
        c.onCamera = (
          c.x >= this.cameraRect.x && c.x <= this.cameraRect.x + this.cameraRect.w &&
          c.y >= this.cameraRect.y && c.y <= this.cameraRect.y + this.cameraRect.h
        );
        const decisionPeriod = c.onCamera ? 0.5 : 2.0;

        c._accumBiology += cDt;
        c._accumDecision += cDt;
        c._accumConsolidate += cDt;

        const perception = this.buildPerception(c);
        const sector = this.getSectorAt(c.x, c.y);

        // Biologie interne (~1 Hz)
        if (c._accumBiology >= 1.0) {
          const bDt = c._accumBiology;
          c._accumBiology = 0;
          c.biology.step(bDt, {
            ambientTemp: sector.temp,
            isNight,
            inRefuge: sector.isRefuge,
            dangerLevel: perception.dangerVisible,
            peerNearby: perception.peerVisible,
            playerNearby: perception.playerPresent,
            actionEnergyCost: c.biology.isSleeping ? -0.04 : 0.008
          });
        }

        // Décision neuronale (2 Hz à l'écran, 0.5 Hz hors-caméra), suspendue pendant transit mécanique
        let decidedThisTick = false;
        if (c._accumDecision >= decisionPeriod && !c.activeTransportId) {
          c._accumDecision = 0;
          c.decide(perception, this.tickCount);
          decidedThisTick = true;
        }

        // Exécution motrice et apprentissage déclenché lors des événements pertinents
        const outcome = this._executeAction(c, c.currentAction, perception, cDt);
        const hasRelevantEvent = Math.abs(outcome.eventReward) > 0.01 ||
          outcome.eventType !== 'action' ||
          (decidedThisTick && (!c.path || c.path.length === 0));
        if (hasRelevantEvent) {
          const nextPerception = this.buildPerception(c);
          c.learnFromOutcome(nextPerception, outcome.eventReward, {
            tick: this.tickCount,
            targetId: outcome.targetId,
            eventType: outcome.eventType
          });
        }

        // Consolidation périodique de mémoire (toutes les 20s)
        if (c._accumConsolidate >= 20.0) {
          c._accumConsolidate = 0;
          c.memory.consolidate(this.tickCount, c.biology.isSleeping);
        }
      }

      // Reproduction naturelle si deux adultes compatibles se rencontrent (max 60 individus)
      if (this.creatures.length < 60 && this.tickCount % 30 === 0) {
        for (let i = 0; i < this.creatures.length; i++) {
          for (let j = i + 1; j < this.creatures.length; j++) {
            const a = this.creatures[i];
            const b = this.creatures[j];
            if (this.social.canReproduce(a, b)) {
              const childGenome = GeneticsMod.Genome.reproduce(a.genome, b.genome, {
                rng: this.rng,
                parentAId: a.id,
                parentBId: b.id,
                incubationTempBias: this.getSectorAt(a.x, a.y).temp - 0.5
              });
              this.eggs.push({
                id: 'egg_' + this.tickCount + '_' + i,
                x: a.x,
                y: a.y,
                zoneId: a.zoneId,
                progress: 0,
                genome: childGenome
              });
              a.biology.state.reproductiveDrive = 0.05;
              b.biology.state.reproductiveDrive = 0.05;
              break;
            }
          }
        }
      }

      // Incubation des œufs
      for (let i = this.eggs.length - 1; i >= 0; i--) {
        const egg = this.eggs[i];
        egg.progress += 0.02 * cDt;
        if (egg.progress >= 1.0) {
          this.addCreature({
            id: 'child_' + this.tickCount + '_' + i,
            name: 'Petit_' + (this.creatures.length + 1),
            genome: egg.genome,
            x: egg.x,
            y: egg.y,
            stage: 'bebe'
          });
          this.eggs.splice(i, 1);
        }
      }
    }
  }

  return { WorldSimulation, DEFAULT_SECTORS, createDefaultObjects };
});
