# Nous Deux — Design System

**Play. Connect. Compete.** Plateforme de jeux multijoueurs, sombre par défaut, clair cohérent.

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/tokens.css` | Tokens centralisés : couleurs (bleu électrique, violet, indigo, cyan), surfaces clair/sombre, statuts, typographie, espacements (base 4), rayons, ombres, bordures, animations, couches, points de rupture |
| `src/styles.css` | Styles historiques des écrans et des jeux (alias de couleurs conservés : `--rose`, `--peach`…) |
| `src/ui.css` | Couche Design System chargée en dernier : états hover / active / focus / disabled, sidebar et navigation mobile, composants partagés |
| `src/components/ui.jsx` | Composants React réutilisables |
| `src/art.jsx` | Illustrations vectorielles (vignettes de jeux, mains, icônes, médailles, trophées) |

## Composants

| Composant | Usage |
|---|---|
| `PageHeader` | Surtitre, titre, description et actions d'une page (catalogue…) |
| `StatCard` + `.stat-grid` | Indicateurs chiffrés (accueil, wallet) |
| `EmptyState` | Écran vide avec une vraie action (wallet, classements, catalogue) |
| `LoadingSkeleton` | Chargement |
| `ConfirmProvider` / `useConfirm()` | Boîte de confirmation (remplace `window.confirm` dans les écrans joueur) |
| `WalletBalanceCard` | Solde disponible et bouton Déposer (accueil) |
| `GameCard` | Carte de jeu illustrée (accueil) |
| `PlayerCard` | Ligne joueur |
| `TournamentCard` | Ligne tournoi (accueil) |

La structure (`AppLayout`, `Sidebar`, `MobileNavigation`) reste dans `src/App.jsx` : barre latérale à partir de 960 px, barre de navigation inférieure en dessous. `Toast` est fourni par `ToastProvider` (`src/lib.jsx`).

## Points de rupture

mobile < 600 px · tablette 600–959 px · ordinateur ≥ 960 px · large ≥ 1440 px.
Vérifiés automatiquement à 320, 375, 430, 768, 1024, 1440 et 1920 px : `python3 tests/e2e/responsive.py` (joueur) et `python3 tests/e2e/admin-responsive.py` (administration), serveur `node tests/e2e/server.mjs` lancé.

## Règles

- Utiliser les tokens, jamais de couleur codée en dur dans un nouveau composant.
- Une classe nouvelle porte un nom unique (les anciens écrans utilisent déjà `.tile`, `.gcard`, `.pill`…).
- Animations courtes (`--dur`, `--ease`) ; `prefers-reduced-motion` les désactive.
- Pas d'emoji dans l'interface : icônes `Icon` (`src/lib.jsx`) et illustrations `src/art.jsx`.
