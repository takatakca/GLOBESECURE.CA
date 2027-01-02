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

### Navigation du catalogue, brouillon #21

Après `d4858ce`, dernier commit technique `ec28ec379274f2f98342e95f0adffdfd07fa4d85`. Depuis une fiche, le bandeau, le menu mobile et le pied de page reprennent la clé publique du service pour la soumission en français. Leurs liens Services renvoient au catalogue de la langue en cours. Les index gardent le devis sans présélection et les liens de contact restent généraux. Le choix modifiable dans le formulaire dépend du brouillon #22. Les contrôles HTTP proposés couvrent les 18 fiches, les trois index et l’accueil. Conserver les contrôles des deux brouillons lors de la revue de `scripts/smoke-http.mjs`.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 10 HNE.

### Images publiques adaptées, brouillon #21

Après `fb1a618`, dernier commit technique `f6055d3a13af92b68364e7b11e82d225db22a0ac`. L’accueil et les 21 pages du catalogue utilisent `next/image` avec les JPEG locaux existants. Les tailles suivent les grilles et le visuel principal est prioritaire. Les images secondaires gardent un espace réservé et sont différées. Aucun fichier image, lien de service ou schéma de données structurées n’a changé. Les assertions proposées vérifient les sources locales et les largeurs du balisage, puis une variante du visuel principal uniquement sur une adresse de bouclage. Vérifier la présence de Sharp et le cache dans l’artefact standalone. Aucun gain de vitesse n’a été mesuré.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 25 HNE.

### Menu accessible du bandeau, brouillon #21

Après `4096d11`, dernier commit technique `898aabe024f126cb3fb919e887f7ee4c617fc9dd`. Le bandeau partagé utilise le menu natif jusqu’à 1 050 px. Le déclencheur porte un nom stable et mesure 44 px. Le panneau peut défiler sur un écran bas. Avec JavaScript, Échap referme le menu et replace le focus sur le déclencheur. Une sortie au pointeur ou au clavier, une navigation, la sortie de page ou le retour à la largeur de bureau le referment sans forcer le focus. Les liens, les langues et la présélection du devis ne changent pas. Contrôler aussi les autres pages qui utilisent ce bandeau.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 27 HNE.

### Navigation trilingue du catalogue, brouillon #21

Après `bbf0fdd`, dernier commit technique `a16a62261272170bcb6d46f818b16c2e393a3535`. Le bandeau, les menus et le pied de page reprennent la langue du catalogue. Depuis une page anglaise ou espagnole, les liens francophones portent le repère FR et un libellé accessible dans la langue de départ. L’adresse et le service suggéré restent identiques. Le document racine et son lien d’évitement restent en français. Les pages de destination francophones ne sont pas traduites par ce changement.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 54 HNE.

### Fil d’Ariane et collections de services, brouillon #21

Après `7694c4e`, dernier commit technique `5b0f2db773881aa5f484243dc1aabc7b74b7661f`. Chaque index et chaque fiche présentent un chemin localisé partagé avec BreadcrumbList. Les trois index décrivent les six cartes dans l’ordre visible, avec le nom, le résumé, l’image et l’adresse canonique de chaque service. Les scripts utilisent le même échappement. Aucun effet sur le classement ni le rendu des moteurs n’est présumé.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 21 h 58 HNE.

### Langue du document et accès au contenu, brouillon #21

Après `542777c`, dernier commit technique `35c9b295c4f8e7f480e4a6788ebb05aca63172ca`. Le composant SiteDocument lit le segment actif au rendu et fournit la langue HTML et le premier lien d’évitement. Les segments en et es correspondent au catalogue traduit, le français reste la valeur par défaut. La cible principale du catalogue accepte le focus sans ajouter d’étape de tabulation. Chemins et métadonnées serveur conservés. Confirmer le HTML initial produit par Next.js et les navigations internes avant intégration.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 07 HNE.

### Devis et questions en tête de fiche, brouillon #21

Après `f0a44cf`, dernier commit technique `45bb2f4a9cb5d02c7813a5d9f89a91a1a2c32500`. Les 18 fiches de service proposent le devis sous le résumé et après les questions. Les deux liens reprennent la même clé publique et précisent le passage au français. Un lien local vise le titre de la FAQ au clavier sans JavaScript. Les trois index conservent un seul contact générique dans leur contenu principal. Aucun changement des formulaires ni des approbations.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 22 h 50 HNE.

### Accueil dans les trois langues, brouillon #21

Après `26445ae`, dernier commit technique `89e1bcf39b9a763039021d1d580fc5c20e3ffd2a`. Les pages /, /en et /es partagent les sections, les images et le catalogue localisé. Le sélecteur, le logo, les ancres, le fil d’Ariane, les liens de langue et le plan du site suivent la langue choisie. Les liens vers les formulaires et portails français sont signalés. Les pages existantes importent désormais SiteFrame pour le bandeau et le pied de page. À rapprocher avant intégration de RequestPage du #22 qui importe encore ../page et des contrôles HTML des autres brouillons.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 24 HNE.

### Préparation des mandats à Montréal, brouillon #21

Après `04527e7`, dernier commit technique `e01526037d56b2aacb90422b2d7eb3a8202007e4`. Les trois guides /montreal, /en/montreal et /es/montreal proposent trois points par secteur. Les cases fonctionnent sans script et le compteur reste dans la page. Aucun formulaire, stockage ou envoi. Le lien de devis français ne porte que le code public du service. Navigation depuis les 21 pages du catalogue, données structurées et plan du site. Disponibilité à confirmer pour chaque mandat.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 1er janvier 2027 à 23 h 30 HNE.

### Index texte du catalogue, brouillon #21

Après `c33a056`, dernier commit technique `0b6825188b657e5a86de61398d30c9e165a40a46`. La route statique `/llms.txt` présente les 31 destinations du plan du site. Les trois langues reprennent les textes des accueils, les six fiches par langue et leurs guides de préparation à Montréal. Quatre liens pratiques en français sont communs aux deux index. L’origine provient de la configuration publique, sans lecture de la requête. Aucune donnée de visite, aucun lien privé ni promesse d’indexation.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 26 HNE.

### Bureau de Montréal et données structurées, brouillon #21

Après `cb1106a`, dernier commit technique `0247b724cdd3e1d67aecfa3225dafa7bdd676836`. Les trois accueils et les trois guides affichent déjà les heures du lundi au vendredi et l’adresse. Leur description LocalBusiness partage l’identifiant /#bureau avec les fournisseurs des 18 fiches de service. L’horaire est celui du bureau. Aucun ajout de disponibilité sur le terrain, nouvelle zone, code postal, téléphone, tarif, avis, permis ou engagement de délai. Matt doit confirmer les renseignements avant intégration.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 29 HNE.

### Estimation locale du volume de présence, brouillon #21

Après `7e321cb`, dernier commit technique `c66276e8e4d3c5b5a18460fd70f2be7eb2078a94`. Les guides de Montréal FR, EN et ES permettent de préparer un mandat avec un total ou une fourchette d’heures cumulées. Les périodes et les effectifs viennent du visiteur, les durées vont de 15 minutes à 24 heures par période et la formule reste lisible sans script. Les saisies restent locales, hors formulaire et hors lien. Ce calcul ne détermine aucun tarif, aucune disponibilité et aucun besoin d’effectif.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 03 h 32 HNE.

### Horaires de présence combinés à Montréal, brouillon #21

Après `a4d67c8`, dernier commit technique `8af2ca6c4f414bad57c6a6881aff59922b636931`. Les trois guides combinent les horaires de durée ou d’effectif différents. Les sous-totaux et la fourchette globale utilisent des minutes entières. Six horaires aux valeurs maximales restent représentables exactement. Les chiffres restent sur la page, sans formulaire, transmission, tarif ni promesse. La première erreur reçoit le focus. Une correction ou un changement de lignes efface les anciens résultats. La formule et l’exemple restent accessibles sans script.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 16 HNE.

### Demande de devis préparée en français, brouillon #21

Après `0fb061f`, dernier commit technique `79d6150ab78447942eab1158c4dfaf0570e60a54`. Les 18 fiches proposent un texte pour le champ « Votre demande ». Le choix de sujets du catalogue met à jour le français et son équivalent en anglais ou espagnol. L’ordre suit les traductions existantes. Sans script, le modèle général du service reste lisible. La sélection du texte ne le copie pas. Aucun transfert au formulaire, ajout à l’URL ou stockage. Les deux liens de devis et la disponibilité du formulaire restent inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 19 HNE.

### Comparer deux services dans le catalogue, brouillon #21

Après `c018cad`, dernier commit technique `de8e8fe0780ba09aa273a343bff83f9eb748eff6`. Les trois index proposent deux sélections mutuellement exclusives et les activités des fiches correspondantes. Le premier préparatif du guide de Montréal et les liens vers la fiche et son modèle de demande restent dans la langue courante. L’exemple entreprises et commerces est lisible sans script. Aucune donnée conservée après fermeture de la page, aucun lien de formulaire ajouté. Les six cartes et leur balisage restent inchangés.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 36 HNE.

### Retour depuis une page introuvable, brouillon #21

Après `a145c19`, dernier commit technique `86dfd07761735997682556fd163abef99b23312a`. La page 404 commune aux adresses inconnues propose trois groupes de navigation sans script. Les huit liens de chaque langue mènent directement à son accueil, son index et ses six fiches, sans reprendre le chemin, les paramètres ou le référent. Non-indexation demandée, fermeture des paramètres dynamiques conservée. Aucun changement des réponses API.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 38 HNE.

### Questions pratiques sur les mandats à Montréal, brouillon #21

Après `8456c0d`, dernier commit technique `fa356108aa93c06f9d31b3e925b485662f23da6d`. Quatre réponses par langue abordent le choix du service pour un lieu mixte, la différence entre heures du bureau et présence sur place, le calcul du renfort et les données qui restent dans le guide. Le texte lisible sans script et FAQPage ont une source commune. Les horaires du bureau proviennent du guide. L’exemple donne dix heures de présence, sans avancer de prix ou de disponibilité.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 41 HNE.

### Reprendre manuellement les horaires dans une demande, brouillon #21

Après `78a5376`, dernier commit technique `ffca284df04d226ab52c1026834ff67034fb2906`. Après un calcul valide, chaque guide propose une synthèse en français et, pour les guides traduits, son sens dans la langue du visiteur. Les lignes reprennent périodes, effectifs, durées et sous-totaux, puis le total estimé. Seules les valeurs numériques validées servent au texte. Les modifications ou la restauration du guide effacent le résultat. La sélection manuelle ne copie et n’envoie rien.

Relecture statique uniquement. Tests et CI confiés à Taktak. Aucun déploiement ni fusion. G-01 à G-08 inchangés, accord visuel de Matt requis avant intégration. — Signé Codex 57244799, 2 janvier 2027 à 07 h 43 HNE.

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

## 2027-01-01 — #9, catalogue public en trois langues

Branche `codex/globesecure-service-catalog-fr-en-es-57244799`, base `967891d926d2c54865a63202a2ff8182b9239464`, dernier commit technique `25401a4a0eb5aa2f11472b0d2f0bf2ccf0115fff`. Les six services et leurs images proviennent du catalogue français et de l’inventaire du 14 octobre 2026. Aucune extension des zones desservies, nouvelle licence ou promesse de délai.

Les index `/services`, `/en/services` et `/es/servicios` relient les 18 fiches par service. Le contenu principal porte sa langue. Le cadre commun du site et les formulaires restent français, avec indication avant le passage aux formulaires. Le plan du site, les URL canoniques, les équivalences de langue et la description structurée des services utilisent la même correspondance.

Pour Taktak après autorisation, vérifier `tests/service-catalog.test.mjs` puis les pages compilées avec `scripts/smoke-http.mjs`. Relire les traductions, les images et les liens à 320 px, au clavier et au lecteur d’écran. Relecture statique uniquement. Aucun essai, formulaire activé, envoi, build, CI, déploiement ou fusion. G-01 à G-08 intacts.

— Signé Codex 57244799, 1er janvier 2027 à 18 h 56 HNE.

### Complément du 2027-01-01 — questions par service, PR #21

Depuis `140a3b5`, dernier commit technique `f8bce37e3983a3db64dd79ea3e2e42dea268d185`. Chaque fiche propose deux réponses en accord avec les six services de l’inventaire et l’avis de confidentialité. Les questions visibles et les données FAQPage proviennent des mêmes textes. Le formulaire de soumission ne sert pas à traiter une urgence.

Pour Taktak, contrôler les 18 fiches et le balisage avec `tests/service-faq.test.mjs` et `scripts/smoke-http.mjs`, relire les trois langues et les interactions clavier. Relire le script commun avec #22. Aucun résultat d’indexation présumé. Accord visuel de Matt par élément attendu avant intégration. Relecture statique, aucune exécution, fusion ou livraison. G-01 à G-08 intacts.

— Signé Codex 57244799, 1er janvier 2027 à 19 h 06 HNE.

### Complément du 2027-01-01 — liens vers une demande de devis, brouillon #21

Après `3fe3e91`, dernier commit technique `b6689f0ec12fb137d48eba5ddee6e37b412fbd34`. Les 18 fiches pointent vers `/soumission?service=…` avec la clé publique d’origine, sans recopier les autres paramètres. Les trois index gardent `/contact`. Les visiteurs anglophones et hispanophones sont prévenus du passage au français. Aucun changement de langue du formulaire.

Le choix initial modifiable dépend du brouillon #22 à `ab003ea`. Sans celui-ci, la route de devis existante ignore le paramètre. Pour Taktak, relire les deux modifications de `scripts/smoke-http.mjs` ensemble. Vérifier le choix reçu, le retour à la liste, le clavier et les liens à largeur réduite. Relecture statique seule. Aucun envoi, essai, déploiement ou fusion. Accord visuel de Matt avant intégration, G-01 à G-08 intacts. — Signé Codex 57244799, 1er janvier 2027 à 19 h 41 HNE.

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
