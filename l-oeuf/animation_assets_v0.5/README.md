# Animations L’Œuf v0.5

## Lot partagé

Le manifeste central `index.json` référence 82 spritesheets de base : locomotion/émotions (16), besoins/soin (16), objets/basket/machines (18) et social/petites bêtes/monde (32). Les fichiers sont séparés dans leurs sous-dossiers; chaque état contient son déclencheur et ses informations de lecture.

## Variantes par créature

- `lumi/` : 32 spritesheets dédiées, `index.json` complet, transparence, profil orthographique.
- `mina/` : variantes dédiées en cours de finition; attendre son manifeste et la correction de sa marche bipède avant activation.
- `gromo/` : utiliser les lots partagés comme référence actuelle.

Les spritesheets sont des sources destinées à l’intégration moteur. Elles ne sont pas encore reliées à la démo publiée. Le brief d’intégration est dans `HANDOFF_GRAVITY_START.md`.
