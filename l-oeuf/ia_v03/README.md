# L'Œuf — Moteur d'Intelligence Artificielle Autonome (IA_v0.3)

Moteur de vie artificielle autonome, 100 % local en JavaScript navigateur, inspiré de *Creatures 1 & 2* et modernisé autour d'un réseau neuronal récurrent Actor-Critic, d'une biologie couplée, d'une mémoire à 5 systèmes, d'une génétique diploïde, d'une intelligence sociale par observation et d'un langage associatif local.

---

## Architecture des fichiers livrés

| Fichier | Rôle |
| :--- | :--- |
| `brain.js` | Réseau neuronal récurrent Actor-Critic (`32 → 32 tanh + 16 récurrents à porte → 24 softmax + Critic V(s)`), sérialisation Int16 Base64 (`w16b64`). |
| `learning.js` | Apprentissage par renforcement TD($\lambda$) à traces d'éligibilité (récompenses différées), récompenses homéostatiques réelles, anti-boucles et mode témoin gelé (`frozen`). |
| `memory.js` | 5 mémoires bornées (court terme, associative, spatiale avec invalidation si ressource déplacée, sociale, long terme + relation joueur), consolidation et oubli. |
| `biology.js` | 16 variables physiologiques/affectives couplées + 4 neuromodulateurs (dopamine, cortisol, ocytocine, mélatonine) + émotions visibles émergentes. |
| `genetics.js` | Génome diploïde (18 gènes), recombinaison méiotique, mutations bornées, neuroévolution des biais initiaux avec ancre de viabilité (aucune copie de mémoire culturelle). |
| `social.js` | Reconnaissance individuelle, affinités, jeu, soin aux jeunes, défense de ressources et imitation sociale réelle par observation visuelle. |
| `language.js` | Langage associatif local bilingue FR/EN (matrice Hebbienne mot ↔ concept, désambiguïsation contextuelle, lapsus précoces et production d'énoncés courts). |
| `navigation.js` | Graphe A* strict calé sur `monde_v0.3` (`15 360 × 3 240 px`, créatures `135 px`, 10 sols, 3 ascenseurs, téléphérique, wagonnet, 3 portes) + `validatePosition()`. |
| `creature_ai.js` | Coordination générale de l'individu, fréquences adaptatives (LOD hors-caméra) et API de diagnostic scientifique (`getDiagnostics()`). |
| `simulation.js` | Simulateur autonome des 14 secteurs du monde (Yggdrasil, Jardin, Serre, Ruches, Téléphérique, Basket, Aquarium, Rivage, Mine, Laboratoire, Salle des machines, Grotte, Ruines, Phare). |
| `save_state.js` | Sauvegarde et restauration JSON versionnées + mesure UTF-8 / UTF-16. |
| `cerveau.json` | Paramètres neuronaux et fréquences multi-niveaux. |
| `genome_schema.json` | Définition des 18 gènes et paramètres de neuroévolution. |
| `actions.json` | Table des 24 actions et mapping animations. |
| `rewards.json` | Poids homéostatiques, récompenses d'événements et garde-fous anti-exploitation. |
| `vocabulaire.json` | 43 concepts ancrés en français et en anglais. |
| `test_ai.js` | Suite automatisée des 18 crash-tests (Node.js et navigateur). |
| `demo_simulation.html` | Démonstrateur hors ligne (Canvas navigable + inspecteur scientifique + lanceur des 18 tests). |
| `API_GRAVITY.md` | Documentation d'intégration prête pour Gravity. |
| `RAPPORT_TESTS.md` | Résultats mesurés, méthodologie et limites honnêtes. |

---

## Exécuter le démonstrateur et les tests

1. **Dans un navigateur (zéro installation) :** ouvrir directement `demo_simulation.html`, observer les créatures, tester le bouton *Mode Actif / Cerveau Gelé*, déplacer la nourriture, enseigner des mots et cliquer sur **« Lancer les 18 Crash-Tests »**.
2. **En ligne de commande (Node.js) :** exécuter `node test_ai.js` dans le dossier `IA_v0.3/` pour obtenir les verdicts PASS/FAIL et les temps CPU / Heap V8 natifs sur ta machine.
