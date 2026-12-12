# L’Œuf — démarrage intégration animations v0.5

Dossier des assets : `G:\Mon Drive\L''Œuf - YouTube Playables\READY_FOR_GRAVITY_v0.2\animation_assets_v0.5\`

## Commence l’intégration maintenant

1. Lis les `README.md` et `index.json` à la racine et dans chaque lot. Utilise leurs frames, grilles, déclencheurs et effets comme contrat de données.
2. Branche le lecteur de spritesheets au jeu et remplace les poses statiques de Gromo par des états animés pilotés par le jeu : `idle_breath`, `blink`, `look_lr`, marche/démarrage/arrêt, émotions, faim, recherche et prise de nourriture, manger/boire, caresse, sommeil et réveil.
3. Connecte les déclencheurs d’interaction aux contrôles existants : attraper/relâcher, nourriture, et basket. Les animations doivent montrer l’action et l’objet concerné; aucun état ne doit rester une simple image fixe si sa spritesheet existe.
4. Garde des animations différentes selon le comportement et selon l’état. Le personnage doit se déplacer réellement dans le monde pendant marche/course; ne déplace pas seulement l’image d’une pose debout.
5. Laisse les états manquants désactivés avec un fallback propre. Ne fabrique pas une animation à partir d’un fichier d’un autre personnage sans vérifier le rig et le profil.

## Assets présents maintenant

- `locomotion_emotions/` : 16 spritesheets communes, manifeste présent.
- `needs_care/` : 16 états de soins/besoins, manifeste présent.
- `objects_basket/` : 18 spritesheets d’objets, basket et machines, manifeste présent.
- `social_world/` : 32 spritesheets de comportements sociaux et petites bêtes, manifeste présent.
- `gromo/` : les états communs sont la référence immédiatement intégrable.
- `mina/` et `lumi/` : variantes propres générées en cours; consulte leurs fichiers et manifeste avant de les activer.

## Contrôle obligatoire pour Mina

Le fichier Mina `walk.png` actuellement présent vient d’une référence quadrupède; il n’est pas le cycle bipède demandé. Ne le branche pas comme marche finale. Utilise le rig bipède Mina et demande une marche bipède avant activation. Vérifie également chaque spritesheet : fond réellement transparent, cases alignées, même échelle et pieds sur une ligne de base cohérente.

## Livraison attendue

Fais démarrer l’intégration en jeu avec les fichiers valides disponibles, relie chaque animation à son déclencheur et à son effet, puis indique les fichiers de code touchés, les états opérationnels et les trous restants. Ne déclare pas les animations Mina/Lumi complètes avant contrôle des fichiers.
