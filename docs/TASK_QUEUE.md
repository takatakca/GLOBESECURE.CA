# GlobeSecure — file de tâches (2026-10-15)

| Priorité | État | Tâche / condition de fin |
|---|---|---|
| P0 | CI validée, non déployée | Vitrine et six services, TAKATAK Auth et séparation des tenants (auth réel non vérifié) |
| P0 | CI validée, non déployée | Agent START/STOP + consentement, incidents, affectations |
| P0 | CI validée, non déployée | Sites, affectations, réaffectations et historique, rapports client |
| P0 | Brouillon #23 du 2027-01-01 | Rapport client, incidents sans rapport par pages de 30, relecture sur le même incident et le même texte. Contrôler navigation, publication concurrente, rôles et journal avec Taktak. |
| P0 | Brouillon #23 | Vérifier le titre, le résumé, les deux champs, la note d’un autre incident et les extraits. Contrôler le retour au champ et l’invalidation de l’accord après correction sans altérer le texte transmis. |
| P0 | Brouillon #23 | Simuler le changement d’onglet, le retour via l’historique, la disparition d’un incident et la perte d’accès. Interrompre le transport avant et pendant la lecture JSON. Contrôler le brouillon, la case de validation et la vérification du reçu sans nouvel envoi. |
| P0 | Brouillon #23 | Contrôler le passage de X-Pending-Anchor, les filtres croisés, les limites étrangères et inexistantes, la dernière page vide, la publication entre deux lectures, les boucles et les microsecondes à égalité. |
| P0 | Brouillon #23 | Simuler un refus, le cache, l’incident absent, la vérification manuelle sur une autre page et la perte d’accès pendant le corps. Vérifier que le brouillon masqué ne passe pas à une autre fiche et qu’une publication exige toujours la sélection visible et la relecture. |
| P1 | Brouillon #23 | Vérifier les jours de 23 et 25 heures, les catégories, le passage de page après publication et les filtres sur petit écran. Confirmer que la recherche ne publie rien et que le texte reste à relire. |
| P0 | Brouillon #23 | Simuler les en-têtes et corps bloqués, le délai et la navigation. Contrôler la reprise à la même page, les curseurs étrangers, le passage de page après publication et les dates séparées de quelques microsecondes. |
| P0 | Brouillon #23 | Contrôler deux publications concurrentes, une seule entrée au journal et les reçus de l’incident. Refuser une référence étrangère, un conflit générique ou une réponse ambiguë sans effacer le brouillon. |
| P0 | Brouillon #23 | Vérifier les deux délais, la concurrence entre superviseurs, les accès hors organisation et l’absence de nouvel envoi ou d’audit pendant une lecture. |
| P0 | Brouillon #23 | Contrôler la taille après normalisation, la limite exacte, un octet en trop, les caractères échappés et un 413 sans renvoi. Vérifier que toute correction exige une nouvelle relecture. |
| P0 | Brouillon #23 | Vérifier 4 et 5 points de code pour le titre, 39 et 40 pour le résumé, les demi-paires, NUL, la réponse 400 sans écriture ni audit et la publication valide suivante. |
| P0 | CI validée, non déployée | Pointages/approbations/CSV; paie légale non homologuée |
| P0 | CI validée, non déployée | Demandes client et workflow supervision, confidentialité fermée par défaut |
| P0 | CI validée, non déployée | Rondes par points de contrôle, QR imprimable localement, passage lié au quart et au site |
| P0 | CI validée, non déployée | Runner migrations SHA-256 001–010, vérifications de santé et SHA de build |
| P0 | **Bloqué accès externe** | Sauvegarde/inventaire vrai code MochaHost existant |
| P0 | **Bloqué configuration** | Staging Node/TLS/SSH + secrets, DB, connexion réelle TAKATAK Auth |
| P0 | **Bloqué validation juridique** | Vie privée, localisation GPS, rétention, responsables et droits |
| P1 | À faire | Distribution NFC, tournées planifiées, alertes, anti-rejeu entre quarts et vérification terrain |
| P1 | À faire | Tours/rondes planifiés, alertes de passages manquants, inspection et rapports |
| P1 | À faire | Gestion des mandats commerciaux et notifications aux agents |
| P1 | À faire | Paie, correction horaire approuvée, exigences réglementaires |
| P1 | À faire | Gestion des formations, permis, recrutement/CV sécurisés |
| P1 | À faire | Sécurité renforcée, WAF, purge automatisée, tests physiques et accessibilité |
| P0 | **Bloqué validation** | Release réelle HTTPS vérifiée et rollback test avant bascule |

Le chantier reprenable immédiatement est la planification des rondes, les alertes ou les mandats; voir `docs/AGENT_HANDOFF.md`. **Ne jamais remplacer la production existante sans sauvegarde.**


- **Terminé dans le dépôt :** génération locale d'images QR, impression, remplacement audité d'un code compromis et préservation des passages. Tests CI de rotation et de rendu réussis.
- **Reste à faire :** intégration NFC, tournées planifiées et alertes, essais sur appareils réels, sécurisation des étiquettes sur site et politique de preuve de présence. Le code QR statique reste transférable.


## Actualisation de la file — 15 octobre 2026

- **Terminé dans le code, CI PostgreSQL validée :** rondes planifiées par affectation/point, échéances, tolérances, annulations auditées, suivi des passages réels, retards et suspensions, affichages agent/supervision. Migration `011_patrol_schedule.sql`.
- **À vérifier après dernier commit :** CSV de supervision avec garde tenant, filtre format et protection contre les formules; dernier run GitHub Actions.
- **À réaliser :** vrais envois d'alertes aux superviseurs, répétition d'un point dans un même quart, notifications aux agents, qualification de présence physique, politique de conservation et audit sur environnement réel.
- **Bloqué côté hébergement :** sauvegarde/source MochaHost, staging Node 22 HTTPS + PostgreSQL, TAKATAK Auth OIDC et secrets, approbation vie privée/contrôles métier, release puis rollback vérifiés. Ne pas modifier la production avant ces étapes.

- **15 octobre 2026 :** rafraîchissement visible toutes les 60 s ajouté dans les portails (sans notification courriel/SMS ni tâche de fond). Voir les dernières Actions avant déploiement.


## Actualisation — 10 décembre 2026 (Taktak)

| Priorité | État | Tâche |
|---|---|---|
| P0 | Fait en branche, CI à relire | Transport SMTP seulement (Resend retiré), smoke SMTP en CI |
| P0 | Fait en branche | Caméra autorisée pour le site (lecteur QR des rondes) |
| P0 | Fait en branche ; build + exécution vérifiés le 2026-12-12 (base de substitution, Docker Hub bloqué) | Dockerfile Coolify + doc PostgreSQL Coolify |
| P0 | **Bloqué propriétaire** | G-01 à G-08 de `docs/OWNER_ACTIONS.md` (Coolify, PostgreSQL, SMTP, OIDC, confidentialité, sauvegarde, DNS, fusions) |
| P1 | À faire (prochain code) | Tâches de site / post-orders (recommandation PR #2) |
| P1 | À faire | Incidents enrichis (pièces jointes privées), alertes via outbox PostgreSQL + SMTP |

- **2026-12-14 — code en revue :** durcissement OIDC TAKATAK sur `fix/auth-endpoint-origin-allowlist-20261214` : endpoints Discovery/token/JWKS épinglés à l'origine de l'émetteur ou allowlist HTTPS approuvée, redirections bloquées, tests ajoutés. Condition de fin : CI exacte verte et revue; ensuite seulement décision de merge explicite et déploiement staging autorisé après sauvegarde.
- **Toujours bloqué P0 :** vraie inscription OIDC de production, sauvegarde/inventaire MochaHost, staging isolé et PostgreSQL, politique de rétention/vie privée, validation des droits réels et preuve SHA sur domaine. Ne pas basculer la production.
