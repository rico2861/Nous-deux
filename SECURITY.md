# Sécurité et données personnelles : Nous deux

Ce document décrit comment l'application protège les comptes, les parties, les réponses et les photos.
Il sert de référence pour l'équipe et pour toute personne qui audite le projet.

## 1. Comptes et connexion

| Élément | Protection |
| --- | --- |
| Mot de passe | Haché avec bcrypt (coût 11). Jamais stocké ni renvoyé en clair, y compris à l'administrateur. |
| Session | Jeton signé (HS256, `JWT_SECRET` de 32 caractères minimum) dans un cookie `HttpOnly`, `Secure`, `SameSite=Lax`. Sans « Rester connecté », le cookie disparaît à la fermeture du navigateur (12 h max) ; avec, 30 jours. |
| Changement de mot de passe | Toutes les sessions ouvertes avant le changement deviennent invalides. Un email d'alerte est envoyé. |
| Mot de passe oublié | Lien à usage unique, valable 1 heure, stocké haché (SHA-256). La réponse ne révèle pas si l'email existe. |
| Essais | Limités par IP, par email + IP et par email (un inconnu ne peut pas bloquer le compte de quelqu'un). |
| Identité | Chaque compte a un identifiant unique (`u_…`) et un pseudo unique (insensible à la casse), modifiable. |

## 2. Rôles

- `user` : tous les joueurs.
- `admin` : uniquement le compte défini par `ADMIN_EMAIL` + `ADMIN_PASSWORD` (variables Vercel). Personne ne peut s'inscrire avec cet email ; le rôle est vérifié par le serveur à chaque requête.
- L'administrateur voit tous les comptes, toutes les parties, toutes les réponses et toutes les photos (pour la modération). Les joueurs en sont informés à l'inscription.
- L'administrateur observe une partie sans y être ajouté comme joueur.

## 3. Parties et réponses

- Un joueur ne voit la réponse de l'autre à une question qu'après avoir répondu lui-même.
- Une réponse ne peut pas être modifiée, et sa forme est vérifiée par le serveur (choix existant, longueur maximale…).
- 25 questions : le mot secret n'est jamais envoyé au joueur qui doit deviner ; 2 joueurs maximum.
- Limites de joueurs garanties même en cas d'arrivées simultanées (insertion conditionnelle en base).
- Les non-membres d'une partie ne voient ni les réponses, ni le mot secret, ni les photos.

## 4. Jeux « Coquin 18+ »

- Contenu suggestif, jamais explicite, destiné à des adultes consentants.
- Chaque joueur doit confirmer qu'il a 18 ans ou plus avant de créer, rejoindre ou voir une partie 18+. La confirmation est enregistrée et vérifiée par le serveur, pas seulement par l'interface.
- L'application **ne propose pas** d'échange de photos intimes ou de nudité : impossible de vérifier l'âge ni le consentement, et risque de diffusion ou de chantage.

## 5. Photos (défi photo)

| Étape | Protection |
| --- | --- |
| Avant l'envoi | La photo est réduite (1600 px, JPEG) dans le navigateur ; les métadonnées (position GPS, appareil) disparaissent. |
| Réception | Taille maximale 2,5 Mo ; le contenu réel est vérifié (JPEG, PNG ou WebP uniquement). |
| Stockage | Cloudflare R2, compartiment privé, clé unique `nous-deux/media/<partie>/<joueur>/<id>.<ext>`. Une ligne par photo dans la table `media` (identifiant unique, propriétaire, partie). |
| Lecture | Jamais de lien public : le serveur vérifie que la personne est membre de la partie (ou admin), puis donne un lien signé valable 5 minutes. |
| Suppression | Le propriétaire (ou l'admin) peut supprimer sa photo à tout moment : l'objet est effacé de R2. |
| Signalement | Chaque photo peut être signalée ; elle apparaît en tête du tableau de bord admin. |
| Règles | Pas de nudité, pas de contenu choquant, pas de photo d'une autre personne sans son accord. |

## 6. Protection de l'application

- CSRF : les écritures n'acceptent que du JSON venant du site lui-même (en-tête `Origin` vérifié).
- En-têtes : Content-Security-Policy stricte, HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (caméra, micro, position bloqués).
- L'API répond en `no-store` et n'est pas indexée.
- Base de données : tables dans le schéma `nous_deux` (non exposé par l'API publique Supabase), sécurité par ligne (RLS) activée, connexion chiffrée.
- `/api/health` n'affiche que des indicateurs, jamais de message d'erreur détaillé.
- Les compteurs d'essais et les liens expirés sont nettoyés automatiquement.
- Dépendances vérifiées avec `npm audit` (aucune vulnérabilité connue à la date de ce document).

## 7. Secrets

- Tous les secrets (base, sessions, emails, R2, Resend, tâche quotidienne) sont des variables d'environnement Vercel. Le fichier `.env` est exclu de Git.
- Tout secret écrit dans un message, une capture ou un ticket doit être considéré comme exposé et **changé** (régénéré) immédiatement.

## 8. Vérifier

```bash
npm test     # tests automatiques : sessions, rôles, réponses cachées, mot secret, 18+, photos…
npm audit    # vulnérabilités connues des dépendances
```

## 9. Signaler un problème de sécurité

Écris à l'administrateur du site en décrivant le problème, sans le publier. Il sera corrigé en priorité.
