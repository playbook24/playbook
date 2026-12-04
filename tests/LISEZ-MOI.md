# Tests automatisés ORB Playbook

## Lancer les tests automatiquement (Windows PowerShell + Chrome)
Depuis la racine du projet :
```powershell
powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1
```
Le script :
1. Vérifie que tous les fichiers listés dans `sw.js` (`APP_FILES`) existent réellement et que `manifest.json` + les icônes PWA sont valides.
2. Lance un serveur HTTP local éphémère et ouvre `tests/runner.html` dans Chrome Headless pour exécuter les tests unitaires et d'intégration DOM/IndexedDB/Canvas.

## Lancer les tests dans le navigateur (visuel)
Démarrez un serveur local (ex: `npx serve .` ou extension Live Server) et ouvrez :
`http://localhost:<PORT>/tests/runner.html`
