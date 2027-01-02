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
| P1 | Brouillon #9, option désactivée | Tâches de site sur `codex/globesecure-site-tasks-57244799`. Taktak doit valider les rôles, l’isolation, la migration 013 et les deux portails avant toute activation approuvée. |
| P0 | Brouillon #11 | Contrôler les quatre reçus, les délais avant et pendant la lecture JSON, le nettoyage et le cas d’une confirmation suivie d’une liste indisponible. Vérifier l’intégration locale isolée après accord. |
| P0 | Brouillon #11 | Taktak, contrôler la révision identique, le double clic, l’abandon, l’expiration en relecture et la reprise du focus. Vérifier les changements d’affectation, de statut et d’une microseconde du journal. |
| P0 | Brouillon #11 | Taktak, vérifier sans relecture du corps les refus de cache des listes, du journal et des quatre reçus. Contrôler les doubles clés échappées, la limite en octets, les refus 400, 413 et 415 et le maintien des transitions dans la base isolée. |
| P0 | Brouillon #11 | Taktak, vérifier les inversions entre groupes et en leur sein, les agents hors quart, les heures équivalentes avec décalage et les pages d’échéances identiques dans les scénarios isolés de #11. |
| P0 | Brouillon #11 | Taktak, vérifier en base jetable autorisée les quatre actions, les écritures omises, les écarts de 1 µs, l’auteur, le quart, le texte et la preuve. Contrôler le retour arrière sans reçu et l’égalité des instants lors du succès. |
| P0 | Brouillon #11 | Taktak, vérifier une échéance décalée de 1 ms, le titre et les instructions différents mais valides, le quart remplacé, la modification en vol, l’expiration, les écritures de supervision et la concurrence de deux fins. Contrôler qu’une incohérence ne confirme ni ne relance l’action. |
| P0 | Brouillon #11 | Simuler les deux ordres de lecture et révision avec la même version, le dernier élément de la troisième page et deux envois simultanés dans la base jetable après autorisation. Vérifier la réponse 409 du perdant, un seul événement supplémentaire et le retour sans renvoi. |
| P0 | Brouillon #11 | Vérifier les deux pages indépendantes, les limites des tâches modifiables et archivées, les changements d’heure, le réveil pendant une consultation et une écriture en cours. Vérifier la fermeture des historiques et la reprise manuelle. |
| P0 | Brouillon #11 | Simuler la première de deux fins d’affectation, l’heure locale décalée, l’onglet au repos, la veille, l’horloge reculée, la lecture retardée, l’en-tête absent et l’écriture en cours. Contrôler le retour manuel sans nouvel envoi. |
| P0 | Brouillon #11 | Simuler la réaffectation entre les deux lectures, les quatre filtres et la vue sans filtre, les deux paginations et les repères déplacés. Vérifier les échecs aux différentes étapes de la transaction et la lecture agent unique. |
| P0 | Brouillon #11 | Réviser le texte de la centième tâche des 203 sans modifier son heure. Vérifier la ligne, le journal, le reçu et les pages des deux portails. Déplacer ensuite la première échéance et vérifier que les anciens repères sont alors refusés. Base jetable après accord. |
| P0 | Brouillon #11 | Vérifier 41 événements, un repère de lecture ou de fin à cheval sur deux pages, les décalages UTC équivalents, une microseconde différente et un agent étranger. Vérifier que le conflit, le refus et le journal incohérent restent distincts. |
| P0 | Brouillon #11 | Simuler le refus de lecture d’un ancien historique avec deux historiques ouverts et une révision en cours. Vérifier le retrait immédiat, le retour manuel à la première page, la réponse tardive et le conflit 409 isolé. Aucune réémission du POST. |
| P0 | Brouillon #11 | Comparer les quatre reçus aux lignes SQL et aux dates sérialisées. Vérifier une réponse incomplète ou non JSON, un champ étranger et une confirmation suivie d’une lecture interrompue, sans renvoi automatique. |
| P0 | Brouillon #11 | Vérifier la reprise après masquage et retour du cache avec création, révision et note de réalisation. Changer le quart, le droit ou la page. Interrompre le POST puis la relecture après reçu et comparer les deux messages. |
| P1 | Brouillon #11 | Vérifier 203 tâches et 203 affectations à dates identiques, les deux listes indépendantes, les repères périmés, les actions sur les dernières pages et le clavier. Base locale jetable uniquement. |
| P1 | Brouillon #11 | Contrôler le clavier et la largeur mobile, les révisions identiques ou séparées par une lecture, le passage entre les pages des 41 événements, les deux occurrences automnales et le changement d’une microseconde. Vérifier que la comparaison reste réservée à la supervision. |
| P1 | Brouillon #11 | Comparer les tranches de 203 tâches et 203 affectations et les 101 retards sur les deux portails. Vérifier le dernier élément isolé, les listes vides, le changement de quart et les totaux hors limites. |
| P1 | Brouillon #11 | Taktak, vérifier la saisie au clavier, le collage, les annonces d’erreurs et le retour de relecture. Contrôler les limites Unicode et le dernier caractère du reçu et du journal dans les scénarios isolés. |
| P1 | Brouillon #11 | Taktak, vérifier au clavier et sur mobile les notes vides, multiligne et à la limite, la double confirmation, la reprise, le changement de quart, l’accès expiré et une consigne en retard. Contrôler le reçu et l’absence d’envoi à la première relecture. |
| P1 | Brouillon #11 | Taktak, vérifier le choix fixe ou libre, la version exacte, les accents, les retours de ligne, le clavier et le mobile, la fin de quart, la double confirmation, le changement d’agent et la reprise sur une nouvelle page. Vérifier aussi la révision et l’absence de POST avant confirmation. |
| P1 | Brouillon #11 | Taktak, vérifier le clavier et le mobile, cent fiches et deux titres identiques, le nouveau retard pendant la sélection, la fin de consultation, le retour du cache, les anciennes affectations et les agents sans quart ouvert. Contrôler l’absence de confirmation de lecture ou de changement de filtre. |
| P1 | Brouillon #11 | Contrôler une révision identique, une comparaison avec microsecondes, le retour au clavier, une saisie longue, la suspension, l’appareil décalé, une échéance dépassée pendant la relecture et un seul POST après confirmation. |
| P1 | Brouillon #11 | Contrôler les échéances simultanées et à la fin du quart, les deux rôles, une saisie en cours, la suspension, la reprise et le renouvellement du filtre En retard. |
| P1 | Brouillon #11 | Vérifier les 203 consignes, la sélection en deuxième page du répertoire, la création ciblée, les changements de statut et d’agent, le masquage et la reprise. Confirmer le refus des sélections hors périmètre et des anciens repères. |
| P1 | Brouillon #11 | Vérifier les vues agent sur 203 consignes et 101 retards, la révision après confirmation de lecture, la réalisation, les repères déplacés et le refus des sélecteurs de supervision. Fonction fermée hors essai autorisé. |
| P1 | Brouillon #11 | Contrôler les 101 retards dans les 203 consignes de référence et les ajouts, les repères croisés ou déplacés, les listes vides, le maintien du filtre et la séparation des organisations. Base jetable après accord. |
| P1 | Brouillon #11 | Contrôler les quatre motifs et leur priorité, la réactivation du site, la limite de 14 jours, quatre pages de tâches inactives, les repères croisés et le refus aux agents. Option fermée hors tests autorisés. |
| P1 | Brouillon #11 | Vérifier le quart de 1 h 50 à la seconde occurrence de 1 h 10, l’heure absente au printemps, la fin à la milliseconde et la révision sans changement d’échéance. |
| P0 | Brouillon #11 | Vérifier les lectures de données PostgreSQL et JSON, les rôles mélangés, le quart absent, les révisions tronquées et les choix d’affectation sur des pages distinctes. |
| P1 | Brouillon #11 | Vérifier 41 événements à horodatage lié, l’accès réservé à la supervision, la limite de quatorze jours et le conflit après lecture de la consigne sans changement de version. |
| P0 | Brouillon #11 | Contrôler les quarts étrangers et remplacés, la lecture après reprise, la double réalisation concurrente et les identifiants des deux journaux sur base locale jetable après autorisation. |
| P0 | Brouillon #11 | Comparer les quatre actions et les deux journaux, contrôler les 345 microsecondes de la consigne synthétique après lecture et vérifier le retour arrière sans reçu si la ligne d’audit manque. |
| P1 | À faire | Incidents enrichis (pièces jointes privées), alertes via outbox PostgreSQL + SMTP |

- **2026-12-14 — code en revue :** durcissement OIDC TAKATAK sur `fix/auth-endpoint-origin-allowlist-20261214` : endpoints Discovery/token/JWKS épinglés à l'origine de l'émetteur ou allowlist HTTPS approuvée, redirections bloquées, tests ajoutés. Condition de fin : CI exacte verte et revue; ensuite seulement décision de merge explicite et déploiement staging autorisé après sauvegarde.
- **Toujours bloqué P0 :** vraie inscription OIDC de production, sauvegarde/inventaire MochaHost, staging isolé et PostgreSQL, politique de rétention/vie privée, validation des droits réels et preuve SHA sur domaine. Ne pas basculer la production.
