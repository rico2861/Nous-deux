# Tests de bout en bout

Chaque script joue de vraies parties à deux (ou trois) joueurs dans Chromium, via l'écran et l'API, sur une base en mémoire.

```
pip install playwright && python -m playwright install chromium
npm run e2e              # tout
npm run e2e -- rps know  # seulement certains jeux
```

Captures d'écran : `tests/e2e/shots/` (ignoré par Git). Un script réussit s'il se termine sans erreur et affiche `erreurs []` (aucune erreur JavaScript).
