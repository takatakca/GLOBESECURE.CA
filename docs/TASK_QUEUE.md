# GlobeSecure — file de tâches (2026-10-15)

| Priorité | État | Tâche / condition de fin |
|---|---|---|
| P0 | CI validée, non déployée | Vitrine et six services, TAKATAK Auth et séparation des tenants (auth réel non vérifié) |
| P0 | CI validée, non déployée | Agent START/STOP + consentement, incidents, affectations |
| P0 | CI validée, non déployée | Sites, affectations, réaffectations et historique, rapports client |
| P0 | CI validée, non déployée | Pointages/approbations/CSV; paie légale non homologuée |
| P0 | Brouillon du 2027-01-01, contrôle Taktak attendu | Lier la décision au relevé consulté. Vérifier les décisions concurrentes, la période UTC modifiée en cours de lecture et les cinq colonnes du CSV. |
| P0 | Brouillon #26 | Vérifier les découpages UTC successifs après 422, une journée trop chargée, les états et le passage de 51 à 50 lignes après une décision. Contrôler la portée du CSV de la période. |
| P0 | Brouillon #26 | Comparer deux quarts de la même minute ou de mêmes horaires, des identités presque identiques, un passage à minuit et une version supérieure aux entiers exacts JavaScript. Contrôler la navigation au clavier et la lecture sur petit écran. |
| P0 | Brouillon #26 | Taktak, vérifier les clés répétées, les octets, le type UTF-8, les notes de 500 et 501 caractères et les versions exactes. Confirmer sur la base jetable que les refus conservent la ligne et le journal puis que la commande valide réussit une seule fois. |
| P0 | Brouillon #26 | Taktak, comparer JSON personnel, JSON de supervision et CSV direct avec dates PostgreSQL, champ privé, version invalide, doublon et anomalie en dernière ligne. Vérifier 500/501 et 2 000/2 001, réponse vide, protection des formules et absence de pièce jointe au refus. |
| P0 | Brouillon #26 | Taktak, contrôler le DOM des deux portails au départ, au retour depuis le cache et au refus, recherche et comparaisons ouvertes. Vérifier l’ordre arrêt puis retrait, la disparition de l’ancien reçu, les réponses tardives et la relecture unique sans renvoi. |
| P0 | Brouillon #26 | Taktak, vérifier les quatre opérations avec et sans no-store, type multiple, plage, délai en cours de décodage et refus. Aucun CSV ni reçu confirmé sur réponse ambiguë. |
| P0 | Brouillon #26 | Taktak, interrompre une décision pendant la lecture de la réponse, relire une version identique, suivante ou plus récente, puis changer l’agent, la période et les filtres. Vérifier les grands entiers, le refus d’accès et l’absence de reçu déduit ou de renvoi. |
| P0 | Brouillon #26 | Taktak, simuler un 401 ou 403 au chargement et après restauration dans les deux portails, pendant la vérification CSV et sur une décision. Vérifier l’absence de reprise automatique, le refus tardif de l’ancienne période, puis une lecture manuelle sans nouvel export ni décision. |
| P1 | Brouillon #26 | Croiser les filtres agent, chevauchement et état sur 51 paires. Vérifier les totaux, le volet de comparaison au clavier, le cas sans résultat, l’absence de décision sur le quart associé et le CSV complet. |
| P1 | Brouillon #26 | Taktak, croiser les trois filtres sur un jour avec et sans chevauchements, comparer les centièmes entre pages et jours UTC à minuit, contrôler la période de 93 jours, le volet sur mobile et le CSV complet. |
| P1 | Brouillon #26 | Taktak, vérifier les chevauchements en chaîne, 1 ms en commun, les bornes adjacentes et les identifiants proches. Contrôler la dernière des 400 pages possibles, la fermeture du volet, le clavier et la cible de décision inchangée. |
| P1 | Brouillon #26 | Taktak, vérifier au clavier les pages 1, 10 et 40, les identifiants proches ou incomplets, les filtres combinés, une recherche après changement de période et l’absence de déclenchement d’une décision ou d’un export. |
| P1 | Brouillon #26 | Taktak, comparer deux pointages de la même minute et deux quarts aux heures identiques, les deux occurrences de 1 h 30, le saut de mars, une fin à minuit à Montréal, le volet au clavier et son retrait au changement de période ou de visibilité. |
| P0 | Brouillon #26 | Comparer deux quarts emboîtés, deux bornes contiguës, des identités proches et une paire entre deux pages ou deux états. Contrôler le texte avant décision et la conservation du quart ciblé. |
| P0 | Brouillon #26 | Contrôler la dernière ligne hors page, les champs supplémentaires ou hérités, un état inconnu et Content-Range sur HTTP 200 lors des lectures et du reçu. Aucun nouvel envoi automatique. |
| P0 | Brouillon #26 | Masquer et restaurer les deux portails, y compris pendant un POST ou un export. Vérifier les retours tardifs, les refus, le cache de navigation, les filtres et la conservation des choix de périodes après deux réponses 422. |
| P0 | Brouillon #26 | Sur la base locale jetable, comparer à la microseconde décision, événement et audit, avant et après l’attente du verrou. Contrôler le conflit de version concurrent et l’absence de tout événement supplémentaire. |
| P0 | Brouillon #26 | Vérifier les identifiants proches, la sélection disparue, le retour explicite à tous les agents, les 51 quarts dont un change d’état, les heures et le CSV complet. |
| P0 | Brouillon #26 | Comparer les heures détaillées et les sous-totaux avant et après retrait d’une approbation fictive, pour 0, 51, 500 et 2 000 lignes. Contrôler le filtre vide, la répartition mobile et la disparition des montants lors d’une erreur. |
| P0 | Brouillon #26 | Contrôler la concordance et l’échappement des cinq colonnes sur 0, 51 et 2 000 quarts, une nouvelle version hors page, le 422, la perte de visibilité et le téléchargement sur mobile. |
| P0 | Brouillon #26 | Contrôler les écarts de durée, les grandes versions, les décisions concurrentes, le conflit 409, les réponses hors délai et l’échec de la lecture suivant une décision fictive. |
| P0 | Brouillon #26 | Contrôler les périodes successives après 422, le retour aux 30 derniers jours, les filtres et les pages jusqu’à 500 quarts, le délai et le refus des champs de supervision. Comparer le rendu des deux portails. |
| P0 | Brouillon #26 | Vérifier les paramètres décodés, les périodes implicites et les deux organisations avec 2 000 et 2 001 quarts en JSON et CSV. Confirmer que le dépassement reste une erreur sans pièce jointe. |
| P0 | Complément agent #26, contrôle Taktak attendu | Historique personnel des quarts terminés. Vérifier les 30 dates UTC par défaut, la plage choisie, les limites de 93 jours et 500 résultats et l’actualisation après décision. |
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
