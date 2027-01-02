# GlobeSecure — file de tâches (2026-10-15)

| Priorité | État | Tâche / condition de fin |
|---|---|---|
| P0 | CI validée, non déployée | Vitrine et six services, TAKATAK Auth et séparation des tenants (auth réel non vérifié) |
| P0 | CI validée, non déployée | Agent START/STOP + consentement, incidents, affectations |
| P0 | CI validée, non déployée | Sites, affectations, réaffectations et historique, rapports client |
| P0 | CI validée, non déployée | Pointages/approbations/CSV; paie légale non homologuée |
| P0 | CI validée, non déployée | Demandes client et workflow supervision, confidentialité fermée par défaut |
| P0 | CI validée, non déployée | Rondes par points de contrôle, QR imprimable localement, passage lié au quart et au site |
| P0 | CI validée, non déployée | Runner migrations SHA-256 001–010, vérifications de santé et SHA de build |
| P0 | **Bloqué accès externe** | Sauvegarde/inventaire vrai code MochaHost existant |
| P0 | **Bloqué configuration** | Staging Node/TLS/SSH + secrets, DB, connexion réelle TAKATAK Auth |
| P0 | **Bloqué validation juridique** | Vie privée, localisation GPS, rétention, responsables et droits |
| P1 | À faire | Distribution NFC, tournées planifiées, alertes, anti-rejeu entre quarts et vérification terrain |
| P1 | À faire | Tours/rondes planifiés, alertes de passages manquants, inspection et rapports |
| P1 | Brouillon #13 | Vérifier les journées de 23, 24 et 25 heures, les limites de 200 et 201, les changements d’organisation simulés et l’égalité JSON et CSV. Aucun élargissement automatique. |
| P1 | Brouillon #13 | Vérifier les sept états, la navigation clavier sur huit pages, 26 puis 25 puis zéro résultat, les deux occurrences de 1 h 30 et l’export complet depuis une vue filtrée. |
| P1 | Brouillon #13 | Comparer des tolérances différentes, des ex æquo entre les pages 1 et 2 et les changements d’heure à Montréal. Contrôler le focus, les choix au rafraîchissement et l’ordre du CSV intégral. |
| P1 | Brouillon #13 | Chercher un accent décomposé, une ponctuation littérale, un lieu en ligne 200 et un terme présent uniquement dans une identité. Contrôler les résultats vides, le clavier, les pages, les priorités, le masquage et le CSV complet. |
| P1 | Brouillon #13 | Vérifier la fin d’affectation avant, après et à la même milliseconde que la tolérance, le changement d’heure, les égalités entre pages 1 et 2, les lignes masquées et l’ordre original du CSV. |
| P0 | Brouillon #13 | Vérifier les réponses tardives, le cache de navigation, l’onglet masqué, le délai indépendant des choix et le maintien des filtres. Contrôler l’absence d’export pendant le chargement. |
| P0 | Brouillon #13 | Simuler un refus direct sur les quatre lectures, une autre liste bloquée, une réponse tardive après expiration, le cache de navigation, une erreur ordinaire et la reprise manuelle de la deuxième heure répétée. Contrôler l’absence de CSV ou de relance automatique. |
| P0 | Brouillon #13 | Simuler le retour du cache sans pagehide pendant une lecture ou un export, une réponse partielle et deux téléchargements successifs avec horodatage décroissant. Vérifier une seule reprise et les filtres. |
| P0 | Brouillon #13 | Vérifier le rapport mixte des deux occurrences de 1 h, les visites aux bornes, les cellules CSV vides et les statuts de réaffectation, sans perdre les contrôles valides du rapport. |
| P0 | Brouillon #13 | Vérifier la dernière des 200 lignes, le retrait d’accès, le changement d’état à l’échéance, la troncature, une sortie de page et le nom des deux tranches automnales. Contrôler l’absence de fichier périmé et de seconde lecture CSV. |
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
- **1er janvier 2027, brouillon lié à #9.** Rapport et CSV par dates d’échéance de Montréal. Taktak doit vérifier la période et le seuil de 200 lignes. La pagination du répertoire des points reste distincte.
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
