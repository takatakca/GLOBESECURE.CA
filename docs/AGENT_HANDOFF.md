# GLOBESECURE.CA — RELÈVE OPÉRATIONNELLE

## Passe du 2026-12-10 (Taktak) — SMTP, caméra QR, Coolify

**Base vérifiée :** `main` = `010d6fb9bd82e8d026e9a12e21a6136b909bfa08` (CI `success`), PR #2 ouverte (docs, revue Trackforce, CI `verify` verte), aucune issue ouverte (#1 fermée « not_planned », rien de réalisé). Branche de cette passe : `taktak/smtp-camera-coolify-2026-12-10` — **non fusionnée, non déployée**.

Fait et vérifié localement (Node 22) :
1. **Resend retiré, SMTP seulement** (`lib/mailer.mjs`, nodemailer MIT-0) pour `/api/contact` et `/api/careers` ; pages et API utilisent la même décision `intakeReady()`. STARTTLS obligatoire par défaut, TLS ≥ 1.2, texte clair refusé hors relais local, destinataire unique validé (aucune injection d'en-tête), 201 seulement si le relais accepte le destinataire.
2. **Bogue corrigé :** l'en-tête `Permissions-Policy: camera=()` bloquait la caméra en production, donc le lecteur QR des rondes (`AgentPatrol.jsx`, `getUserMedia`) ne pouvait pas fonctionner. Désormais `camera=(self)` ; micro toujours bloqué.
3. **Prêt pour Coolify :** `Dockerfile` (tests + build dans l'image, non-root, HEALTHCHECK `/api/health`, SHA via `SOURCE_COMMIT`), `.dockerignore`, migrations incluses mais jamais lancées au démarrage. Image construite et testée le 2026-12-12 avec une image de base de substitution (voir « Reprise du 2026-12-12 » ci-dessous).
4. Preuves : `npm test` 84/84 ; `next build` OK ; serveur standalone compilé + relais SMTP local : soumission 201, candidature 201, deux messages reçus, `release` = SHA passé, en-tête caméra corrigé. Ajouté à la CI (`scripts/smoke-smtp.mjs`). **CI GitHub PR #3 : run `48584744343` sur `1d95477` = success** (tests, build, smoke HTTP, smoke SMTP, intégration PostgreSQL multi-tenant). Premier run `48583759468` échoué (403 : le smoke présentait l'origine locale au lieu de l'origine canonique — contrôle anti-CSRF correct) ; corrigé dans `1d95477`. Relire la CI du dernier commit avant fusion.

Non fait / bloqué (gestes propriétaire, `docs/OWNER_ACTIONS.md` G-01 à G-08) : accès Coolify, PostgreSQL Coolify, identifiants SMTP, client OIDC, approbation confidentialité, sauvegarde MochaHost, accord DNS. Le site LIVE globesecure.ca n'a pas été touché ; son SHA n'est pas lisible (`/api/health` refusé par robots à l'outil web).

### Reprise du 2026-12-12 ~14:10 EST (Taktak) — vérification Docker

- **Aucune réponse de Matt depuis le 2026-12-10 10:39** : `main` toujours `010d6fb`, PR #2 et #3 ouvertes sans commentaire ni revue, aucune issue nouvelle ; fichier maître hébergement Drive inchangé pour GlobeSecure (O-18 : reste chez MochaHost). G-01 à G-08 toujours en attente.
- **Dockerfile vérifié par un vrai `docker build` (Docker 29.9.3), fichier inchangé**, sur `9544c7c`. Limite : Docker Hub est refusé par le proxy de la session, donc `node:22-alpine` a été **remplacée localement** par une image de substitution construite avec le Node 22.23.5 de l'environnement (glibc) et deux petits scripts imitant `addgroup -S`/`adduser -S` de BusyBox. Le résultat prouve les étapes du Dockerfile, pas l'image Alpine officielle ; la taille mesurée (493 Mo) n'est **pas** représentative. Coolify, lui, tirera la vraie image.
- Preuves dans le conteneur : `npm test` 84/84 et `next build` OK **pendant** le build ; HEALTHCHECK → `healthy` ; processus sous l'utilisateur `app` (uid 100, non-root) ; `/api/health.release` = `9544c7cb889953a408f2b8f6b5a97975288448bf` (SHA exact) ; sans SMTP, soumission et carrières → 503 ; avec relais SMTP local → 201/201, deux destinataires reçus ; `Permissions-Policy: camera=(self), microphone=(), geolocation=(self)` ; `migrate-db.mjs --plan` liste 11 migrations sans connexion ; `--apply` sans garde-fous → refus explicite, code 1, aucune connexion ; aucune valeur secrète dans l'environnement ni l'historique de l'image.
- Non vérifié : image Alpine officielle, PostgreSQL dans un conteneur (image `postgres` aussi sur Docker Hub ; l'intégration PostgreSQL reste prouvée par la CI GitHub), vrai relais SMTP, OIDC TAKATAK.

### Point de contrôle du 2026-12-13 ~08:45 EST (Taktak)

- **Aucun changement depuis le 2026-12-12 19:35** : `main` = `010d6fb`, PR #2 = `fcf5ffd`, PR #3 = `f0d232a`, aucune revue ni commentaire de Matt, aucune issue nouvelle. Drive : fichier maître de coordination identique (contenu complet comparé) ; GlobeSecure toujours « réconciliation site en ligne à valider ». G-01/G-02 (Coolify, PostgreSQL) toujours en attente, **non contournés**.
- **Re-vérifié sur `f0d232a`** (Node 22.23.5) : `npm ci` OK, `npm test` 84/84, `next build` OK (avec `NEXT_PUBLIC_SITE_URL=https://globesecure.ca`, comme la CI), smoke SMTP sur le serveur compilé → soumission 201, candidature 201, deux destinataires reçus, `release` = `f0d232a9a51fe52effb6ab3cb1155297bffb14bd`, `camera=(self)`. CI GitHub du même SHA : run `49014236616` = success.
- **Prêtes à fusionner ensemble (si Matt dit oui)** : même base `010d6fb` ; GitHub `mergeable_state = clean` pour les deux ; aucun fichier commun (PR #2 = un seul document `docs/COMPETITIVE-REVIEW-AND-FINALIZATION-2026-12-06.md`) ; fusion simulée localement dans les deux ordres (#2 puis #3, #3 puis #2) **sans conflit et avec le même arbre final** `9feaf75`. Le document de la PR #2 exige le remplacement de Resend avant d'activer les formulaires : c'est ce que fait la PR #3 — aucune contradiction. Rien à corriger.
- Rien fait : aucune fusion, aucun déploiement, aucun DNS, aucun envoi externe.

**Prochaine action exacte :** dès G-01 + G-02 : créer l'app Coolify de staging, appliquer les migrations 001–011 avec garde-fous, vérifier `release`. Sinon, travail de code suivant sans propriétaire : P1 « tâches de site / post-orders » (PR #2), tenant-scopé, avec tests PostgreSQL.

---

**Mise à jour :** 15 octobre 2026, 23 h (heure de Montréal).
**Dépôt :** `takatakca/GLOBESECURE.CA` — branche `main`.
**Dernier commit technique avant cette relève :** `e7119793328dd068c498056ce7048e75619c104a`. Un nouveau SHA est créé par le présent commit documentaire : lire GitHub HEAD au prochain lancement.

## Dernière tâche terminée — rondes planifiées et signalement des contrôles manquants

Suite de la gestion des sites, agents et QR de sécurité déjà existante :

- Migration additive `011_patrol_schedule.sql` : planification d'un passage par point et affectation, fenêtre de tolérance de 5 à 120 minutes, annulation contrôlée et journal d'événements append-only.
- API de supervision `/api/supervision/patrol/schedule` : lecture des statuts calculés depuis PostgreSQL (`upcoming`, `due`, `overdue`, `completed`, `cancelled`, `suspended`), programmation et annulation des contrôles futurs, export CSV privé et protégé contre l'injection de formules.
- API agent `/api/agent/patrol/schedule` : chaque agent voit exclusivement les passages attendus de ses affectations, sans liste de tous les sites ou agents.
- Interfaces `PatrolScheduleManager.jsx` et `AgentPatrolSchedule.jsx` : planification, état des passages, compte des contrôles en retard, actualisation manuelle et export.
- Le passage n'est réputé confirmé que si le point, l'agent authentifié, la fenêtre d'échéance et l'affectation correspondent à un véritable scan enregistré. Une affectation annulée ou un point/site désactivé ne crée pas une fausse alerte de retard.
- **Les tableaux de bord actualisent automatiquement les échéances toutes les 60 secondes lorsque l'onglet reste visible**, et les alertes sont seulement affichées dans l'application et le CSV. Aucun SMS, courriel, push ou ordonnanceur distant n'est connecté ; ne pas présenter un affichage de retard comme une notification envoyée.
- Le modèle actuel limite un contrôle attendu à chaque `(affectation,point)` et un scan à chaque `(quart,point)`. Les rondes répétées au même point durant un même quart nécessiteront une évolution coordonnée du schéma et des règles d'anti-rejeu.

## Vérifications

La CI de référence avant le présent travail : `38792757570` (réussie).
- `38844177738` (migration 011 et tests unitaires), **réussie**.
- `38844162817` (API + scénarios PostgreSQL de planification), **réussie**.
- `38844303675` (statuts suspendus et tests multi-tenant), **réussie**.
- Le dernier lot CSV `f1b86824` et le présent commit documentaire doivent être **revérifiés** sur GitHub Actions avant de déclarer le SHA final valide.
- CI : `npm ci`, `npm test`, `npm run build`, démarrage Next.js standalone + smoke HTTP, `scripts/integration-assignments.mjs` avec PostgreSQL 16 jetable; `scripts/migrate-db.mjs --apply` deux fois pour tester l'idempotence des migrations 001–011.
- Tests couvrent rôles TAKATAK simulés, deux tenants, propriétaires de données, échéance réelle et volontairement dépassée en DB de test, scans réconciliés, annulations, suspension, et confidentialité CSV. Les tests CI ne prouvent **pas** une connexion au vrai fournisseur TAKATAK OIDC.

## 1er janvier 2027 — affectations de l’agent, brouillon lié à #9

Signé Codex 57244799 pour Taktak. [Réservation](https://github.com/takatakca/takatak-v1/issues/675#issuecomment-8293543091) et [suivi](https://github.com/takatakca/takatak-v1/issues/675#issuecomment-8293567117). Branche `codex/globesecure-agent-assignment-pages-57244799`, base `967891d926d2c54865a63202a2ff8182b9239464`, dernier commit de code `18616391c12c97cf09c3b93eaf00fe9bbaf779e6`.

Le bouton « Actualiser » et les boutons de page consultent le planning en lecture seule. L’inscription requiert toujours une action distincte. Les affectations dont le début remonte à sept jours au maximum et les quarts futurs restent visibles par pages de 100, y compris les annulations. L’ordre combine le début et l’identifiant. Si le repère a été réaffecté ou est sorti de la période, revenir à la première page.

À vérifier par Taktak après accord avec les scénarios unitaires et PostgreSQL jetables. Couvrir 102 entrées, les dates identiques, les autres agents et organisations, la page vide, les erreurs de lecture et l’absence de toute inscription au changement de page. Relecture statique seulement. Aucune exécution de tests, de build ou de CI, aucune inscription réelle, fusion ou livraison. G-01 à G-08 intacts.

### 1er janvier 2027 — complément de supervision du brouillon #15

Après `4aeb7e2`, dernier commit technique `00011d59309cc3ba5e88d9935de4b25e63461cae`. Les deux listes de planification avancent séparément, par pages de 200 au maximum. Le paramètre `after` désigne la dernière affectation consultée. Un repère invisible ou sorti de la fenêtre de 14 jours exige de revenir au début. Le paramètre `rosterPage` ne contient aucun identifiant d’agent. Des inscriptions concurrentes peuvent déplacer les lignes de l’annuaire. Dans ce cas, revenir à la première page.

Le formulaire conserve l’agent choisi même s’il n’est plus dans la page affichée. Le serveur valide toujours son inscription. Si la lecture des sites échoue, la consultation du planning reste possible et la saisie nécessite un site actif. Les opérations d’écriture et les limites métier n’ont pas changé. Les autres consommateurs du GET sans paramètres reçoivent toujours la première page.

Pour Taktak, vérifier `supervisor-assignment-page`, le scénario jetable de 204 agents et 203 affectations admissibles, les changements de page avec un mandat ouvert et le cloisonnement. Relecture statique uniquement. Accord visuel de Matt requis avant intégration. G-01 à G-08 intacts. — Signé Codex 57244799, 1er janvier 2027 à 19 h 45 HNE.

### 1er janvier 2027 — répertoire des sites et choix actif, brouillon #15

Après `0c0c7be`, dernier commit technique `929d19f7c81b0af83d18ae7fb26f86e09aeefb79`. Le répertoire et le choix actif de la planification utilisent des pages indépendantes de 100 sites ordonnées par nom et identifiant. La lecture vérifie le repère et le site choisi dans la même organisation. Une sélection hors page reste proposée uniquement si le site est encore actif. Un repère devenu indisponible exige de revenir au début. La vérification lors de l’écriture reste inchangée.

Le GET sans paramètres conserve son résultat complet ou son refus au-delà de 500 sites. Les autres écrans qui utilisent encore ce mode restent soumis à cette limite. Pour Taktak, vérifier `site-directory` et la série synthétique de 502 sites de `integration-assignments`, dont les 400 actifs. Vérifier aussi la navigation au clavier et la disparition d’un site actif entre deux consultations. Aucune exécution, création de site réelle, fusion ni livraison. Accord visuel de Matt et G-01 à G-08 intacts. — Signé Codex 57244799, 1er janvier 2027 à 19 h 50 HNE.

### Réaffectations concurrentes en supervision

Après `2df5185`, dernier commit technique `113458c7e4ac128e56479b76aefba466f6f68c63`. Le formulaire envoie la révision lue avec le mandat. Sous verrou, une seconde lecture du nombre de changements de ce mandat dans cette organisation permet de refuser une écriture périmée (409 STALE_ASSIGNMENT). Le formulaire conserve la saisie en comparaison et impose une réouverture. Le mécanisme suppose le journal cumulatif de la migration 008. Les anciens clients sans expectedRevision restent compatibles et ne bénéficient pas de ce contrôle. À vérifier sur base jetable avec deux superviseurs, un seul événement et une seule trace d’audit avant relecture.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 19 h 54 HNE.

### Historique des réaffectations

Après `c43ed48`, dernier commit technique `c51afbde591ca166be3faf722661f999a3f40000`. Lecture dans la fiche par pages de 100 avec les horaires avant et après, heure locale et décalage UTC. L’organisation, le mandat, le nombre de changements et la page sont lus dans une même requête. Une nouvelle modification entre deux pages impose de revenir au début (409). L’ancien appel sans page refuse toujours les historiques de plus de 100 entrées (422). À contrôler sur base jetable avec 103 changements, dates identiques, deux mandats et une nouvelle modification avant lecture de la suite.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 19 h 58 HNE.

### Heures exactes lors des réaffectations, brouillon #15

Après `9cb61f4`, dernier commit technique `2419df68a42c3b999191c637f104a5710ceb4bec`. Chaque borne conserve l’instant reçu à la milliseconde si la minute et son occurrence restent identiques. Le choix de la seconde occurrence modifie bien l’instant. Saisie de Montréal, limite de 16 heures écoulées et contrôle des dates avec décalage dans les deux API. L’agent, le superviseur et l’historique voient le même décalage UTC. Le champ MontrealMinuteField et le module montreal-clock sont identiques à ceux du #12. Aucune modification du verrou de révision, des droits ou de la base.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 04 HNE.

### Avis internes sur les affectations visibles, brouillon #15

Après `2ee4d80`, dernier commit technique `a182d653ff6189e04b0495092130be1b674355e4`. La lecture facultative view=updates fournit dans la même requête la page et le dernier changement de chaque mandat encore visible de cet agent. Dix avis au maximum sur sept jours, mention du dépassement, aucun acteur ou ancien contenu. Le portail relit chaque minute dans l’onglet visible, masque les données hors vue ou en erreur et limite la lecture à quinze secondes. Aucune diffusion externe, conservation locale ou inscription automatique. La lecture historique sans view est conservée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 08 HNE.

### Confirmation des affectations, brouillon #15

Après `ebe1ad7`, dernier commit technique `951388ab6093290e3e6db923522eafeb63cb9265`. Le formulaire vérifie le statut, le site choisi, l’agent, le titre et les deux instants exacts avant d’effacer la saisie. La modification exige aussi le même identifiant et transmet la révision en texte. Une réponse ambiguë ou une attente supérieure à 15 s déclenche une relecture de la liste et conserve les champs. La reprise est explicite et n’envoie rien. Une écriture peut avoir abouti malgré le délai. Le PATCH et les anciens clients de l’API ne changent pas.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 19 HNE.

### Relecture ciblée du mandat, brouillon #15

Après `e8001bc`, dernier commit technique `b72496fb8406b9a2efd3aa07d12e21d238318ce0`. La supervision peut comparer une modification refusée ou incertaine à la version actuelle, même hors de la liste visible. La lecture par identifiant conserve la fenêtre de 14 jours et l’organisation de la session. Les champs et la révision viennent du même instantané, sans registre du personnel. La saisie ne reçoit jamais la nouvelle révision. Une action explicite la remplace par la version actuelle si le mandat reste futur. Aucune modification des opérations d’écriture.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 23 HNE.

### Première réaffectation des anciens formulaires, brouillon #15

Après `49c41e4`, dernier commit technique `c9ecc9e0027bd49fca732729d404939afd736e08`. Cette reprise resserre la compatibilité décrite au commit 113458c. L’absence de expectedRevision autorise seulement la révision zéro. Une fois le mandat modifié, un ancien client reçoit 409 STALE_ASSIGNMENT et doit relire puis fournir le compteur exact. Une révision invalide reste refusée au décodage. La lecture du journal après verrou inclut les formulaires antérieurs, avant modification et audit. La protection suppose le journal cumulatif 008. Aucun changement des rôles ou des opérations PATCH.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 26 HNE.

### Début du mandat pendant les verrous, brouillon #15

Après `a0084af`, dernier commit technique `785722681fc6a9d1d1e8e48549c51f8f26ccc72b`. La mise à jour compare le début du mandat d’origine à clock_timestamp() après les attentes. now() reste fixé au début de la transaction et ne suffisait pas. Si le mandat a commencé, la transaction revient en arrière avant historique et audit, puis répond 409 ASSIGNMENT_STARTED. La saisie reste disponible pour comparaison, même si l’horloge du navigateur retarde. La fenêtre de saisie de la nouvelle heure, les droits et le PATCH sont inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 28 HNE.

### Jour des quarts à Montréal, brouillon #15

Après `2e4edea`, dernier commit technique `06d1ac5566605013e0aae86e9765397805fd0ce5`. Le choix d’une date filtre les affectations et le repère avant pagination. Les nuits qui chevauchent la journée sont incluses, les quarts qui la touchent seulement à minuit sont écartés. La liste des agents et la comparaison directe restent indépendantes. La lecture conserve la limite de 14 jours passés. Le navigateur vérifie les heures à la milliseconde, précision des écritures de l’API. Une fin importée à moins d’une milliseconde après minuit resterait à vérifier.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 34 HNE.

### Lecture des listes avant édition, brouillon #15

Après `51d0eb6`, dernier commit technique `d3742476df5c0b2f279de18cc3aa40b0b0cdd181`. Le formulaire vérifie séparément les quarts et les inscriptions. Les doublons, les champs inattendus, les repères déjà vus, les suites annoncées sur page courte et les heures incohérentes bloquent la page. Un agent absent de la seule page courante reste permis. Un refus explicite de la liste efface le formulaire local et la comparaison. La réouverture manuelle attend une réponse valide. Une simple erreur de lecture conserve la saisie sans permettre d’envoi. Aucun changement des droits ou écritures.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 37 HNE.

### Confirmation des sites, brouillon #15

Après `b4b9d4d`, dernier commit technique `c4f4951466105fdc43a66410bc38c7bf3eddba20`. SiteManager attend un reçu de création ou de changement d’état conforme à l’opération demandée. Le délai de 15 secondes inclut le corps. Une coupure, une réponse inattendue ou une erreur serveur conserve le formulaire et bloque les écritures pendant la vérification manuelle du répertoire. Une lecture réussie est nécessaire pour reprendre sans renvoyer. Cette vérification ne prouve pas à elle seule qu’un site hors page a été retrouvé. La route serveur reste inchangée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 40 HNE.

### Comparaison ciblée du site après une réponse perdue, brouillon #15

Après `2063088`, dernier commit technique `24c5aa61820d6acde685ebde84fabe9dc25fda33`. Après une réponse incertaine, le superviseur peut comparer les valeurs demandées avec la ligne du répertoire, même inactive ou hors page. La route de lecture POST /api/supervision/sites/review garde le nom hors URL et utilise le même critère d’unicité que la création, ou l’identifiant du site modifié. La consultation porte sur l’organisation en session. Elle ne confirme jamais l’origine d’un état et ne renvoie aucune écriture. La vérification manuelle du répertoire reste possible, notamment si le classement des caractères par PostgreSQL diffère de celui du navigateur.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 43 HNE.

### Nom déjà utilisé et majuscules accentuées, brouillon #15

Après `7521bd6`, dernier commit technique `c210c43b218f0d3fa01c4f46807b5744ac8406c2`. Après le conflit 409 de création, la comparaison utilise lower avec la collation und-x-icu de l’index 012. Le bouton de correction revient au nom sans renvoi et reste disponible si la lecture échoue. Le message distingue un doublon refusé d’un résultat de création inconnu. Le chemin par identifiant ne change pas. PostgreSQL avec ICU reste requis comme pour la migration 012 déjà dans le dépôt. Aucune migration effectuée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 46 HNE.

### Refus des modifications de site périmées, brouillon #15

Après `006ab8c`, dernier commit technique `243e12980a6d7af6c543bab5865db0b48eda232f`. Le répertoire de gestion et le formulaire de changement d’état utilisent les six décimales UTC de la version du site. La comparaison dans l’UPDATE refuse la version dépassée même après un aller-retour d’état. La réponse 409 STALE_SITE entraîne la relecture sans renvoi. Le sélecteur actif reste inchangé. Les appels historiques qui omettent la version restent acceptés sans cette protection, pour compatibilité. Aucun schéma modifié.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 49 HNE.

### Recherche de sites pour la gestion et la planification, brouillon #15

Après `c6818d5`, dernier commit technique `f53187ccd435adce69ff771a80c4da6bb9dc617d`. Les deux répertoires acceptent une partie littérale du nom ou de la ville via l’en-tête X-Site-Search. Le filtre Unicode s’applique au repère et aux résultats avant pagination. La sélection active de l’organisation reste disponible hors filtre. Le navigateur écarte les réponses d’une autre recherche. La recherche exige que le serveur transmette cet en-tête et que PostgreSQL prenne en charge ICU et NFC. La liste historique reste inchangée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 00 h 53 HNE.

### Retour à l’horaire agent, brouillon #15

Après `c126cbb`, dernier commit technique `27e56b95df721eb63cd9dad6a28751358aa3852b`. L’horaire et les avis sont retirés ensemble avant la mise en cache de la page. Au retour, le même curseur est revérifié sans réinscription. Les réponses partielles, redirigées, tardives ou antérieures à la dernière lecture valide sont refusées. Les identifiants de curseurs, de mandats et d’avis sont comparés sans distinction de casse. Aucune modification du serveur, du registre ou des écritures.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 02 h 12 HNE.

### Horaire personnel par journée de Montréal, brouillon #15

Après `57b184f`, dernier commit technique `9dac149d0532972fbb4c092a9e63f0010d8256a7`. L’agent peut sélectionner une journée complète, quarts de nuit compris. Le serveur limite le repère et les résultats à cette journée avant pagination. La période de visibilité reste inchangée. La date doit être renvoyée à l’identique. Les avis récents restent visibles toutes dates confondues, même un jour sans quart. La lecture historique sans view et l’écran de supervision restent inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 02 h 15 HNE.

### De l’avis à la journée de travail, brouillon #15

Après `0fda4da`, dernier commit technique `726510c57c8cb4b3139be548a7593b6e7610e5b0`. Chaque avis propose les dates de Montréal réellement couvertes par le mandat. Après relecture, la carte liée à l’avis porte une mention et peut recevoir le focus. Un avis modifié ou absent ne marque aucune carte. Le retour recharge la date et la page initiales, même si la consultation de l’avis a échoué. Aucune persistance, aucun changement de l’API, des limites ou des écritures.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 02 h 18 HNE.

### Raccourcis du calendrier personnel, brouillon #15

Après `d4667b6`, dernier commit technique `fab1886fbde1043c2f2acff79931f555b2395887`. Les boutons calculent aujourd’hui à Montréal selon la dernière vérification du serveur. Les jours voisins suivent la journée appliquée ou aujourd’hui dans la vue générale. Quand deux boutons pointeraient vers la même date, un seul est proposé. Chaque choix explicite repart en première page et garde les avis récents sur toutes les dates. Aucune nouvelle lecture automatique ni écriture.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 53 HNE.

### Repère de l’horaire personnel, brouillon #15

Après `d4d4c76`, dernier commit technique `bbe3c1d644bf2bbe5e514df853c370f8bc6f6977`. La vue `updates` confirme le repère de l’affectation demandé avec ou sans filtre de date, même quand il n’y a plus de quart après ce repère. Le repère provient de la page autorisée en base. Les avis globaux restent indépendants. Le navigateur conserve le chemin de départ et refuse une autre page au retour d’un avis ou de l’historique. API sans `view`, limites de 100 quarts et 10 avis inchangées.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 55 HNE.

### Durée prévue des affectations de nuit, brouillon #15

Après `8e7a65a`, dernier commit technique `e86940c26f73460664a19ab26f462c73ebd69e88`. La carte agent indique la durée totale et, si un quart traverse minuit, la part de la journée de Montréal sélectionnée. La fin est exclusive. Les heures prévues sont calculées en temps écoulé même pendant les changements d’heure. La phase utilise checked_at et les annulations ne reçoivent aucune durée. Aucune donnée de présence, de paie ou de localisation utilisée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 30 HNE.

### Retrait de l’horaire et confirmation de l’inscription, brouillon #15

Après `b008d04`, dernier commit technique `ecc248e17d567177d5a14d7e28ddf074dc6b03f9`. Un refus direct de l’horaire ou de l’inscription retire les affectations et avis. La vérification manuelle relance uniquement la lecture. L’action d’inscription existante exige une page vérifiée, un reçu JSON complet et un retour sous quinze secondes. Les réponses tardives, les données partielles et les messages du serveur ne sont pas exposés. Ni inscription réelle ni modification des droits, de l’identité ou du serveur.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 33 HNE.

### Durée prévue du mandat avant enregistrement, brouillon #15

Après `9a938ab`, dernier commit technique `16c2c05b587315f1123da7e42467a1772fc725b9`. Le formulaire du superviseur montre la durée locale calculée sur les instants de l’enregistrement. Le champ MontrealMinuteField est désormais piloté par AssignmentHours dans ce brouillon. Tenir compte de cette différence avec le #12 lors de la revue. Les bornes inchangées conservent la précision enregistrée. Une heure inexistante, une occurrence à choisir, un ordre invalide ou un dépassement de 16 heures retirent la durée. Aucune requête à la saisie.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 37 HNE.

### Retrait des formulaires sur refus d’accès, brouillon #15

Après `c7fd8b6`, dernier commit technique `dfff50928e7110b23b2b3619bd1ca718c0921d4d`. Un 401 ou 403 courant des listes, de l’historique, des comparaisons ou des écritures de planification retire les deux éditeurs et leur contenu. Les réponses des lectures remplacées et les demandes de navigation de l’ancien panneau sont écartées. Seule une relecture explicite et valide de la première page après refus rouvre le panneau. Un rappel mentionne les écritures éventuellement enregistrées avant l’interruption. Aucun rejeu de commande ni changement serveur.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 41 HNE.

### Historique lié au mandat et à sa révision, brouillon #15

Après `a44910c`, dernier commit technique `c8586d91d9940d8a877a622fb0c0d6457f805fe1`. La lecture paginée expose assignment_id depuis la cible SQL filtrée par organisation. Le serveur et le lecteur vérifient les champs des deux instantanés, l’ordre décroissant, la durée et le nombre d’événements. Les égalités à la milliseconde sont permises. La première page doit atteindre la révision déjà vue par le superviseur et les suivantes gardent la même révision. Au-delà de la dernière page, la réponse est 404. Sans paramètre de page, le format events seul et la limite de 100 sont conservés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 43 HNE.

### Écarts avec la réaffectation demandée, brouillon #15

Après `8e7cb01`, dernier commit technique `e8c4f48775fa5a139402208c32bf6da42c720e07`. La comparaison montre les champs normalisés de la demande et la version relue, avec les valeurs d’origine en cas d’écart. Elle distingue les sites homonymes par identifiant et les heures répétées par instant UTC. Les valeurs locales sont retirées à la reprise, à la fermeture ou au retrait d’accès. Une correspondance ne confirme pas l’écriture. Aucun changement des décisions de reprise ou de la révision envoyée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 46 HNE.

### Accès clavier aux quarts sur la page active, brouillon #15

Après `3a3b349`, dernier commit technique `58dcf41d1446b4046902394d524d1a127275b9e7`. Les repères sur la page vérifiée permettent de cibler le premier quart en cours ou à venir à l’heure de la dernière relecture, puis de revenir aux repères. Les cartes et les raccourcis partagent la même observation. Les avis d’autres pages, les annulations et les quarts terminés ne créent pas de repère. Le retour à l’horaire précédent depuis un avis est préservé. Aucune requête ajoutée.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 48 HNE.

### Confidentialité du retour à la planification, brouillon #15

Après `83b8ce9`, dernier commit technique `64d8ef77867e254093d3f1757c9c20f522996778`. Le départ du document et la restauration depuis le cache du navigateur retirent le contenu du panneau de supervision avant réutilisation. Le retour affiche la consigne sur les modifications potentiellement enregistrées et exige une relecture explicite. Une réponse ancienne ou un clic associé à un panneau précédent ne peut pas restaurer l’accès. Un simple changement d’onglet ne retire pas la saisie locale.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 05 h 50 HNE.

## Fichiers modifiés dans cette reprise

`db/migrations/011_patrol_schedule.sql`,
`lib/patrol-schedule.mjs`, `tests/patrol-schedule.test.mjs`,
`app/api/supervision/patrol/schedule/route.js`,
`app/api/agent/patrol/schedule/route.js`,
`app/supervision/PatrolScheduleManager.jsx`,
`app/agent/AgentPatrolSchedule.jsx`,
`app/supervision/page.jsx`, `app/agent/page.jsx`,
`scripts/integration-assignments.mjs`, `tests/migrations.test.mjs`,
`docs/AGENT_HANDOFF.md`, `docs/PROJECT_STATUS.md`, `docs/TASK_QUEUE.md`, `docs/DEPLOYMENT.md`, `docs/DECISIONS.md`, `README.md`.

## Déploiement réel, problèmes et accès

Le staging `.github/workflows/staging.yml` **reste désactivé/ignoré**, et l'ancienne production **https://globesecure.ca** n'a pas été remplacée. Aucun déploiement du code nouveau sur un domaine accessible n'est vérifié ; ne pas prétendre « déployé ». Avant toute publication : sauvegarde et inventaire de l'ancienne installation MochaHost, staging réellement isolé sur Node 22/HTTPS, variables OIDC TAKATAK, PostgreSQL, Resend, configuration sûre des comptes et politique de confidentialité/conservation approuvée. Ne jamais ajouter les secrets ou QR confidentiels dans GitHub.

Autres chantiers non clos : alertes proactives (email/SMS/push conditionnées aux services/configurations réels), roulements répétés par point, rattachement contractuel aux mandats clients, vérification de présence sur le terrain, NFC, régularisation/paie, recrutement, purge, tests e2e smartphone, exploitation et déploiement réels.

## Prochaine action exacte

1. Vérifier le SHA HEAD et le dernier run CI; corriger les échecs éventuels, puis consigner le résultat.
2. Poursuivre les rondes répétées/notifications avec une politique et un fournisseur de livraison réellement configurés, ou les mandats clients et rapports opérationnels; couvrir tous les droits/tenants par tests.
3. Lorsque l'infrastructure réelle est accessible : sauvegarder MochaHost, configurer staging isolé et sa base, y appliquer les migrations 001–011 avec les garde-fous, connecter TAKATAK Auth et contrôler le SHA renvoyé par `/api/health` sur l'URL effective avant toute bascule.

**Le dépôt conserve le travail, mais une session ChatGPT ne redémarre pas automatiquement sans orchestrateur autorisé.**

## Correctif de rafraîchissement (15 octobre 2026)

Le commit technique `e7119793328dd068c498056ce7048e75619c104a` fait actualiser les contrôles agent et superviseur à chaque minute lorsque l'onglet est visible. Les erreurs réseau sont affichées dans l'interface; aucun service d'envoi de notification externe n'est supposé actif. Vérifier le dernier pipeline après la publication de cette relève.

## 2026-12-14 — durcissement TAKATAK OIDC (branche de revue)
- La revue du code a trouvé que l'émetteur Discovery était épinglé, mais que les endpoints autorisation/token/JWKS pouvaient pointer vers toute URL HTTPS (y compris une URL HTTP localhost) sans origine approuvée; l'échange de code suivait aussi les redirections HTTP.
- Branche `fix/auth-endpoint-origin-allowlist-20261214` : origine de l'émetteur comme frontière de confiance par défaut; liste facultative `TAKATAK_OIDC_ALLOWED_ENDPOINT_ORIGINS` limitée aux origines exactes; Discovery, token et JWKS en no-store; redirections refusées/manuelles.
- Tests synthétiques couvrent les trois endpoints, la liste explicite, les valeurs invalides et le refus d'une redirection JWKS.
- Aucune valeur de production, aucun secret ni identifiant client réel n'a été lu ou modifié. Pas de connexion OIDC réelle, pas de courriel, pas de reset/logout, pas de DB réelle, pas de déploiement ni de bascule. CI exacte et revue restent à terminer.
- Blocage live inchangé : sauvegarde/inventaire MochaHost, staging isolé, client TAKATAK de production, PostgreSQL, politique de confidentialité/rétention et autorisations restent nécessaires; la production existante ne doit pas être remplacée.

## 2026-12-26 — lane C4 — issue #7

Migration 012 : unicité des noms de sites sous LC_CTYPE=C. Reproduit puis corrigé sur PostgreSQL 16 jetable. Aucune base réelle, aucun déploiement ; appliquer 012 en staging (voir docs/DEPLOYMENT.md).
