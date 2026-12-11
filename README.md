# Nous deux

Jeux de couple en direct : chacun joue sur son téléphone, les réponses se révèlent quand tout le monde a répondu, et une analyse résume la relation.

**Jeux :** Test de fidélité, Tu me connais ?, Les 36 questions, Action ou vérité, Je n'ai jamais, Même longueur d'onde, Qui de nous deux ?, Blind test amoureux, Défi des compliments, Écris-le en emojis, Énigmes.

**Fonctions :**
- comptes avec prénom, nom, email et mot de passe (bcrypt), session dans un cookie sécurisé ;
- confirmation de l'email, mot de passe oublié par email ;
- parties avec un code unique (`ND-XXXXX`), lien d'invitation qui fait entrer directement dans la partie, invitation par email ;
- suivi en direct (rafraîchissement toutes les 1,5 s) ; on ne voit la réponse de l'autre qu'après avoir répondu ;
- scores (complicité, fidélité, connaissance), analyse intelligente avec l'API Claude (facultatif), résultats envoyés par email ;
- un seul administrateur, défini par `ADMIN_EMAIL` : tableau de bord, recherche, statistiques, toutes les réponses.

## Technologies

- **Interface :** React 18 + Vite, mobile d'abord (cartes à glisser, barre d'onglets, style application de rencontre)
- **Serveur :** Node.js (fonction serverless Vercel), Upstash Redis, bcrypt, sessions JWT, nodemailer
- **Analyse :** API Claude (facultatif)

## Structure

```
src/                React : App.jsx, lib.jsx, styles.css
src/screens/        Auth, Discover (cartes), MyGames, Profile, GameRoom (partie en direct), Admin
shared/content.js   questions et calculs, partagés entre React et le serveur
api/index.js        API (une seule fonction Vercel)
lib/                stockage Redis, sessions, emails, analyse
vite.config.js      en développement, l'API tourne dans le serveur Vite
```

## Lancer en local

```bash
npm install
cp .env.example .env   # puis remplis les valeurs
npm run dev            # http://localhost:3000 (interface + API)
```

Sans Redis configuré, les données sont gardées en mémoire et disparaissent à l'arrêt du serveur.

## Déployer sur Vercel

1. Sur [vercel.com](https://vercel.com), **Add New > Project**, importe ce dépôt GitHub. Vercel détecte Vite tout seul (build : `npm run build`, dossier : `dist`).
2. Dans le projet, **Storage** (ou **Marketplace**) > **Upstash Redis** > crée une base et relie-la au projet. Les variables `KV_REST_API_URL` et `KV_REST_API_TOKEN` sont ajoutées toutes seules.
3. Dans **Settings > Environment Variables**, ajoute :

| Variable | Valeur |
| --- | --- |
| `JWT_SECRET` | 32 caractères aléatoires ou plus (`openssl rand -base64 48`) |
| `ADMIN_EMAIL` | ton email : ce compte sera le seul administrateur |
| `APP_URL` | l'adresse du site, ex. `https://nous-deux.vercel.app` |
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `587` |
| `SMTP_SECURE` | `false` |
| `SMTP_USER` | ton adresse Gmail |
| `SMTP_PASS` | un mot de passe d'application Gmail |
| `SMTP_FROM` | `Nous deux <ton.adresse@gmail.com>` |
| `ANTHROPIC_API_KEY` | facultatif, pour l'analyse intelligente |

4. **Deployments > Redeploy** pour prendre en compte les variables.
5. Inscris-toi sur le site avec l'email `ADMIN_EMAIL`, puis clique le lien reçu par email : le bouton **Tableau de bord** apparaît.

Vérification rapide : `https://ton-site/api/health` indique si l'email, l'IA et l'admin sont configurés.

## Sécurité

- Les secrets restent dans les variables d'environnement, jamais dans le code (`.env` est ignoré par Git).
- Mots de passe hachés avec bcrypt ; sessions en cookie `HttpOnly`, `Secure`, `SameSite=Lax`, invalidées après un changement de mot de passe.
- Le rôle admin est vérifié côté serveur : il faut l'email `ADMIN_EMAIL` **et** que cet email soit confirmé.
- Limites d'essais sur la connexion, l'inscription, les emails et l'analyse.
- Les écritures n'acceptent que du JSON venant du site lui-même (protection CSRF).
