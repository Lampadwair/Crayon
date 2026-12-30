# Crayon

L'actu regroupée par sujet, à partir des flux RSS publics des médias. Sans IA, sans compte, sans mesure d'audience.

## Fonctionnement

- GitHub Actions lit les flux trois fois par heure, de 4 h à 22 h UTC, regroupe les articles et met le site en ligne.
- Le site n'affiche que le titre, un court extrait et un lien vers l'éditeur. Les articles expirent après 72 h et ne sont pas enregistrés dans la branche principale.
- Les choix de la lectrice (thèmes, médias, sujets suivis, articles gardés) restent dans son navigateur.

## Ajouter une source

Ajouter une entrée dans `sources.json`. Chaque élément de `flux` est une liste d'adresses de secours : la première qui répond est utilisée. Une source muette disparaît du site et son erreur figure dans le journal de l'action.

Vérifier les conditions d'utilisation du flux avant de l'ajouter : certains sont réservés à un usage personnel.

## En local

    node --test
    node scripts/publier.mjs              # collecte puis aperçu sur http://localhost:8080
    node scripts/publier.mjs --en-ligne   # collecte puis envoi sur la branche gh-pages

La branche `gh-pages` ne contient que la dernière édition, remplacée à chaque envoi.

## À savoir

- GitHub suspend les tâches planifiées d'un dépôt public après 60 jours sans activité. Il suffit de les réactiver dans l'onglet Actions.
- Les alertes n'arrivent que si l'app est ouverte, même en arrière-plan.
