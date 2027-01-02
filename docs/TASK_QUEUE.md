# GlobeSecure — file de tâches (2026-10-15)

| Priorité | État | Tâche / condition de fin |
|---|---|---|
| P0 | CI validée, non déployée | Vitrine et six services, TAKATAK Auth et séparation des tenants (auth réel non vérifié) |
| P0 | CI validée, non déployée | Agent START/STOP + consentement, incidents, affectations |
| P0 | CI validée, non déployée | Sites, affectations, réaffectations et historique, rapports client |
| P0 | CI validée, non déployée | Pointages/approbations/CSV; paie légale non homologuée |
| P0 | CI validée, non déployée | Demandes client et workflow supervision, confidentialité fermée par défaut |
| P0 | CI validée, non déployée | Rondes par points de contrôle, QR imprimable localement, passage lié au quart et au site |
| P0 | Brouillon #14 | Vérifier deux rotations simultanées, la désactivation suivie de réactivation, les versions séparées d’une microseconde, le maintien des passages et la relecture manuelle après conflit. |
| P0 | Brouillon #14 | Vérifier les réponses 200 et 201, les en-têtes réellement émis par Next, une plage malgré le statut 200, un faux no-store, la création, la rotation, le changement d’état et les refus 401 ou 403. Contrôler l’absence de décodage et de renvoi. |
| P0 | Brouillon #14 | Simuler le masquage et la restauration depuis le cache, une rotation interrompue pendant le JSON, une copie tardive, un refus de lecture et la reprise manuelle. Vérifier aussi le dialogue d’impression sur mobile avec un code synthétique, sans impression réelle. |
| P0 | Brouillon #14 | Vérifier les pages des 205 visites synthétiques, les heures identiques, les sites inactifs, les curseurs étrangers et les deux navigations indépendantes. |
| P0 | Brouillon #14 | Vérifier qu’une désactivation du site impose la relecture même si la version du point reste identique. Contrôler l’avis sur le reçu, le maintien de la suspension et la rotation de précaution. |
| P1 | Brouillon #14 | Vérifier les journées de 23 et 25 heures, les deux passages à 1 h 30, la navigation sur 201 passages du même site, les repères hors période, le site inactif et le retrait du filtre de jour. |
| P0 | Brouillon #14 | Vérifier 205 passages synthétiques, un site suspendu, une perte d’accès durant une écriture, une réponse tardive après navigation et les dates impossibles. Aucun contenu brut d’erreur ne doit apparaître. |
| P0 | Brouillon #14 | Vérifier les réponses croisées de deux sites, la rotation sur site suspendu, les deux délais, le refus d’accès, la conservation après panne de lecture et le retrait du reçu sur version périmée, uniquement en environnement isolé. |
| P0 | Brouillon #14 | Vérifier l’écart d’une microseconde, la rotation et la réactivation après sélection, le client ancien, l’autre organisation et une seule écriture après relecture. Conserver les deux révisions lors du rapprochement avec #12 et #13. |
| P0 | Brouillon #14 | Contrôler le début décalé de 345 microsecondes, la fin exclue, les refus sans écriture et les trois horodatages après attente du verrou du quart. Vérifier les deux versions et le reçu à six champs. |
| P0 | Brouillon #14 | Vérifier les 205 points synthétiques, le repère périmé, les changements de site, l’onglet masqué, les deux étapes du délai de 15 s et la sélection obligatoire pendant une reprise. |
| P0 | Brouillon #14 | Vérifier la réaffectation suivie du retour à l’agent initial, le rejet des anciennes révisions sans insertion, les anciens formulaires et la création unique sur la nouvelle sélection. Base locale jetable après accord. |
| P1 | Brouillon #14 | Vérifier 203 quarts admissibles, cinq quarts exclus, les heures identiques, les repères périmés ou étrangers, la perte de visibilité, les sélections distinctes et la navigation au clavier. |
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
- **1er janvier 2027, brouillon lié à #9.** Répertoire des points par pages de 200 et choix sur le site de l’affectation. Validation des deux écrans et de l’isolation à confier à Taktak.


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
