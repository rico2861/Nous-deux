# Nous deux

Jeux de couple en direct : chacun joue sur son téléphone, les réponses se révèlent quand tout le monde a répondu, et une analyse résume la relation.

**Jeux :** 25 questions (devinette façon messagerie), Défi photo, jeux tendance (Tu m'aimerais encore si…, Red flag, Ceci ou cela, Date night M.A.S.H., Devine le chiffre, 5-4-3-2-1), jeux Coquin 18+ (Flirt entre crush, Action ou vérité coquin, Tu préfères version coquine), Test de fidélité, Tu me connais ?, Les 36 questions, Action ou vérité, Je n'ai jamais, Même longueur d'onde, Qui de nous deux ?, Blind test amoureux, Défi des compliments, Écris-le en emojis, Énigmes.

**Fonctions :**
- inscription en 3 champs (prénom, email, mot de passe ; bcrypt), session dans un cookie sécurisé ;
- pas de confirmation d'email : compte prêt tout de suite, email de bienvenue ; mot de passe oublié par email ;
- parties avec un code unique (`ND-XXXXX`), lien d'invitation qui fait entrer directement dans la partie, invitation par email ;
- suivi en direct (rafraîchissement toutes les 1,5 s) ; on ne voit la réponse de l'autre qu'après avoir répondu ;
- scores (complicité, fidélité, connaissance), analyse intelligente intégrée (aucun service extérieur), résultats envoyés par email ;
- un compte administrateur dédié (`ADMIN_EMAIL` + `ADMIN_PASSWORD`) : tableau de bord, recherche, statistiques, toutes les réponses.

## Technologies

- **Interface :** React 18 + Vite, mobile d'abord (cartes à glisser, barre d'onglets, style application de rencontre)
- **Serveur :** Node.js (fonction serverless Vercel), Postgres Supabase (`pg`), bcrypt, sessions JWT, nodemailer
- **Analyse :** moteur intégré `lib/brain.js` (portrait, idées de connexion, assistant admin, briefing, analyse de partie)

## Structure

```
src/                React : App.jsx, lib.jsx, styles.css
src/screens/        Auth, Discover (cartes), MyGames, Profile, GameRoom (partie en direct), Admin
shared/content.js   questions et calculs, partagés entre React et le serveur
api/index.js        API (une seule fonction Vercel)
lib/db.js           connexion Postgres + création automatique des tables
lib/schema.js       tables (aussi dans db/schema.sql)
lib/mail.js         emails personnalisés
lib/                sessions, analyse
vite.config.js      en développement, l'API tourne dans le serveur Vite
```

## Lancer en local

```bash
npm install
cp .env.example .env   # puis remplis les valeurs
npm run dev            # http://localhost:3000 (interface + API)
```

Sans `DATABASE_URL`, une vraie base Postgres tourne en mémoire (PGlite) : pratique pour tester, mais vidée à l'arrêt.

## Déployer sur Vercel

1. Sur [vercel.com](https://vercel.com), **Add New > Project**, importe ce dépôt GitHub. Vercel détecte Vite tout seul (build : `npm run build`, dossier : `dist`).
2. Dans Supabase, **Connect** > **Transaction pooler** : copie l'adresse (port 6543). C'est ta `DATABASE_URL`. Rien d'autre à faire : les tables se créent toutes seules dans le schéma `nous_deux`.
3. Dans **Settings > Environment Variables**, ajoute :

| Variable | Valeur |
| --- | --- |
| `DATABASE_URL` | la connexion Supabase (étape 2) |
| `JWT_SECRET` | 32 caractères aléatoires ou plus (`openssl rand -base64 48`) |
| `ADMIN_EMAIL` | l'email du compte administrateur (ex. `admin@nous-deux.app`) |
| `ADMIN_PASSWORD` | son mot de passe (10 caractères minimum) |
| `APP_URL` | l'adresse du site, ex. `https://nous-deux.vercel.app` |
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `587` |
| `SMTP_SECURE` | `false` |
| `SMTP_USER` | ton adresse Gmail |
| `SMTP_PASS` | un mot de passe d'application Gmail |
| `SMTP_FROM` | `Nous deux <ton.adresse@gmail.com>` |
| `CRON_SECRET` | longue chaîne aléatoire, protège la tâche quotidienne |
| `R2_ACCOUNT_ID`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | stockage des photos (Cloudflare R2) |
| `R2_MEDIA_BUCKET` | compartiment **privé** pour les photos ; `R2_PREFIX` (par défaut `nous-deux`) range tout dans un dossier dédié |
| `RESEND_API_KEY`, `RESEND_FROM` | facultatif : emails via Resend (repli automatique sur SMTP) |

4. **Deployments > Redeploy** pour prendre en compte les variables.
5. Connecte-toi sur le site avec `ADMIN_EMAIL` et `ADMIN_PASSWORD` : tu arrives sur le **Tableau de bord**. Les comptes joueurs n'ont jamais accès à l'admin.

Vérification rapide : `https://ton-site/api/health` indique si la base, l'email et l'admin sont prêts.

## Tester l'envoi de photos

1. Mets les variables `R2_…` dans Vercel puis redéploie.
2. Ouvre `https://ton-site/api/health` : `"storage": true` doit s'afficher.
3. Connecte-toi en admin, carte **Tester l'envoi de photos** > **Lancer le test** : envoi, lecture par lien privé et suppression doivent être cochés.
4. Test réel : lance un **Défi photo** avec un autre compte (deuxième navigateur ou téléphone), envoyez chacun une photo ; elles s'affichent quand les deux ont répondu.

## Sécurité

Voir le document complet : [SECURITY.md](SECURITY.md).

- Les tables sont dans le schéma `nous_deux`, que l'API publique de Supabase n'expose pas, avec la sécurité par ligne (RLS) activée : seul le serveur y accède.

- Les secrets restent dans les variables d'environnement, jamais dans le code (`.env` est ignoré par Git).
- Mots de passe hachés avec bcrypt ; sessions en cookie `HttpOnly`, `Secure`, `SameSite=Lax`, invalidées après un changement de mot de passe.
- Rôles vérifiés côté serveur : `user` pour tous les joueurs, `admin` uniquement pour le compte défini par `ADMIN_EMAIL` + `ADMIN_PASSWORD`.
- Sans « Se souvenir de moi », la session et les données de l'onglet sont effacées à la fermeture du navigateur.
- Limites d'essais sur la connexion, l'inscription, les emails et l'analyse (stockées en base, partagées entre les serveurs).
- Réponses enregistrées de façon atomique : impossible de répondre deux fois ou de voir la réponse de l'autre avant d'avoir répondu.
- Emails : bienvenue, mot de passe oublié, alerte de changement de mot de passe, invitation, résultats.
- Les écritures n'acceptent que du JSON venant du site lui-même (protection CSRF).
