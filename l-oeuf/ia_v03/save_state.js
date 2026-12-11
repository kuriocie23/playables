/**
 * L'Œuf IA v0.3 — save_state.js
 * Sauvegarde et restauration intégrales de l'état mental, génétique, mémoriel
 * et mondial au format JSON compact compatible YouTube Playables SDK (saveData/loadData).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./genetics.js'),
      require('./creature_ai.js'),
      require('./simulation.js')
    );
  } else {
    root.LOeufIA = root.LOeufIA || {};
    root.LOeufIA.SaveState = factory(
      root.LOeufIA.Genetics,
      root.LOeufIA.CreatureAI,
      root.LOeufIA.Simulation
    );
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (
  GeneticsMod, CreatureAIMod, SimulationMod
) {
  'use strict';

  const FORMAT_VERSION = '0.3.0';

  function serializeCreature(creature) {
    return {
      formatVersion: FORMAT_VERSION,
      creature: creature.toJSON()
    };
  }

  function deserializeCreature(jsonInput, opts) {
    const parsed = typeof jsonInput === 'string' ? JSON.parse(jsonInput) : jsonInput;
    if (!parsed || !parsed.creature) {
      throw new Error('SaveState: payload créature invalide');
    }
    const c = new CreatureAIMod.CreatureAI(Object.assign({}, opts || {}, {
      id: parsed.creature.id,
      name: parsed.creature.name,
      seed: parsed.creature.seed,
      fullState: parsed.creature
    }));
    return c;
  }

  function serializeWorld(sim) {
    return JSON.stringify({
      formatVersion: FORMAT_VERSION,
      timestampMs: Date.now(),
      seed: sim.seed,
      tickCount: sim.tickCount,
      timeSec: Math.round(sim.timeSec * 10) / 10,
      doors: sim.nav.portes.map((d) => ({ id: d.id, locked: Boolean(d.locked) })),
      objects: sim.objects,
      familyTree: sim.familyTree,
      eggs: sim.eggs.map((e) => ({
        id: e.id, x: e.x, y: e.y, zoneId: e.zoneId, progress: e.progress,
        genome: e.genome.toJSON()
      })),
      creatures: sim.creatures.map((c) => c.toJSON())
    });
  }

  function deserializeWorld(jsonStr, opts) {
    const data = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
    if (!data || data.formatVersion !== FORMAT_VERSION) {
      throw new Error('SaveState: version de sauvegarde incompatible ou absente');
    }

    const sim = new SimulationMod.WorldSimulation(Object.assign({}, opts || {}, {
      seed: data.seed,
      objects: data.objects
    }));
    sim.tickCount = data.tickCount || 0;
    sim.timeSec = data.timeSec || 0;
    sim.familyTree = Array.isArray(data.familyTree) ? data.familyTree.slice() : [];

    if (Array.isArray(data.doors)) {
      for (const d of data.doors) {
        sim.nav.setDoorLocked(d.id, d.locked);
      }
    }

    if (Array.isArray(data.creatures)) {
      for (const cData of data.creatures) {
        const c = new CreatureAIMod.CreatureAI({
          id: cData.id,
          name: cData.name,
          seed: cData.seed,
          fullState: cData
        });
        sim.creatures.push(c);
      }
    }

    if (Array.isArray(data.eggs)) {
      sim.eggs = data.eggs.map((e) => ({
        id: e.id, x: e.x, y: e.y, zoneId: e.zoneId, progress: e.progress,
        genome: GeneticsMod.Genome.fromJSON(e.genome)
      }));
    }

    return sim;
  }

  function measurePayloadBytes(jsonStr) {
    const s = typeof jsonStr === 'string' ? jsonStr : JSON.stringify(jsonStr);
    return {
      utf8ApproxBytes: s.length,
      utf16Bytes: s.length * 2,
      underYouTubeCloseLimit64KiB: (s.length * 2) < 65536,
      underYouTubeMax3MiB: (s.length * 2) < (3 * 1024 * 1024)
    };
  }

  return {
    FORMAT_VERSION,
    serializeCreature,
    deserializeCreature,
    serializeWorld,
    deserializeWorld,
    measurePayloadBytes
  };
});
