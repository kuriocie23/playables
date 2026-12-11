# API_GRAVITY.md — Guide d'intégration L'Œuf IA v0.3

Ce document décrit exactement comment brancher le moteur `IA_v0.3` dans le moteur graphique de **L'Œuf** (YouTube Playables & Android) sans réécrire la logique d'intelligence artificielle.

---

## 1. Chargement des modules (Navigateur / ES5+ UMD ou Node.js)

Tous les modules sont compatibles **UMD** (`window.LOeufIA.*` en navigateur sans bundler, `require('./...')` sous Node.js) et ne nécessitent aucun serveur ni appel API externe.

```html
<script src="./ia_v03/genetics.js"></script>
<script src="./ia_v03/biology.js"></script>
<script src="./ia_v03/brain.js"></script>
<script src="./ia_v03/learning.js"></script>
<script src="./ia_v03/memory.js"></script>
<script src="./ia_v03/navigation.js"></script>
<script src="./ia_v03/social.js"></script>
<script src="./ia_v03/language.js"></script>
<script src="./ia_v03/creature_ai.js"></script>
<script src="./ia_v03/simulation.js"></script>
<script src="./ia_v03/save_state.js"></script>
```

---

## 2. Initialisation du monde et des créatures

Le graphe de navigation est déjà calé par défaut sur `monde_v0.3/sols.json` et `monde_v0.3/zones.json` (`15 360 × 3 240 px`, vue latérale stricte, échelle créature `135 px`). Tu peux aussi injecter directement ton JSON chargé :

```javascript
const IA = window.LOeufIA;

const sim = new IA.Simulation.WorldSimulation({
  seed: 2026,
  geometry: solsJsonChargeDepuisMondeV03 // optionnel : défaut déjà aligné sur monde_v0.3
});

const gromo = sim.addCreature({
  id: 'gromo',
  name: 'Gromo',
  x: 1500,
  y: 780,
  stage: 'adulte',
  seed: 101
});
```

---

## 3. Boucle de jeu & synchronisation caméra (LOD)

À chaque tick graphique (ou à pas fixe `dt = 0.05` à `0.5` s), transmets le rectangle visible de la caméra pour activer automatiquement la baisse de fréquence CPU sur les créatures hors écran (`2 Hz` à l'écran, `0.5 Hz` hors caméra) :

```javascript
function updateGame(dtSeconds, cameraRect) {
  sim.cameraRect = cameraRect; // { x, y, w, h }
  sim.step(dtSeconds);

  for (const c of sim.creatures) {
    // Coordonnées strictement garanties sur les sols ou transports actifs
    spriteOf(c.id).x = c.x;
    spriteOf(c.id).y = c.y;
    spriteOf(c.id).flipX = (c.facing < 0);

    // Animation et émotion prêtes pour les sprite sheets v0.2/v0.3
    const anim = c.currentAnimation;       // idle | marche | mange | dort | joue | danse | affection | bagarre | peur | rire
    const emotion = c.biology.lastEmotion; // joie | rire | danse | affection | curiosite | faim | fatigue | peur | pleurer | bagarre | bouder | malade
    const speech = c.lastUtterance;        // ex. "Moi faim." ou ""
  }
}
```

---

## 4. Interactions joueur & objets du monde

```javascript
// Position du curseur / de la main du joueur
sim.playerPosition = { x: worldCursorX, y: worldCursorY, active: true };

// Actions directes sur une créature sélectionnée
const perception = sim.buildPerception(creature);
creature.receivePlayerAction('pet',   { perception }, sim.tickCount);
creature.receivePlayerAction('feed',  { perception, targetId: 'pommier_jardin' }, sim.tickCount);
creature.receivePlayerAction('scold', { perception, targetId: 'essaim_abeilles' }, sim.tickCount);

// Enseigner un mot en contexte (concepts issus de vocabulaire.json)
creature.receivePlayerAction('teachWord', {
  word: 'ballon',
  concepts: ['ball', 'play']
}, sim.tickCount);

// Parler à la créature (retourne { comprehended, willComply })
const reply = creature.receivePlayerAction('speak', { text: 'ballon jouer' }, sim.tickCount);

// Déplacer dynamiquement une ressource (les créatures invalideront l'ancien lieu et ré-exploreront)
sim.moveObject('pommier_jardin', 4100, 1860);

// Ouvrir ou verrouiller une porte / passage secret
sim.nav.setDoorLocked('passage_secret_ruines', false);
```

---

## 5. Sauvegarde & restauration (YouTube Playables SDK `saveData` / `loadData`)

Les poids neuronaux sont compressés en **Int16 Base64 (`w16b64`, précision `0.0001`)**.

```javascript
// Sauvegarde (toujours APRÈS résolution de ytgame.game.loadData())
const jsonString = IA.SaveState.serializeWorld(sim);
const sizeInfo = IA.SaveState.measurePayloadBytes(jsonString);
// ~32 Ko UTF-16 par créature (~64 Ko pour 2 créatures, ~1,6 Mo pour 50 créatures < 3 MiB max SDK)
await ytgame.game.saveData(jsonString);

// Restauration intégrale (poids, mémoire récurrente, 5 mémoires, génome, vocabulaire, arbre)
const restoredSim = IA.SaveState.deserializeWorld(loadedJsonString);
```

---

## 6. Mode Scientifique (transparence du cerveau)

Appelle `creature.getDiagnostics()` pour alimenter un panneau d'inspection complet :
* `position` (`x, y, zoneId, facing`), `stage`, `emotion`, `animation`
* `selectedDecision` (`id, code`) et `competingMotivations` (triées par urgence)
* `biology` (16 états internes + 4 neuromodulateurs)
* `brain` (`hiddenActivity[32]`, `recurrentState[16]`, `actionProbs[24]`, `estimatedValue`)
* `learning` (`totalUpdates`, `cumulativeReward`, `loopPenaltiesTriggered`)
* `preferences`, `knownResources`, `knownDangers`, `knownTransports`, `socialBonds`, `playerRelation`, `vocabulary`, `lastUtterance`, `genome`
