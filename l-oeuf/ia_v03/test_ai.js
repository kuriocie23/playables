/**
 * L'Œuf IA v0.3 — test_ai.js
 * Suite automatisée des 18 crash-tests obligatoires.
 * Compare systématiquement Apprentissage Actif vs Version Gelée (frozen=true)
 * sur 5 graines aléatoires reproductibles : [42, 1337, 2026, 7777, 99999].
 *
 * Exécution Node.js : node test_ai.js
 * Exécution Navigateur : window.LOeufIA.Tests.runAllTests()
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const mod = factory(
      require('./genetics.js'),
      require('./biology.js'),
      require('./brain.js'),
      require('./learning.js'),
      require('./memory.js'),
      require('./navigation.js'),
      require('./social.js'),
      require('./language.js'),
      require('./creature_ai.js'),
      require('./simulation.js'),
      require('./save_state.js')
    );
    module.exports = mod;
    if (require.main === module) {
      const report = mod.runAllTests();
      console.log(mod.formatReportText(report));
      if (report.failedCount > 0) process.exitCode = 1;
    }
  } else {
    root.LOeufIA = root.LOeufIA || {};
    root.LOeufIA.Tests = factory(
      root.LOeufIA.Genetics,
      root.LOeufIA.Biology,
      root.LOeufIA.Brain,
      root.LOeufIA.Learning,
      root.LOeufIA.Memory,
      root.LOeufIA.Navigation,
      root.LOeufIA.Social,
      root.LOeufIA.Language,
      root.LOeufIA.CreatureAI,
      root.LOeufIA.Simulation,
      root.LOeufIA.SaveState
    );
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (
  Genetics, Biology, Brain, Learning, Memory, Navigation, Social, Language, CreatureAIMod, SimMod, SaveState
) {
  'use strict';

  const SEEDS = [42, 1337, 2026, 7777, 99999];

  function nowMs() {
    if (typeof performance !== 'undefined' && performance.now) return performance.now();
    return Date.now();
  }

  function avg(arr) {
    if (!arr.length) return 0;
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }

  function r3(v) { return Math.round(v * 1000) / 1000; }

  // --- TEST 1 : Apprendre où trouver de la nourriture (vs gelé) ---
  function test01_LearnFoodLocation() {
    const learnedMem = [], frozenMem = [];
    const learnedEats = [], frozenEats = [];

    for (const seed of SEEDS) {
      for (const frozen of [false, true]) {
        const sim = new SimMod.WorldSimulation({ seed });
        const c = sim.addCreature({ id: 't1', x: 2450, y: 1860, seed, frozen });
        c.biology.state.hunger = 0.78;
        for (let t = 0; t < 180; t++) sim.step(0.5);
        const knowsFood = Boolean(c.memory.findBestResource('food', c.x, c.y));
        if (!frozen) {
          learnedMem.push(knowsFood ? 1 : 0);
          learnedEats.push(c.stats.foodEaten);
        } else {
          frozenMem.push(knowsFood ? 1 : 0);
          frozenEats.push(c.stats.foodEaten);
        }
      }
    }
    const pass = avg(learnedMem) >= 0.8 && avg(frozenMem) === 0 && avg(learnedEats) >= avg(frozenEats);
    return {
      id: 1, name: 'Apprendre où trouver de la nourriture',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: {
        seeds: SEEDS.length,
        tauxMemoireFoodActif: r3(avg(learnedMem)),
        tauxMemoireFoodGele: r3(avg(frozenMem)),
        repasMoyensActif: r3(avg(learnedEats)),
        repasMoyensGele: r3(avg(frozenEats))
      }
    };
  }

  // --- TEST 2 : Retrouver la nourriture sans intervention du joueur ---
  function test02_ReturnToFoodAutonomously() {
    const activeReturns = [], frozenReturns = [];
    for (const seed of SEEDS) {
      for (const frozen of [false, true]) {
        const sim = new SimMod.WorldSimulation({ seed });
        const c = sim.addCreature({ id: 't2', x: 2550, y: 1860, seed, frozen });
        // Phase 1 : découverte au jardin
        c.biology.state.hunger = 0.82;
        for (let t = 0; t < 60; t++) sim.step(0.5);
        const eatsBefore = c.stats.foodEaten;
        // Phase 2 : on éloigne la créature hors de vue directe (Surface ouest, x=600, à 2000 px du pommier)
        c.x = 600; c.y = 1860; c.path = []; c.biology.state.hunger = 0.85;
        let returnedAndAte = 0;
        for (let t = 0; t < 260; t++) {
          sim.step(0.5);
          if (c.stats.foodEaten > eatsBefore) { returnedAndAte = 1; break; }
        }
        if (!frozen) activeReturns.push(returnedAndAte);
        else frozenReturns.push(returnedAndAte);
      }
    }
    const pass = avg(activeReturns) >= 0.8 && avg(activeReturns) > avg(frozenReturns);
    return {
      id: 2, name: 'Retrouver la nourriture sans intervention du joueur',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: { tauxRetourActif: r3(avg(activeReturns)), tauxRetourGele: r3(avg(frozenReturns)) }
    };
  }

  // --- TEST 3 : S'adapter lorsque la source de nourriture est déplacée ---
  function test03_AdaptToMovedFood() {
    const invalidated = [], foundNew = [];
    for (const seed of SEEDS) {
      const sim = new SimMod.WorldSimulation({ seed });
      // Conserver uniquement pommier_jardin comme source alimentaire pour test propre
      sim.objects = sim.objects.filter((o) => o.kind !== 'food' || o.id === 'pommier_jardin');
      const c = sim.addCreature({ id: 't3', x: 2580, y: 1860, seed });
      c.biology.state.hunger = 0.80;
      for (let t = 0; t < 50; t++) sim.step(0.5);

      // Déplacer la source de x=2600 vers x=4100 (Serre)
      sim.moveObject('pommier_jardin', 4100, 1860);
      c.x = 2600; c.y = 1860; c.path = []; c.biology.state.hunger = 0.85;

      let sawInvalidation = false;
      for (let t = 0; t < 320; t++) {
        sim.step(0.5);
        const mem = c.memory.findBestResource('food', c.x, c.y);
        if (!mem || Math.abs(mem.x - 2600) > 300) sawInvalidation = true;
      }
      const finalMem = c.memory.findBestResource('food', c.x, c.y);
      const adaptedToNew = Boolean(finalMem && Math.abs(finalMem.x - 4100) < 350);
      invalidated.push(sawInvalidation ? 1 : 0);
      foundNew.push(adaptedToNew ? 1 : 0);
    }
    const pass = avg(invalidated) >= 0.8 && avg(foundNew) >= 0.6;
    return {
      id: 3, name: 'Adaptation lorsque la source de nourriture est déplacée',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: { tauxInvalidationAncienLieu: r3(avg(invalidated)), tauxDecouverteNouveauLieu: r3(avg(foundNew)) }
    };
  }

  // --- TEST 4 : Deux créatures identiques développent des préférences différentes ---
  function test04_IdenticalCreaturesDiverge() {
    const divergences = [];
    for (const seed of SEEDS) {
      const baseGenome = new Genetics.Genome({ seed });
      const simA = new SimMod.WorldSimulation({ seed });
      const simB = new SimMod.WorldSimulation({ seed });

      const cA = simA.addCreature({ id: 'cloneA', genome: baseGenome.clone(), x: 6350, y: 1860, seed }); // Basket
      const cB = simB.addCreature({ id: 'cloneB', genome: baseGenome.clone(), x: 8350, y: 1860, seed }); // Aquarium

      // Expériences distinctes : A joue au basket et est caressée là-bas ; B observe l'aquarium et est nourrie là-bas
      for (let t = 0; t < 160; t++) {
        cA.biology.state.playDrive = 0.75; cA.biology.state.boredom = 0.70;
        simA.step(0.5);
        if (t % 25 === 0) cA.receivePlayerAction('pet', { perception: simA.buildPerception(cA) }, t);

        cB.biology.state.curiosity = 0.80; cB.biology.state.hunger = 0.55;
        simB.step(0.5);
        if (t % 25 === 0) cB.receivePlayerAction('feed', { perception: simB.buildPerception(cB), targetId: 'bassin_poissons' }, t);
      }

      const prefABall = cA.memory.longTerm.preferences['ballon_basket'] || 0;
      const prefBBall = cB.memory.longTerm.preferences['ballon_basket'] || 0;
      const prefBFish = cB.memory.longTerm.preferences['bassin_poissons'] || 0;
      const prefAFish = cA.memory.longTerm.preferences['bassin_poissons'] || 0;

      // Distance L1 entre poids Actor W_ho
      let wDiff = 0;
      for (let i = 0; i < cA.brain.W_ho.length; i++) {
        wDiff += Math.abs(cA.brain.W_ho[i] - cB.brain.W_ho[i]);
      }
      const diverged = (prefABall > prefBBall + 0.15) && (prefBFish > prefAFish + 0.15) && (wDiff > 1.0);
      divergences.push({ diverged: diverged ? 1 : 0, wDiff });
    }
    const pass = avg(divergences.map((d) => d.diverged)) >= 0.8;
    return {
      id: 4, name: 'Deux créatures identiques divergent selon leurs expériences',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: {
        tauxDivergence: r3(avg(divergences.map((d) => d.diverged))),
        ecartPoidsL1Moyen: r3(avg(divergences.map((d) => d.wDiff)))
      }
    };
  }

  // --- TEST 5 : Apprendre à utiliser un ascenseur ---
  function test05_LearnElevator() {
    const usedElev = [], knownElev = [];
    for (const seed of SEEDS) {
      const sim = new SimMod.WorldSimulation({ seed });
      // Départ à Yggdrasil (y=780), nourriture uniquement au Jardin (y=1860)
      const c = sim.addCreature({ id: 't5', x: 1480, y: 780, seed });
      c.biology.state.hunger = 0.80;
      c.biology.state.curiosity = 0.75;
      let changedFloor = false;
      for (let t = 0; t < 240; t++) {
        sim.step(0.5);
        if (Math.abs(c.y - 780) > 200) changedFloor = true;
      }
      usedElev.push(c.stats.elevatorsUsed > 0 && changedFloor ? 1 : 0);
      knownElev.push(c.memory.knowsTransport('asc_yggdrasil') ? 1 : 0);
    }
    const pass = avg(usedElev) >= 0.8 && avg(knownElev) >= 0.8;
    return {
      id: 5, name: 'Apprendre à utiliser un ascenseur',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: { tauxUsageAscenseur: r3(avg(usedElev)), tauxMemoireAscenseur: r3(avg(knownElev)) }
    };
  }

  // --- TEST 6 : Apprendre à éviter un danger (vs gelé) ---
  function test06_AvoidDanger() {
    const activeLateHits = [], frozenLateHits = [], activeAvoids = [];
    for (const seed of SEEDS) {
      for (const frozen of [false, true]) {
        const sim = new SimMod.WorldSimulation({ seed });
        const c = sim.addCreature({ id: 't6', x: 5200, y: 1860, seed, frozen }); // Près d'essaim_abeilles (5250)
        for (let t = 0; t < 80; t++) sim.step(0.5);
        const hitsAfterPhase1 = c.stats.dangerHits;
        // Phase 2 : on la replace à distance d'approche du danger (5050)
        c.x = 5080; c.y = 1860; c.path = [];
        for (let t = 0; t < 120; t++) sim.step(0.5);
        const lateHits = c.stats.dangerHits - hitsAfterPhase1;
        if (!frozen) {
          activeLateHits.push(lateHits);
          activeAvoids.push(c.stats.dangerAvoided);
        } else {
          frozenLateHits.push(lateHits);
        }
      }
    }
    const pass = avg(activeLateHits) <= avg(frozenLateHits) && avg(activeAvoids) >= 1.0;
    return {
      id: 6, name: 'Apprendre à éviter un danger (vs gelé)',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: {
        chocsPhase2Actif: r3(avg(activeLateHits)),
        chocsPhase2Gele: r3(avg(frozenLateHits)),
        evitementsMoyensActif: r3(avg(activeAvoids))
      }
    };
  }

  // --- TEST 7 : Développer une préférence pour un jouet ---
  function test07_ToyPreference() {
    const activePref = [], frozenPref = [];
    for (const seed of SEEDS) {
      for (const frozen of [false, true]) {
        const sim = new SimMod.WorldSimulation({ seed });
        const c = sim.addCreature({ id: 't7', x: 6380, y: 1860, seed, frozen });
        for (let t = 0; t < 160; t++) {
          c.biology.state.boredom = Math.max(c.biology.state.boredom, 0.65);
          c.biology.state.playDrive = Math.max(c.biology.state.playDrive, 0.70);
          sim.step(0.5);
        }
        const pref = c.memory.longTerm.preferences['ballon_basket'] || 0;
        if (!frozen) activePref.push(pref);
        else frozenPref.push(pref);
      }
    }
    const pass = avg(activePref) > 0.30 && avg(frozenPref) === 0;
    return {
      id: 7, name: 'Développer une préférence pour un jouet',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: { preferenceBallonActif: r3(avg(activePref)), preferenceBallonGele: r3(avg(frozenPref)) }
    };
  }

  // --- TEST 8 : Mémoriser un congénère ---
  function test08_RememberPeer() {
    const remembered = [], trustLevels = [];
    for (const seed of SEEDS) {
      const sim = new SimMod.WorldSimulation({ seed });
      const a = sim.addCreature({ id: 'peerA', x: 6300, y: 1860, seed });
      const b = sim.addCreature({ id: 'peerB', x: 6420, y: 1860, seed: seed + 1 });
      a.biology.state.loneliness = 0.75;
      b.biology.state.loneliness = 0.75;
      for (let t = 0; t < 140; t++) sim.step(0.5);
      const bond = a.memory.getPeerBond('peerB');
      remembered.push(bond.familiarity > 0.25 ? 1 : 0);
      trustLevels.push(bond.affinity);
    }
    const pass = avg(remembered) >= 0.8;
    return {
      id: 8, name: 'Mémoriser un congénère individuellement',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: { tauxReconnaissance: r3(avg(remembered)), affiniteMoyenne: r3(avg(trustLevels)) }
    };
  }

  // --- TEST 9 : Un jeune apprend en observant un adulte (vs jeune isolé) ---
  function test09_SocialObservationalLearning() {
    const withAdult = [], soloYoung = [];
    for (const seed of SEEDS) {
      // Avec adulte expérimenté
      const sim1 = new SimMod.WorldSimulation({ seed });
      const adult = sim1.addCreature({ id: 'adulte', x: 2560, y: 1860, stage: 'adulte', seed });
      const young1 = sim1.addCreature({ id: 'jeune1', x: 2950, y: 1860, stage: 'bebe', seed: seed + 5 });
      adult.memory.rememberResource('food', 'jardin', 'pommier_jardin', 2600, 1860, 1.0, 0);
      adult.biology.state.hunger = 0.85;
      young1.biology.state.hunger = 0.75;
      for (let t = 0; t < 100; t++) sim1.step(0.5);
      const y1KnowsFood = Boolean(young1.memory.findBestResource('food', young1.x, young1.y)) && young1.stats.foodEaten > 0;
      withAdult.push(y1KnowsFood ? 1 : 0);

      // Jeune isolé (sans adulte, placé hors de vue directe du pommier à x=3750)
      const sim2 = new SimMod.WorldSimulation({ seed });
      const young2 = sim2.addCreature({ id: 'jeune2', x: 3750, y: 1860, stage: 'bebe', seed: seed + 5 });
      young2.biology.state.hunger = 0.75;
      for (let t = 0; t < 100; t++) sim2.step(0.5);
      soloYoung.push(young2.stats.foodEaten > 0 ? 1 : 0);
    }
    const pass = avg(withAdult) >= 0.8 && avg(withAdult) >= avg(soloYoung);
    return {
      id: 9, name: 'Un jeune apprend en observant un adulte',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: { succesAvecAdulte: r3(avg(withAdult)), succesJeuneIsole: r3(avg(soloYoung)) }
    };
  }

  // --- TEST 10 : Associer un mot à un objet (avec désambiguïsation) ---
  function test10_WordObjectAssociation() {
    const activeAcc = [], frozenAcc = [];
    for (const seed of SEEDS) {
      for (const frozen of [false, true]) {
        const sim = new SimMod.WorldSimulation({ seed });
        const c = sim.addCreature({ id: 't10', x: 6400, y: 1860, seed, frozen });
        // Exposition dans des contextes variés pour désambiguïser "ballon" -> "ball"
        c.receivePlayerAction('teachWord', { word: 'ballon', concepts: ['ball', 'play', 'garden'] }, 1);
        c.receivePlayerAction('teachWord', { word: 'ballon', concepts: ['ball', 'happy'] }, 2);
        c.receivePlayerAction('teachWord', { word: 'ballon', concepts: ['ball', 'want'] }, 3);
        c.receivePlayerAction('teachWord', { word: 'ballon', concepts: ['ball', 'play'] }, 4);
        c.receivePlayerAction('teachWord', { word: 'faim', concepts: ['hungry', 'eat'] }, 5);
        c.receivePlayerAction('teachWord', { word: 'faim', concepts: ['hungry'] }, 6);
        c.receivePlayerAction('teachWord', { word: 'moi', concepts: ['self'] }, 7);

        const comp = c.language.comprehend('ballon');
        const topIsBall = comp.ranked.length > 0 && comp.ranked[0].concept === 'ball' && comp.ranked[0].confidence >= 0.60;
        c.biology.state.hunger = 0.85;
        const utt = c.language.produceUtterance({ bioState: c.biology.state }, c.rng);
        const spokeMeaningful = utt.toLowerCase().includes('faim');

        if (!frozen) activeAcc.push(topIsBall && spokeMeaningful ? 1 : 0);
        else frozenAcc.push(topIsBall ? 1 : 0);
      }
    }
    const pass = avg(activeAcc) === 1.0 && avg(frozenAcc) === 0.0;
    return {
      id: 10, name: 'Associer un mot à un objet et produire une expression',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: { precisionActif: r3(avg(activeAcc)), precisionGele: r3(avg(frozenAcc)) }
    };
  }

  // --- TEST 11 : Conserver ses acquis après sauvegarde et rechargement ---
  function test11_SaveAndRestore() {
    let allExact = true;
    let maxBytes = 0;
    for (const seed of SEEDS) {
      const sim = new SimMod.WorldSimulation({ seed });
      const c = sim.addCreature({ id: 't11', x: 2580, y: 1860, seed });
      c.biology.state.hunger = 0.80;
      for (let t = 0; t < 80; t++) sim.step(0.5);
      c.receivePlayerAction('teachWord', { word: 'pomme', concepts: ['food'] }, 81);
      c.receivePlayerAction('teachWord', { word: 'pomme', concepts: ['food'] }, 82);
      c.receivePlayerAction('pet', { perception: sim.buildPerception(c) }, 83);

      const savedStr = SaveState.serializeWorld(sim);
      const sz = SaveState.measurePayloadBytes(savedStr);
      if (sz.utf16Bytes > maxBytes) maxBytes = sz.utf16Bytes;

      const restored = SaveState.deserializeWorld(savedStr);
      const rc = restored.getCreature('t11');

      const wMatch = Math.abs(rc.brain.W_ho[0] - c.brain.W_ho[0]) < 0.002;
      const foodMatch = Boolean(rc.memory.findBestResource('food', rc.x, rc.y)) === Boolean(c.memory.findBestResource('food', c.x, c.y));
      const wordMatch = (rc.language.comprehend('pomme').ranked[0] && rc.language.comprehend('pomme').ranked[0].concept === 'food');
      const trustMatch = Math.abs(rc.memory.longTerm.player.trust - c.memory.longTerm.player.trust) < 0.01;
      if (!(wMatch && foodMatch && wordMatch && trustMatch)) allExact = false;
    }
    return {
      id: 11, name: 'Persistance complète après sauvegarde et rechargement',
      verdict: allExact ? 'PASS' : 'FAIL',
      metrics: { integriteToutesGraines: allExact, tailleMaxUTF16Octets: maxBytes }
    };
  }

  // --- TEST 12 : Un descendant hérite de caractéristiques parentales (sans copie mémoire) ---
  function test12_GeneticInheritanceNoMemoryCopy() {
    const inheritedOk = [], memoryClean = [];
    for (const seed of SEEDS) {
      const rng = Genetics.createRNG(seed);
      const pA = new Genetics.Genome({ genes: { curiosity: 0.90, thermosensitivity: 0.85, playfulness: 0.88 }, rng });
      const pB = new Genetics.Genome({ genes: { curiosity: 0.86, thermosensitivity: 0.82, playfulness: 0.84 }, rng });
      const childG = Genetics.Genome.reproduce(pA, pB, { rng, parentAId: 'pA', parentBId: 'pB' });

      const sim = new SimMod.WorldSimulation({ seed });
      const child = sim.addCreature({ id: 'child', genome: childG, stage: 'bebe', x: 1500, y: 780, seed: seed + 99 });

      const closeCur = Math.abs(child.genome.get('curiosity') - 0.88) < 0.20;
      const closeTherm = Math.abs(child.genome.get('thermosensitivity') - 0.835) < 0.20;
      const genInc = child.genome.generation === 2;
      const noCopiedMem = Object.keys(child.memory.spatial.resources).length === 0 &&
                          Object.keys(child.language.wordToConcept).length === 0;
      inheritedOk.push(closeCur && closeTherm && genInc ? 1 : 0);
      memoryClean.push(noCopiedMem ? 1 : 0);
    }
    const pass = avg(inheritedOk) >= 0.8 && avg(memoryClean) === 1.0;
    return {
      id: 12, name: 'Héritage génétique parental sans copie culturelle magique',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: { tauxHeritageCoherent: r3(avg(inheritedOk)), tauxMemoireViergeNaissance: r3(avg(memoryClean)) }
    };
  }

  // --- TEST 13 : Mutations sur 10 générations sans dysfonctionnement systématique ---
  function test13_MultiGenMutationsViable() {
    let totalChildren = 0, viableChildren = 0, variedCount = 0;
    for (const seed of SEEDS) {
      const rng = Genetics.createRNG(seed);
      let gA = new Genetics.Genome({ seed, rng });
      let gB = new Genetics.Genome({ seed: seed + 17, rng });
      const g0Cur = gA.get('curiosity');

      for (let gen = 0; gen < 10; gen++) {
        const child = Genetics.Genome.reproduce(gA, gB, { rng });
        totalChildren++;
        if (child.isViable()) viableChildren++;
        if (Math.abs(child.get('curiosity') - g0Cur) > 0.01) variedCount++;
        gA = gB;
        gB = child;
      }
    }
    const pass = viableChildren === totalChildren && variedCount > totalChildren * 0.5;
    return {
      id: 13, name: 'Mutations multi-générations viables et variées (10 gén.)',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: { enfantsTestes: totalChildren, viables: viableChildren, variationsObservees: variedCount }
    };
  }

  // --- TEST 14 : Arbitrage entre plusieurs besoins contradictoires ---
  function test14_ArbitrateCompetingNeeds() {
    let sleepOverExplore = 0, fleeOverFood = 0, eatOverPlay = 0;
    for (const seed of SEEDS) {
      const sim = new SimMod.WorldSimulation({ seed });
      const c = sim.addCreature({ id: 't14', x: 2580, y: 1860, seed });
      // Cas 1 : Fatigue extrême (0.95) vs Curiosité moyenne (0.45)
      c.biology.state.fatigue = 0.95; c.biology.neuro.melatonin = 0.90; c.biology.state.curiosity = 0.45;
      c.biology.state.hunger = 0.10; c.biology.state.pain = 0.0;
      const d1 = c.decide(sim.buildPerception(c), 1);
      if (d1.probs[8] + d1.probs[7] > d1.probs[2]) sleepOverExplore++;

      // Cas 2 : Danger immédiat + douleur (0.85) vs Faim modérée (0.45)
      c.x = 5200; c.y = 1860;
      c.biology.state.fatigue = 0.15; c.biology.state.pain = 0.85; c.biology.state.stress = 0.85;
      c.biology.state.hunger = 0.45;
      const d2 = c.decide(sim.buildPerception(c), 2);
      if (d2.probs[21] > d2.probs[3]) fleeOverFood++;

      // Cas 3 : Faim critique (0.92) à côté de nourriture vs Jeu modéré (0.40)
      c.x = 2590; c.y = 1860;
      c.biology.state.pain = 0.0; c.biology.state.stress = 0.10;
      c.biology.state.hunger = 0.92; c.biology.state.playDrive = 0.40;
      const d3 = c.decide(sim.buildPerception(c), 3);
      if (d3.probs[4] > d3.probs[9]) eatOverPlay++;
    }
    const n = SEEDS.length;
    const pass = sleepOverExplore >= n - 1 && fleeOverFood >= n - 1 && eatOverPlay >= n - 1;
    return {
      id: 14, name: 'Arbitrage entre besoins contradictoires',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: {
        sommeilVsExploration: `${sleepOverExplore}/${n}`,
        fuiteVsFaim: `${fleeOverFood}/${n}`,
        mangerVsJeu: `${eatOverPlay}/${n}`
      }
    };
  }

  // --- TEST 15 : Stabilité longue durée (3000 ticks, aucun NaN, poids bornés) ---
  function test15_LongRunStability() {
    let anyNaN = false, anyOutOfBounds = false, maxWeight = 0;
    const sim = new SimMod.WorldSimulation({ seed: 2026 });
    sim.addCreature({ id: 'long1', x: 2500, y: 1860, seed: 2026 });
    sim.addCreature({ id: 'long2', x: 6400, y: 1860, seed: 2027 });

    for (let t = 0; t < 3000; t++) {
      sim.step(0.5);
    }
    for (const c of sim.creatures) {
      for (let i = 0; i < c.brain.W_ho.length; i++) {
        const w = c.brain.W_ho[i];
        if (!Number.isFinite(w)) anyNaN = true;
        if (Math.abs(w) > 3.001) anyOutOfBounds = true;
        if (Math.abs(w) > maxWeight) maxWeight = Math.abs(w);
      }
      for (const k of Object.keys(c.biology.state)) {
        const v = c.biology.state[k];
        if (!Number.isFinite(v) || v < 0 || v > 1) anyOutOfBounds = true;
      }
    }
    const pass = !anyNaN && !anyOutOfBounds;
    return {
      id: 15, name: 'Stabilité longue durée (3000 ticks)',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: { anyNaN, anyOutOfBounds, maxAbsWeight: r3(maxWeight), violationsNav: sim.violationCount }
    };
  }

  // --- TEST 16 : Résistance aux boucles absurdes / exploitation de récompenses ---
  function test16_AntiExploitLoops() {
    const sim = new SimMod.WorldSimulation({ seed: 42 });
    const c = sim.addCreature({ id: 't16', x: 10600, y: 2940, seed: 42 });
    const snap = c.biology.snapshot();
    const rewards = [];
    for (let k = 0; k < 10; k++) {
      const rInfo = c.learner.computeReward(snap, snap, 0.50, {
        tick: k + 1, actionId: 14, targetId: 'bouton_machines', zoneId: 'salle_machines'
      });
      rewards.push(rInfo.total);
    }
    const first = rewards[0];
    const last = rewards[rewards.length - 1];
    const decayed = last < first * 0.25 && last < 0;
    const pass = decayed && c.learner.loopPenaltiesTriggered >= 1;
    return {
      id: 16, name: 'Protection contre les boucles de récompenses infinies',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: {
        recompense1erEssai: r3(first),
        recompense10eRepetition: r3(last),
        penalitesBoucleDeclenchees: c.learner.loopPenaltiesTriggered
      }
    };
  }

  // --- TEST 17 : Respect strict du graphe de navigation (0 violation) ---
  function test17_NavigationConstraints() {
    let totalViolations = 0;
    let lockedDoorBlocked = true;
    for (const seed of SEEDS) {
      const sim = new SimMod.WorldSimulation({ seed });
      // Vérifie qu'une porte verrouillée bloque le chemin avant déverrouillage
      const blockedPath = sim.nav.findPath(10600, 2940, 12800, 2940);
      // Passage possible uniquement via ascenseur (coût élevé), jamais direct à travers porte verrouillée
      if (blockedPath && blockedPath.some((wp) => wp.doorId === 'passage_secret_ruines')) {
        lockedDoorBlocked = false;
      }
      sim.addCreature({ id: 'nav1', x: 1500, y: 780, seed });
      sim.addCreature({ id: 'nav2', x: 6400, y: 1860, seed: seed + 2 });
      sim.addCreature({ id: 'nav3', x: 2000, y: 2940, seed: seed + 3 });
      for (let t = 0; t < 300; t++) sim.step(0.5);
      totalViolations += sim.violationCount;
    }
    const pass = totalViolations === 0 && lockedDoorBlocked;
    return {
      id: 17, name: 'Respect strict du graphe de navigation (murs, sols, portes)',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: { violationsTotales: totalViolations, porteVerrouilleeRespectee: lockedDoorBlocked }
    };
  }

  // --- TEST 18 : Performances mesurées avec 2, 10, 25 et 50 créatures ---
  function test18_PerformanceBenchmarks() {
    const sizes = [2, 10, 25, 50];
    const benchmarks = [];
    for (const n of sizes) {
      const sim = new SimMod.WorldSimulation({ seed: 42 });
      sim.cameraRect = { x: 0, y: 0, w: 3840, h: 3240 }; // Simule caméra réelle (LOD hors-caméra actif)
      const xs = [1500, 2600, 6400, 8400, 10900, 2200, 5800, 12800];
      const ys = [780, 1860, 1860, 1860, 1860, 2940, 2940, 2940];
      for (let i = 0; i < n; i++) {
        sim.addCreature({ id: 'p_' + i, x: xs[i % xs.length], y: ys[i % ys.length], seed: 100 + i });
      }
      const steps = 60;
      const t0 = nowMs();
      for (let s = 0; s < steps; s++) sim.step(0.5);
      const elapsedMs = nowMs() - t0;
      const saveStr = SaveState.serializeWorld(sim);
      const sz = SaveState.measurePayloadBytes(saveStr);
      const memMB = (typeof process !== 'undefined' && process.memoryUsage)
        ? Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 100) / 100
        : null;

      benchmarks.push({
        population: n,
        totalMs60Ticks: r3(elapsedMs),
        msPerTick: r3(elapsedMs / steps),
        saveUtf8Bytes: sz.utf8ApproxBytes,
        saveUtf16Bytes: sz.utf16Bytes,
        heapUsedMB: memMB
      });
    }
    const pass = benchmarks.every((b) => b.msPerTick < 100 && b.saveUtf16Bytes < 3 * 1024 * 1024);
    return {
      id: 18, name: 'Mesure des performances (2, 10, 25, 50 créatures)',
      verdict: pass ? 'PASS' : 'FAIL',
      metrics: { benchmarks }
    };
  }

  function runAllTests() {
    const tests = [
      test01_LearnFoodLocation,
      test02_ReturnToFoodAutonomously,
      test03_AdaptToMovedFood,
      test04_IdenticalCreaturesDiverge,
      test05_LearnElevator,
      test06_AvoidDanger,
      test07_ToyPreference,
      test08_RememberPeer,
      test09_SocialObservationalLearning,
      test10_WordObjectAssociation,
      test11_SaveAndRestore,
      test12_GeneticInheritanceNoMemoryCopy,
      test13_MultiGenMutationsViable,
      test14_ArbitrateCompetingNeeds,
      test15_LongRunStability,
      test16_AntiExploitLoops,
      test17_NavigationConstraints,
      test18_PerformanceBenchmarks
    ];
    const results = [];
    let passedCount = 0;
    let failedCount = 0;

    for (const fn of tests) {
      const res = fn();
      results.push(res);
      if (res.verdict === 'PASS') passedCount++;
      else failedCount++;
    }
    return {
      version: '0.3.0',
      seeds: SEEDS,
      total: results.length,
      passedCount,
      failedCount,
      results
    };
  }

  function formatReportText(report) {
    const lines = [];
    lines.push(`=== L'ŒUF IA v0.3 — RAPPORT CRASH-TESTS (${report.passedCount}/${report.total} PASS) ===`);
    lines.push(`Graines : [${report.seeds.join(', ')}]`);
    for (const r of report.results) {
      lines.push(`[${r.verdict}] Test ${String(r.id).padStart(2, '0')} — ${r.name}`);
      lines.push(`       ${JSON.stringify(r.metrics)}`);
    }
    return lines.join('\n');
  }

  return { runAllTests, formatReportText, SEEDS };
});
