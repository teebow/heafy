# Heafy Practice

PWA de suivi pour la Modern Metal Masterclass (JTC) : chrono de séance en 4 blocs, métronome, saisie des tempos propres, courbes de progression.

## Mettre en ligne (HTTPS obligatoire pour l'installation)

**GitHub Pages**
1. Crée un dépôt (ex. `heafy-practice`) et pousse ces fichiers à la racine.
2. Settings > Pages > Source : `Deploy from a branch`, branche `main`, dossier `/ (root)`.
3. Ouvre `https://<ton-user>.github.io/heafy-practice/` dans Chrome sur Android.

**Netlify Drop** (sans dépôt) : glisse le dossier sur https://app.netlify.com/drop depuis un ordinateur.

## Installer sur Android
Chrome > menu ⋮ > « Ajouter à l'écran d'accueil » (ou « Installer l'application »).

## Données
Stockées dans le navigateur du téléphone (localStorage). Onglet Exercices > Exporter pour faire une sauvegarde JSON.

## Mise à jour
Après modification, incrémente `CACHE` dans `sw.js` (`heafy-v2`…) pour forcer le rafraîchissement.
