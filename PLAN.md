# Plan de réalisation — تطبيق «مجلس»

> Plan de conception et de réalisation, établi avant toute ligne de code.
> Il complète le cahier des charges (`دفتر التحملات — تطبيق مجلس (الإصدار النهائي).pdf`). Le cahier fixe *quoi* faire ; ce plan fixe *comment* le faire.
> Il intègre aussi les exigences ajoutées depuis : UI/UX soignée, peu de défilement, animations, style visuel qui ne ressemble pas à une interface « générée par IA », hébergement Vercel, base de données la plus simple possible.

---

## 0. Résumé des décisions

| Sujet | Décision proposée | Statut |
|---|---|---|
| Hébergement | **Vercel** (offre Hobby gratuite au départ) | Acté |
| Framework | **Next.js 16 (App Router) + TypeScript** | Proposé |
| Base de données | **Postgres serverless Neon**, branché depuis le *Marketplace* Vercel. En local et dans les tests : **PGlite**, un Postgres embarqué qui tient dans un dossier, sans serveur | **À valider** (voir §2) |
| Fichier SQLite ou JSON sur Vercel | **Impossible en production** : le système de fichiers de Vercel est en lecture seule et `/tmp` est éphémère | Expliqué au §2 |
| ORM | **Drizzle**. Le même schéma sert pour Neon, PGlite et Supabase, donc on peut changer de base sans réécrire le code | Proposé |
| Authentification | **Better Auth** pour les comptes admin et responsables. **Système maison** pour les codes membres | Proposé |
| UI | Tailwind CSS v4 (propriétés logiques RTL natives) + **React Aria Components** (composants accessibles, RTL et dates en arabe) + **Motion** pour les animations | Proposé |
| Identité visuelle | **« الدفتر » (le registre)** : encre et papier, marge de cahier, sceau, motif zellige employé avec retenue | Proposé |
| Graphiques | Composants **SVG faits main** (anneaux, heatmap, sparklines), sans librairie de graphiques générique | Proposé |
| PDF | **Pages d'impression dédiées + impression du navigateur** : c'est la seule voie qui garantit un arabe parfait | Proposé |
| Excel | **ExcelJS**, avec `rightToLeft` sur chaque feuille | Proposé |
| Tâches planifiées | **Rapprochement « paresseux »** à chaque lecture, plus **1 cron Vercel par jour** (sauvegardes, purge, filet de sécurité) | Proposé |
| Sauvegardes | Export JSON quotidien vers **Vercel Blob privé**, 30 copies conservées | Proposé |
| Coût de départ | **0 €** (un nom de domaine en option) | Estimé |

---

## 1. Rappel des contraintes

### 1.1 Issues du cahier des charges (non négociables)
- Interface **uniquement en arabe**, **RTL partout**, y compris dans les impressions et les exports.
- **PWA** installable, qui fonctionne aussi bien sur mobile que sur ordinateur.
- **Quatre rôles** : المشرف العام (super admin), مسؤول المجلس (responsable), العضو (membre, connecté par code), الزائر (visiteur public).
- **Trois axes** suivis à chaque séance : الحضور (présence), الحفظ (mémorisation), التحضير (préparation). Les deux derniers peuvent être désactivés par مجلس.
- **Sauvegarde atomique champ par champ**, pour que plusieurs responsables puissent saisir la même séance en même temps.
- **Connexion internet obligatoire** : sans réseau, la saisie est bloquée et un bandeau l'indique.
- **Principe de dignité** : les absences et les manquements ne sont visibles que par l'admin et les responsables du مجلس concerné.
- **Tests automatisés** obligatoires sur les formules et sur les permissions.

### 1.2 Ajoutées par toi
- UI/UX **belle, pensée pour l'usage** : confort, lisibilité, information trouvée vite.
- **Peu de défilement**.
- **Animations** bienvenues.
- **Pas de style visuel « classique IA »** : s'inspirer d'applications et de sites réels.
- **Architecture simple**, hébergement **Vercel**.
- **Éviter si possible une base de données tierce.** Supabase reste acceptable si c'est vraiment nécessaire.

---

## 2. Base de données : la question clé

### 2.1 Pourquoi un fichier SQLite ou JSON « interne » ne marche pas sur Vercel
- Sur Vercel, les fonctions serveur tournent sur un **système de fichiers en lecture seule**. Seul `/tmp` est accessible en écriture (jusqu'à ~500 Mo).
- Ce `/tmp` est **propre à chaque instance** et **éphémère** : il est vidé quand l'instance s'arrête, et deux instances parallèles ont chacune le leur, donc des données différentes. Une écriture dans un fichier `.sqlite` ou `.json` serait **perdue ou incohérente**.
- Le seul usage possible d'un fichier SQLite sur Vercel est en lecture seule (un fichier livré avec le déploiement). Cela ne convient pas à une application où l'on saisit des présences.
- On pourrait stocker un fichier JSON dans **Vercel Blob**, mais ce stockage n'offre **ni transactions ni verrous**. Deux responsables qui cochent en même temps s'écraseraient. Cela contredit l'exigence de sauvegarde atomique champ par champ (§5 du cahier) et rendrait le journal d'audit peu fiable. **Option rejetée.**

> Conclusion : il faut un service de base de données réseau. L'objectif devient de choisir celui qui ressemble le plus à « pas de tiers » : intégré à Vercel, gratuit, standard, et **facile à quitter**.

### 2.2 Comparatif

| Critère | **Neon Postgres (via Vercel)** ✅ | Turso (SQLite hébergé) | Supabase |
|---|---|---|---|
| Ressemble à « pas de tiers » | Ajouté **depuis le tableau de bord Vercel** (Marketplace), variables d'environnement injectées automatiquement | Compte séparé | Compte séparé, plateforme complète |
| Offre gratuite | 1 Go par projet, 100 CU-heures/mois, mise en veille après 5 min d'inactivité, **aucune facturation de dépassement sur l'offre gratuite** | 5 Go, 500 M lectures/mois, 10 M écritures/mois | 500 Mo, **projet mis en pause après 7 jours de faible activité** |
| Risque principal | Démarrage à froid (quelques centaines de ms à la première requête après une veille) | **Rachat par Supabase annoncé en octobre 2026**. libSQL ne reçoit plus que des correctifs critiques, donc l'avenir est incertain | Une pause pendant les vacances (été) **couperait l'application** |
| Transactions | Oui (Postgres) | Oui | Oui |
| Développement local avec un « fichier interne » | **PGlite** : Postgres dans un dossier, sans serveur | Fichier `.db` local | Docker obligatoire |
| Sortie possible | `pg_dump` standard, compatible avec Supabase | Fichier SQLite | `pg_dump` |

### 2.3 Recommandation
1. **Production : Neon Postgres**, ajouté en un clic depuis le Marketplace de Vercel, en **région Europe (Francfort)**. Les fonctions Vercel doivent être dans la même région (`fra1`) pour limiter la latence.
2. **Développement et tests : PGlite**. Les données vivent dans un dossier local (`.data/`). Pas de Docker, pas de compte. C'est le « fichier interne » que tu souhaitais, mais uniquement en local.
3. **Drizzle ORM** rend le code indépendant du fournisseur. Si Supabase devient nécessaire (temps réel natif, par exemple), la migration se résume à **changer l'URL de connexion**, puisque Supabase est aussi du Postgres.
4. **Plan B** si tu tiens absolument à SQLite : Turso, avec un fichier `.db` en local. Le plan reste valable, seul le dialecte Drizzle change. Je le déconseille aujourd'hui à cause de l'incertitude liée au rachat.

**Volumétrie estimée.** 30 مجالس × 30 membres × 52 séances ≈ **47 000 saisies par an**, soit environ 10 Mo. Avec le journal d'audit, on reste **sous 100 Mo par an**, ce qui tient largement dans l'offre gratuite.

---

## 3. Stack technique

| Couche | Choix | Pourquoi | Écarté |
|---|---|---|---|
| Framework | Next.js 16, App Router, TypeScript strict | Le standard sur Vercel. Server Components pour des lectures rapides, Server Actions pour les mutations | Remix, SvelteKit (moins d'outillage RTL et de connaissances disponibles) |
| Style | Tailwind CSS v4 + variables CSS de design | Utilitaires logiques natifs (`ms-*`, `pe-*`, `start-*`) qui collent au RTL | CSS-in-JS |
| Composants | **React Aria Components** (non stylés) | RTL et locale arabe gérés nativement, champs date et heure localisés, accessibilité solide. On fournit 100 % du style, donc **pas de look générique** | shadcn/ui, dont le style par défaut est justement le « look IA » à éviter |
| Animations | **Motion** (ex-Framer Motion) + transitions CSS + View Transitions API | Ressorts, gestes (feuilles glissantes), animations de mise en page | GSAP (trop lourd pour ce besoin) |
| Icônes | **Phosphor Icons** + pictogrammes SVG maison pour les statuts | Plusieurs graisses, moins « vu partout » que Lucide | Lucide (défaut de toutes les interfaces générées), emojis |
| Données (ORM) | Drizzle ORM + drizzle-kit (migrations) | Léger, SQL lisible, compatible Neon, PGlite et Supabase | Prisma (plus lourd sur Vercel) |
| Driver BDD | Driver serverless Neon (WebSocket) | Supporte les transactions interactives, nécessaires pour l'audit dans la même transaction | Driver HTTP seul (pas de transactions interactives) |
| Authentification | **Better Auth** : email + mot de passe, plugin 2FA, sessions stockées en base, limitation de débit stockée en base | Recommandé pour les nouveaux projets (Auth.js est désormais maintenu par l'équipe Better Auth) | Auth.js, Clerk (tiers payant) |
| Validation | Zod | Schémas partagés entre client et serveur | — |
| Cache client | TanStack Query, **uniquement sur l'écran de séance** | Mises à jour optimistes par champ et rafraîchissement périodique | Partout (complexité inutile) |
| Dates | date-fns v4 + `@date-fns/tz`, `Intl` pour le calendrier hégirien | Fuseau horaire propre à chaque مجلس | Moment |
| QR | `qrcode`, en sortie SVG | Léger, net à l'impression | — |
| Excel | ExcelJS | Option de feuille `rightToLeft` documentée | SheetJS CE (pas d'option RTL documentée) |
| PDF | Pages `/print/*` + `window.print()` | Mise en forme arabe parfaite, rien à installer | react-pdf (pas de RTL natif, problèmes de mise en forme arabe), Chromium headless (lourd sur Vercel) |
| Email | **Resend** (offre gratuite) ou SMTP via nodemailer | Obligatoire pour « mot de passe oublié » | — |
| Tests | Vitest + PGlite en mémoire (intégration), Playwright (E2E) | Tests de base réels **sans Docker** | — |
| Qualité du code | Biome (lint + format), TypeScript strict | Un seul outil, rapide | ESLint + Prettier |
| Paquets | pnpm | — | — |

> ⚠️ À vérifier au démarrage : les versions exactes (`npm show next version`, etc.) et les quotas gratuits (Neon, Resend, Vercel), qui changent souvent.

---

## 4. Architecture

### 4.1 Vue d'ensemble

```
 Navigateur (PWA, RTL)
 ├─ Pages publiques ......... /  /m  /s/[jeton]
 ├─ Application interne ...... /app/...   (admin et responsables)
 └─ Vues d'impression ........ /print/... (PDF via le navigateur)
            │  HTTPS
            ▼
 Vercel (région fra1)
 ├─ Server Components ........ lectures (rendu serveur)
 ├─ Server Actions ........... mutations (formulaires, réglages)
 ├─ Route Handlers /api ...... saisie de séance champ par champ, sondage, exports
 └─ Cron quotidien ........... /api/cron/daily (sauvegarde, purge, rapprochement)
            │                       │
            ▼                       ▼
 Neon Postgres (Francfort)    Vercel Blob (privé) : sauvegardes .json.gz
            │
 Resend / SMTP : emails de réinitialisation et code 2FA
```

### 4.2 Couches du code
Règle d'or : **la logique métier ne dépend ni de React ni de la base.**

```
src/
├─ app/                      # Routes Next.js (UI uniquement)
│  ├─ (public)/              # accueil public, carte membre, liens de partage
│  ├─ (auth)/                # connexion, 2FA, mot de passe oublié
│  ├─ app/                   # application interne protégée
│  ├─ print/                 # vues imprimables A4
│  └─ api/                   # route handlers (séance, sondage, exports, cron)
├─ domain/                   # 100 % pur et testé (pas d'I/O)
│  ├─ stats.ts               # formules : présence, hifz, préparation, série, classement
│  ├─ session-state.ts       # machine à états des séances
│  ├─ schedule.ts            # génération des séances depuis le planning hebdo
│  ├─ alerts.ts              # règles d'alertes
│  ├─ codes.ts               # génération et normalisation des codes membres
│  └─ arabic.ts              # normalisation arabe pour la recherche
├─ server/
│  ├─ db/ (schema.ts, client.ts, migrations/)
│  ├─ auth/ (better-auth.ts, member-session.ts, lockout.ts)
│  ├─ permissions.ts         # can(actor, action, ressource) : source unique des droits
│  ├─ audit.ts               # écriture du journal dans la même transaction
│  ├─ reconcile.ts           # rapprochement paresseux des séances
│  └─ repositories/          # accès aux données, toujours filtré par périmètre
├─ ui/                       # design system (tokens, composants, motion)
└─ tests/ (unit/, integration/, e2e/)
```

**Parcours d'une mutation** (identique partout) :
`requête → session (Better Auth ou cookie membre) → can() → validation Zod → transaction {écriture + audit} → réponse ou revalidation`.
Une mutation qui ne passe pas par `can()` et `audit()` est un bug : un test de garde le vérifie.

### 4.3 Machine à états des séances

```
                 ouverture manuelle / 1re saisie
   ┌──────────┐ ───────────────────────────────▶ ┌────────┐  clôture manuelle   ┌────────┐
   │ مجدولة   │                                  │ مفتوحة │ ──────────────────▶ │ مغلقة  │
   │ prévue   │                                  │ ouverte│  OU auto : début +  │ close  │
   └──────────┘                                  └────────┘  5 h (max 24 h)     └────────┘
        │  heure passée + délai,                      ▲        et ≥ 1 saisie         │
        │  AUCUNE saisie                              │                              │ rouvrir
        ▼                                             │ saisie                       │ (resp./admin)
   ┌─────────────────────┐ ───────────────────────────┘                              ▼
   │ معلّقة بانتظار التأكيد│                                                  (retour à مفتوحة)
   │ en attente          │ ── annulation ──▶ ┌────────────────────┐
   └─────────────────────┘                   │ ملغاة (ou عطلة)    │ ◀── depuis prévue,
                                             │ annulée / congé    │     ouverte ou en attente
                                             └────────────────────┘
```

Règles précises que nous proposons, là où le cahier n'est pas explicite :
- **Ouverture.** La séance s'ouvre en un geste, ou automatiquement à la première saisie. On ne peut pas saisir une séance future, sauf le jour même.
- **Clôture automatique.** Elle a lieu quand `maintenant ≥ début + autoCloseHours`, réglable de 5 à 24 h, **et** qu'il y a au moins une saisie. Tous les membres actifs non saisis deviennent **غائب بدون عذر** (absent sans excuse), marqués `source = auto` et donc modifiables ensuite.
- **Séance oubliée.** Après le même délai et **sans aucune saisie**, la séance passe en **معلّقة** (en attente). Elle est exclue des statistiques et apparaît dans les tâches à traiter du responsable.
- **Réouverture.** Le délai de clôture automatique repart de l'heure de réouverture.
- **Une séance par jour et par مجلس.** C'est une contrainte d'unicité en base, `UNIQUE(council_id, local_date)` en excluant les supprimées. L'URL d'une séance est donc sa date : `/app/m/[id]/s/2026-12-08`.

### 4.4 Rapprochement paresseux plutôt que des crons fréquents
- Sur l'offre Hobby, **les crons Vercel tournent au plus une fois par jour**, avec une précision d'environ ±59 min. On ne peut donc pas clôturer une séance « à H+5 » avec un cron.
- Solution : `reconcile(councilId, now)` s'exécute **au début de toute lecture** qui touche aux séances (accueil, مجلس, statistiques, carte membre, page publique). Pour rester bon marché, il ne tourne que si `last_reconciled_at` a plus d'une minute.
  - Il génère les séances manquantes depuis le planning hebdomadaire, jusqu'à 8 semaines à l'avance.
  - Il applique les transitions temporelles : ouverte → close, prévue → en attente.
  - Il est **idempotent et sans risque de concurrence** : ce sont des `UPDATE … WHERE status = 'open' AND …` conditionnels dans une transaction.
- Le **cron quotidien** appelle aussi `reconcile` pour tous les مجالس, par sécurité.
- Effet : toute statistique affichée est **toujours juste à l'instant de la lecture**, même si personne n'a ouvert l'application pendant des jours.

### 4.5 Saisie simultanée par plusieurs responsables
- **Un appel API par geste**, et **un seul groupe de champs** modifié :
  - présence : statut, heure d'arrivée, minutes de retard ou d'avance, excuse, motif, note ;
  - hifz ;
  - préparation et note.
  Requête : `INSERT … ON CONFLICT (session_id, membership_id) DO UPDATE SET <seulement ce groupe>`.
- **Les règles métier sont vérifiées par le serveur dans la même requête :**
  - « absent » remet hifz et préparation à `NULL` (non saisi) ;
  - écrire un hifz sur un membre absent est refusé (réponse 409 avec l'état courant), puis le client annule son changement et affiche « العضو مسجّل غائبًا » (le membre est inscrit absent) ;
  - une heure d'arrivée au-delà du seuil de retard passe le membre automatiquement en « متأخر » (en retard).
- **Rafraîchissement** : `GET /api/sessions/:id/changes?since=<version>` toutes les ~4 s, **seulement si l'onglet est visible**.
  - Une colonne `version` (séquence Postgres) sur chaque ligne sert de curseur ; c'est plus fiable que l'horloge.
  - La réponse contient les lignes modifiées, les compteurs et le statut de la séance.
- **Côté client** : mise à jour optimiste. Un changement venu du serveur **n'écrase jamais** un champ qui a une modification locale en cours. Chaque mutation porte un `clientMutationId`, ce qui rend les nouvelles tentatives idempotentes.
- **Retour visuel** : une ligne modifiée par un autre responsable clignote doucement, avec l'initiale de son auteur (« عدّلها: يوسف », modifiée par Youssef).
- On n'a pas besoin de WebSocket : le sondage suffit, avec 2 ou 3 responsables au plus par séance. Supabase Realtime n'est à envisager que si l'usage le réclame.

### 4.6 Fuseaux horaires
- Chaque مجلس a un `timezone` IANA, par exemple `Africa/Tunis` (à confirmer).
- Une séance stocke `local_date`, `start_local_time` et `starts_at` (UTC, recalculé pour chaque date, ce qui gère l'heure d'été).
- « Aujourd'hui » est **toujours calculé dans le fuseau du مجلس**, jamais dans celui du serveur.

### 4.7 Tâches planifiées (`vercel.json` : un cron par jour, vers 03:00 heure locale)
1. `reconcile` sur tous les مجالس.
2. Purge de la corbeille : suppression définitive des éléments supprimés depuis plus de 30 jours.
3. Sauvegarde : export JSON compressé vers Blob privé, puis suppression des copies au-delà de 30.
4. Nettoyage des verrouillages expirés.

Le cron est protégé par `CRON_SECRET`.

---

## 5. Modèle de données

> Notation simplifiée. Toutes les tables ont `id` (uuid), `created_at` et `updated_at`. Les entités « supprimables » ont aussi `deleted_at` et `deleted_by` (corbeille de 30 jours).

**Comptes et accès**
```
users              -- admin et responsables (tables Better Auth : user, session, account, verification, twoFactor)
  role             'super_admin' | 'moderator'
  status           'active' | 'disabled'     -- désactiver = révoquer toutes ses sessions immédiatement
auth_lockouts      key (email | ip+appareil), failures, locked_until
login_log          identifier, kind ('staff'|'member_code'), success, ip, user_agent, at
```

**مجالس et planning**
```
councils
  name, description, timezone, default_start_time
  late_threshold_min        -- seuil de tolérance du retard
  auto_close_hours          -- 5 par défaut, maximum 24
  memorization_enabled, preparation_enabled
  is_public                 -- visible sur la page publique
  absence_alert_streak      -- N absences consécutives déclenchent une alerte (défaut 3)
  leaderboard_min_sessions, leaderboard_below_min_mode ('hide'|'vs_total')
  status ('active'|'archived'), archived_at
council_moderators  council_id, user_id          -- relation N:N
council_schedules   council_id, weekday, start_time, valid_from, valid_to
                    -- historisé : changer le planning ne réécrit pas le passé
```

**Personnes et adhésions** (permet de déplacer ou copier un membre sans perdre son historique)
```
people             full_name, phone?
memberships        person_id, council_id, joined_on, archived_on?, admin_note?
                   code_hmac (unique)   -- recherche du code sans le stocker en clair
                   code_enc             -- code chiffré (AES-GCM), déchiffrable pour réimprimer
                   code_version         -- incrémenté à chaque régénération ; invalide les sessions membres
member_sessions    membership_id, code_version, token_hash, expires_at
```

**Séances et saisies**
```
sessions
  council_id, local_date, start_local_time, starts_at (UTC)
  kind ('scheduled'|'extra')
  status ('scheduled'|'open'|'pending'|'closed'|'cancelled')
  cancel_reason?, is_holiday
  opened_at/by, closed_at/by, close_mode ('manual'|'auto'), reopened_at
  UNIQUE(council_id, local_date) WHERE deleted_at IS NULL

attendance_records                               PK(session_id, membership_id)
  attendance ('present'|'late'|'absent'|NULL), attendance_source ('manual'|'auto')
  arrival_time?, late_minutes?, early_minutes?
  absence_excused?, absence_reason ('illness'|'travel'|'exam'|'work'|'family'|'other')?, absence_note?
  memorization ('mastered'|'needs_review'|'not_memorized'|NULL)
  preparation ('prepared'|'not_prepared'|NULL), preparation_note?
  version (séquence), updated_by, updated_at
```

**Diffusion, suivi, administration**
```
share_links        council_id, token_hash, sections (json: stats|honor|calendar), active, revoked_at
alert_acks         alert_key, user_id, acked_at          -- « تمت المتابعة » (suivi effectué)
audit_log          actor_type, actor_id, action, entity, entity_id, before (json), after (json), at, ip
import_batches     source_file, created_by, stats (json)  -- toute ligne importée porte import_batch_id → annulation possible
app_settings       clé/valeur (ex. calendrier hégirien affiché, premier jour de la semaine)
```

Index principaux : `attendance_records(session_id)`, `attendance_records(membership_id)`, `sessions(council_id, local_date)`, `audit_log(entity, entity_id)`, `audit_log(at)`, `memberships(council_id)`.

---

## 6. Moteur de calcul (cahier §4)

### 6.1 Principe
À cette échelle (quelques milliers de saisies par مجلس et par an), on **charge les saisies de la période et on calcule tout en TypeScript pur** (`domain/stats.ts`) :
- **une seule source de vérité** pour les formules ;
- testable sans base de données ;
- identique pour la carte membre, le classement, les exports et le tableau de bord admin.

Le comparatif global du super admin, environ 45 000 lignes, reste raisonnable. On le met en cache 5 min.

### 6.2 Formules implémentées

| Indicateur | Formule | Dénominateur |
|---|---|---|
| Séances comptées | statut `closed` (séances terminées) | Exclues : futures, annulées, congés, **en attente** ; hors de la période d'adhésion (avant `joined_on`, après `archived_on`) |
| % présence | (حاضر + متأخر) ÷ séances comptées × 100 | séances comptées du membre |
| % hifz | (متقن + يحتاج مراجعة) ÷ dénominateur × 100, avec le détail des deux niveaux | séances **où le membre était présent ou en retard**, voir l'ambiguïté Q3 |
| % préparation | حضّر ÷ dénominateur × 100 | même logique |
| Série (streak) | +1 si présent ou en retard ; inchangée si séance annulée ou congé ; **remise à 0** pour toute absence, excusée ou non | ordre chronologique |
| Classement | % présence décroissant, **sous réserve** d'atteindre `leaderboard_min_sessions` | — |
| Départage | ① avance moyenne à l'arrivée ② % hifz ③ % préparation ④ total de minutes de retard le plus faible | — |

### 6.3 Cas limites à couvrir par des tests
- Membre ajouté en cours de mois : rien ne compte avant son `joined_on`.
- Membre déplacé vers un autre مجلس : l'historique reste attaché à l'ancienne adhésion (archivée). La nouvelle adhésion commence à zéro, mais la fiche « personne » peut montrer le cumul.
- Module hifz désactivé puis réactivé : les séances de la période désactivée sont exclues du dénominateur hifz.
- Séance close puis rouverte puis re-close : aucun double comptage.
- Absences automatiques (`source = auto`) : elles comptent comme des absences, mais sont signalées dans l'interface.
- Ex æquo complet (les quatre critères égaux) : ordre alphabétique arabe, en dernier recours.
- Arrondis : on calcule en valeurs exactes et on arrondit à l'unité **seulement à l'affichage**.

---

## 7. Sécurité et permissions

### 7.1 Matrice des droits (implémentée dans `permissions.ts`, testée exhaustivement rôle × action)

| Action | Super admin | Responsable (ses مجالس) | Membre (son code) | Public |
|---|:-:|:-:|:-:|:-:|
| Créer, supprimer, archiver un مجلس | ✅ | ❌ | ❌ | ❌ |
| Modifier les réglages d'un مجلس (modules, seuils, visibilité publique) | ✅ | ✅ | ❌ | ❌ |
| Gérer les comptes responsables et leurs affectations | ✅ | ❌ | ❌ | ❌ |
| Ajouter, modifier, déplacer, archiver un membre | ✅ | ✅ | ❌ | ❌ |
| Régénérer un code, imprimer la feuille de codes | ✅ | ✅ | ❌ | ❌ |
| Gérer le planning, annuler une séance, marquer un congé | ✅ | ✅ | ❌ | ❌ |
| Saisir présence, hifz, préparation | ✅ | ✅ | ❌ | ❌ |
| Rouvrir une séance close | ✅ | ✅ | ❌ | ❌ |
| Voir les listes d'absences et de manquements | ✅ | ✅ | ❌ | ❌ |
| Voir sa propre fiche | — | — | ✅ | ❌ |
| Voir les statistiques agrégées de son مجلس | ✅ | ✅ | ✅ | si public |
| Liens de partage (créer, révoquer) | ✅ | ✅ | ❌ | ouvrir |
| Import, journal d'audit, journal des connexions, sauvegardes | ✅ | ❌ | ❌ | ❌ |
| Restaurer depuis la corbeille, supprimer définitivement | ✅ | ❌ | ❌ | ❌ |

- Côté serveur, **chaque requête** vérifie le périmètre : un responsable ne voit que les مجالس qui lui sont affectés.
- Les repositories prennent l'acteur en paramètre et filtrent **systématiquement**.

### 7.2 Comptes admin et responsables
- Mots de passe hachés (scrypt ou argon2, défaut de Better Auth). Sessions stockées en base, avec expiration (inactivité 7 j, absolue 30 j, à régler).
- **Super admin : second facteur obligatoire**, par TOTP (application d'authentification) ou par code envoyé par email (voir Q7).
- **Verrouillage** après 5 échecs. On ajoute une couche maison `auth_lockouts`, car la limitation de débit de Better Auth est une fenêtre glissante et non un vrai verrouillage. Le blocage dure 15 min et s'allonge en cas de répétition.
- **Actions sensibles** (suppression définitive d'un مجلس ou d'un responsable) : saisie du mot de passe super admin **et** du nom exact du مجلس.
- **Désactiver un compte** révoque immédiatement toutes ses sessions.
- Mot de passe oublié : lien unique par email, valable 30 min.

### 7.3 Codes membres
- **Alphabet sans caractères ambigus** : `23456789ABCDEFGHJKMNPQRSTUVWXYZ`, soit 31 caractères sans 0, O, 1, I ni L. **8 caractères** donnent 31⁸ ≈ 8,5 × 10¹¹ combinaisons.
- Affichage groupé `K7Q2-M9XP`. Le format exact avec le préfixe `MJ-` de l'exemple du cahier est la question Q1.
- La saisie tolère les minuscules, les espaces et les tirets. Le champ est en **`dir="ltr"`** à l'intérieur de l'interface RTL, avec 8 cases, avance automatique et collage pris en charge.
- **Stockage** : HMAC-SHA256 (avec un secret serveur) pour la recherche, plus une copie chiffrée pour la réimpression. Un vol de la base ne révèle donc pas directement les codes.
- **Lien direct** : `https://…/m#K7Q2M9XP`. Le code est placé **après le `#`**, donc il n'est jamais envoyé au serveur ni enregistré dans les journaux. La page le lit, l'échange contre un cookie, puis nettoie l'URL.
- **Session membre** : cookie `httpOnly` de 90 jours, lié à `code_version`. Une régénération du code déconnecte immédiatement l'ancien porteur.
- **Anti-force brute, attention au wifi de la mosquée.** Beaucoup de membres saisissent leur code depuis **la même adresse IP**. Verrouiller par IP bloquerait tout le مجلس. On applique donc :
  - un verrouillage par **IP + identifiant d'appareil** (cookie anonyme) : 5 échecs, puis 15 min de blocage ;
  - un plafond global par IP plus large, par exemple 50 échecs par heure.

### 7.4 Diffusion publique et confidentialité
- La page publique n'affiche **que des agrégats** des مجالس publics. Un test E2E vérifie qu'**aucun nom** n'apparaît dans le HTML.
- **Lien de partage** : jeton aléatoire de 128 bits, stocké haché, révocable et régénérable. Si la section « لوحة الشرف » (tableau d'honneur) est cochée, l'interface **avertit** que des prénoms seront visibles publiquement.
- En-têtes de sécurité : CSP, `X-Frame-Options`, `Referrer-Policy: same-origin`, cookies `Secure` et `SameSite=Lax`.

---

## 8. Direction UI/UX

### 8.1 Ce qu'on évite : le « look IA »
Une interface générée par IA se reconnaît à :
- dégradés indigo et violets, verre dépoli (glassmorphism), lueurs néon ;
- police Inter ou Geist, icônes Lucide, cartes shadcn par défaut (`rounded-xl`, `shadow-sm`, gris neutre) répétées en grille ;
- emojis en guise d'icônes, illustrations 3D génériques, étincelles ✨, texte en dégradé, « blobs » en arrière-plan ;
- squelettes avec reflet animé partout, donuts à 6 couleurs, « Welcome back 👋 » ;
- tout centré, de l'espace blanc sans hiérarchie ;
- en arabe, Cairo ou Tajawal utilisées par défaut sans réflexion.

**Notre antidote** : une **identité ancrée dans le sujet** (le registre, le manuscrit, le zellige), une **typographie qui porte la hiérarchie**, une palette **chaude et retenue**, des pictogrammes **propres à l'application**, et une **densité d'information réelle**.

### 8.2 Inspirations

**Applications du même domaine** (étudiées d'après leurs fiches App Store ; captures à analyser en phase 0) :

| Application | Ce qu'elle fait | Ce qu'on retient | Ce qu'on évite ou ce qui nous distingue |
|---|---|---|---|
| **مقرأة (Maqraa)** | Programme de hifz complet, gestion de halaqat, suivi de la révision, de la présence et de la progression, accès des parents | Suivi multi-axes | Elle vise les **enfants et leurs parents**. Le مجلس d'تدارس vise des **adultes** : pas de surveillance, de la dignité |
| **حافظ (Hafiz)** | Centres de tahfiz, présence, hifz et révision, notifications aux parents, mode hors ligne | Rapidité de saisie | Notifications externes : **exclues** par le cahier (§3.5) |
| **مساعد المحفظ** | Présence quotidienne, alerte immédiate aux parents en cas d'absence, notation de la récitation | Saisie quotidienne minimale | Saisie sourate par sourate et verset par verset : le cahier veut **3 niveaux simples** |
| **رتِّل الحلقة الذكية** | Cloud, présence, hifz, rapports | Rapports | — |
| **حلقات (Halaqat)** | Gestion de halaqat pour mosquées et associations | — | — |

**Notre positionnement** : la saisie **la plus rapide** du marché, le **respect de la dignité**, la **transparence publique agrégée** et une **fiche personnelle accessible par code**, sans création de compte.

**Références de design générales** (ce qu'on emprunte précisément) :

| Référence | Ce qu'on emprunte |
|---|---|
| **ثمانية (Thmanyah)** | La typographie arabe **éditoriale** qui porte toute l'identité : grands titres assurés, retenue, beaucoup d'air |
| **Linear** | Vitesse, raccourcis clavier, palette de commandes (Ctrl+K), densité calme, transitions courtes |
| **Things 3** | Gestes **tactiles et satisfaisants**, une vue « Aujourd'hui » qui dit quoi faire maintenant |
| **Anneaux Apple Fitness** | **Trois anneaux concentriques** pour les trois axes (présence, hifz, préparation). C'est aussi un **jeu de mots** : حلقة signifie à la fois « anneau » et « cercle d'étude » |
| **Grille de contributions GitHub / Heatbit** | La heatmap d'assiduité. La philosophie « sans pression » de Heatbit rejoint notre principe de dignité |
| **Notion Calendar** | Un calendrier mensuel épuré, avec l'état de chaque jour lisible d'un coup d'œil |
| **Stripe Dashboard** | La lisibilité des chiffres (alignement tabulaire, formats, hiérarchie) |
| **Raycast** | La palette de commandes et la recherche instantanée |
| **Quran.com / Tarteel** | Une esthétique islamique **sobre**, sans kitsch |
| **Le registre d'appel papier (دفتر الحضور)** | **La métaphore centrale** : lignes réglées, **trait de marge** (à droite en RTL), tampon et sceau |
| **Zellige maghrébin, enluminure de mushaf** | La palette et l'étoile à 8 branches, **employées avec retenue** |

Pistes de recherche visuelle pour la phase 0 :
- Mobbin (vrais écrans d'applications ; chercher « attendance », « roll call », « habit », « calendar ») ;
- la collection Dribbble « Arabic Dashboards » ;
- les captures App Store des applications ci-dessus.

### 8.3 Concept visuel : « الدفتر » (le registre)

**Idée** : moderniser le registre d'appel papier du مجلس, sans skeuomorphisme. Concrètement :
- Les listes de membres ont des **lignes fines réglées**. Un **trait de marge vertical**, côté début (à droite), **prend la couleur du statut** du membre, et l'état de toute la liste se lit d'un coup d'œil.
- La clôture d'une séance est un **sceau (ختم)** apposé.
- La **fiche membre** ressemble à une **carte d'adhérent ou une ijâza** : un cadre fin orné aux angles d'un motif zellige.
- Le **motif à 8 branches** sert de logo, d'indicateur de chargement (l'étoile s'assemble), de fond très léger pour les états vides et de médaille de série. **Jamais sous du texte.**

**Palette « encre et papier »** (valeurs de départ, à vérifier au contrasteur WCAG AA ou APCA) :

| Jeton | Clair | Sombre (« ليل », nuit) | Usage |
|---|---|---|---|
| `--paper` | `#F4EFE4` | `#111614` | Fond |
| `--sheet` | `#FBF8F1` | `#171D1A` | Surfaces, cartes |
| `--rule` | `#E2D9C6` | `#2A332E` | Lignes réglées, bordures |
| `--ink` | `#1B2420` | `#ECE6D8` | Texte principal |
| `--ink-soft` | `#4C5752` | `#B4B0A5` | Texte secondaire |
| `--primary` | `#155E4B` (vert d'encre profond) | `#4FB592` | Actions principales |
| `--accent` | `#B7791F` (safran, enluminure) | `#E0A84A` | Mises en valeur, série, tableau d'honneur |
| `--lapis` | `#2C4A7A` | `#7FA3D9` | Liens, informations |

**Couleurs des statuts** (sémantiques ; la couleur est **toujours doublée d'une forme**) :

| Statut | Couleur | Forme |
|---|---|---|
| حاضر (présent) | vert `#2E7D5B` | ✓ (non inversé en RTL) |
| متأخر (en retard) | safran `#C08A1E` | horloge (non inversée) |
| غائب بعذر (absent excusé) | ardoise `#5B6B8C` | ✕ en contour |
| غائب بدون عذر (absent non excusé) | **terre cuite** `#B5523B`, pas de rouge alarmant (dignité) | ✕ plein |
| غير مسجّل (non saisi) | contour pointillé `#B9B2A3` | — |
| Hifz | | ● متقن (maîtrisé) · ◐ يحتاج مراجعة (à revoir) · ○ غير حافظ (non mémorisé) : le niveau se lit à la **forme** |
| Préparation | | ✓ حضّر (préparé) · — لم يحضّر (non préparé) |

**Typographie**

| Rôle | Police | Pourquoi |
|---|---|---|
| Interface et données | **IBM Plex Sans Arabic** (licence libre OFL, 7 graisses) | Neutre, très lisible en petite taille, chiffres latins tabulaires, moins usée que Cairo ou Tajawal |
| Titres, noms de مجالس, grands chiffres | **Reem Kufi** (koufique géométrique, licence libre) | Fait écho au zellige, donne une **signature**. Réservée aux titres |
| Citations coraniques éventuelles (accueil, états vides) | **Amiri Quran** | Police conçue pour le texte coranique |
| À tester en phase 0 | Readex Pro, Alexandria, **Thmanyah** | Thmanyah est gratuite, même en usage commercial, mais sa licence **interdit la redistribution des fichiers**. Il faut vérifier si l'intégrer en webfont sur notre domaine est permis avant de la retenir |

- Taille de base : **17 px** pour le texte courant (l'arabe paraît plus petit que le latin à taille égale). Interligne de 1,6 à 1,75.
- Échelle : 13 / 15 / 17 / 20 / 24 / 32 / 44.
- `font-variant-numeric: tabular-nums` sur tous les chiffres comparables.
- **Chiffres** : 0-9 latins, l'usage maghrébin, via la locale `ar-u-nu-latn`. À confirmer (Q2).

**Formes** :
- rayons de 6 px pour les contrôles et 12 px pour les cartes ;
- bordures fines de 1 px plutôt que des ombres ;
- ombre « feuille soulevée » réservée aux feuilles du bas et aux fenêtres modales ;
- grille de 4 px, cibles tactiles de **44 px minimum**.

### 8.4 Principes UX : peu de défilement, information trouvée vite
1. **Un écran, une question.** Chaque écran répond à **sa** question principale sans défiler. Par exemple, « Aujourd'hui » répond à « qu'est-ce que je dois faire maintenant ? ».
2. **Cadre d'application à la hauteur de l'écran** (`100dvh`). On ne défile qu'**à l'intérieur** des listes, avec en-têtes et barres d'action **collants**.
3. **Feuilles plutôt que pages.**
   - Sur mobile, les détails et formulaires s'ouvrent dans une **feuille du bas** glissante.
   - Sur ordinateur, ils s'ouvrent dans un **panneau latéral** (liste et détail côte à côte). On ne perd jamais le contexte.
4. **Onglets et contrôles segmentés** plutôt que des sections empilées.
5. **Résumé d'abord, détail sur demande.** Les cinq dernières séances sont visibles ; « عرض الكل » (tout voir) ouvre une feuille.
6. **Grilles en blocs (« bento ») sur ordinateur** : toute la vue d'ensemble d'un مجلس tient dans 1440 × 900 sans défiler.
7. **Carrousels horizontaux à aimantation** pour les indicateurs sur mobile.
8. **Navigation dans le temps par mois** (‹ ديسمبر ›) plutôt qu'un défilement infini.
9. **Filtres en pastilles**, conservés dans l'URL, donc partageables et restaurés au retour.
10. **Recherche partout, tolérante à l'arabe** :
    - elle ignore les voyelles brèves (tashkîl) et le tatwîl ;
    - elle normalise أ/إ/آ en ا, ة en ه et ى en ي ;
    - elle accepte une saisie partielle.
11. **Palette de commandes (Ctrl+K)** sur ordinateur : aller à un membre, un مجلس ou une séance, ou lancer une action.
12. **Valeurs par défaut intelligentes** : la séance du jour s'ouvre en un geste depuis l'accueil, et le filtre « non saisis seulement » est proposé.

### 8.5 Architecture d'information

```
PUBLIC
/                       Accueil public : saisie du code (en vedette), chiffres agrégés, مجالس publics et horaires
/m                      Ma fiche (membre connecté par code)
/m#CODE                 Lien direct (QR)
/s/[jeton]              Page partagée d'un مجلس (sections choisies)
/login  /login/verify  /forgot  /reset/[jeton]

APPLICATION (/app)
/app                    اليوم (Aujourd'hui)
/app/alerts             التنبيهات (Alertes)
/app/m                  المجالس (grille des مجالس)
/app/m/[id]             Vue d'ensemble du مجلس (bento)
   ├─ /sessions         Calendrier mensuel
   ├─ /s/[AAAA-MM-JJ]   ÉCRAN DE SÉANCE (plein écran)
   ├─ /members          Membres (liste + panneau de détail)
   ├─ /stats            Statistiques et heatmap
   ├─ /honor            لوحة الشرف (tableau d'honneur)
   ├─ /share            Liens de partage et QR
   └─ /settings         Réglages (modules, seuils, planning, visibilité)
/app/admin              (super admin)
   ├─ /compare          Comparatif des مجالس
   ├─ /moderators       Comptes responsables et affectations
   ├─ /audit  /logins   Journaux
   ├─ /trash            Corbeille
   ├─ /backups          Sauvegardes et export manuel
   └─ /import           Assistant d'import

IMPRESSION (/print)
codes/[id]  session/[id]  report/[id]?period=…  member/[id]
```

**Navigation**
- **Mobile** : barre d'onglets en bas : اليوم (aujourd'hui), المجالس, التنبيهات (avec un badge), حسابي (mon compte). Le super admin a un onglet supplémentaire, إدارة (administration).
- **Ordinateur** : barre latérale **à droite** (côté début), repliable. Barre du haut avec fil d'Ariane et Ctrl+K.

### 8.6 Écrans clés (maquettes)

> Dans les maquettes ci-dessous, les libellés sont en français pour la lisibilité ; l'interface réelle est en arabe. Le **côté droit est le début** (RTL) et les flèches « retour » pointent vers la droite.

#### A. Écran de séance mobile : l'écran le plus important

```
┌───────────────────────────────────────────┐
│  →   Mardi 8 déc · مجلس النور          ⋯  │ en-tête collant
│      ● Ouverte · début 18:30 · tolérance 10'│
├───────────────────────────────────────────┤
│  83%   Prés. 14   Retard 2   Abs. 3   Rest. 6│ compteurs vivants (collants)
│  [🔍 Rechercher un nom…]  (Non saisis ▾)  │
├───────────────────────────────────────────┤
▌ Ahmed Ben Ali                     ✓ 18:22 │ trait de marge = couleur du statut
▌  [ ✓ حاضر ][◷][✕]                         │ statut choisi : la pastille s'élargit et montre son libellé
▌  Hifz  ● ◐ ○       Prépa  ✓ —             │ deuxième ligne, révélée après « présent » ou « en retard »
├───────────────────────────────────────────┤
▌ Youssef Trabelsi                          │
▌  [✓][ ◷ متأخر ][✕]   +5 +10 +15 +30 ⌚    │ pastilles « minutes de retard » en ligne
├───────────────────────────────────────────┤
┆ Omar …                       (non saisi)  │ trait pointillé = non saisi
┆  [✓][◷][✕]                                │
├───────────────────────────────────────────┤
│  [ Tous présents ]          [ Clôturer ✓ ]│ barre d'action collante, à portée du pouce
└───────────────────────────────────────────┘
```

**Comportement**
- **Un geste par information**, enregistré immédiatement avec une mise à jour optimiste. Un **point d'état** sur la ligne indique « en cours », « enregistré » ou « erreur ».
- **Présent** : la ligne s'agrandit (animation) pour révéler hifz et préparation (si ces modules sont actifs). Une petite horloge permet de saisir l'heure d'arrivée, facultative. Si elle dépasse le seuil, le membre passe en **retard** avec une explication brève.
- **En retard** : des pastilles **+5, +10, +15, +30** apparaissent en ligne, plus « heure exacte ». On n'ouvre pas le clavier.
- **Absent** : la ligne affiche en ligne `بعذر` / `بدون عذر` (excusé / non excusé), puis les motifs en pastilles : مرض (maladie), سفر (voyage), امتحان (examen), عمل (travail), ظرف عائلي (raison familiale), آخر (autre), plus une note. Pas de fenêtre modale bloquante. Hifz et préparation passent en « non saisi ».
- **Tous présents** :
  - n'agit **que sur les membres non saisis**, sans jamais écraser une absence déjà saisie ;
  - déclenche une vague d'animation de haut en bas ;
  - affiche un message « تراجع » (annuler) pendant 6 s.
  « Tous préparés » apparaît si le module préparation est actif.
- **Clôturer** : une feuille récapitule la séance (« 3 membres non saisis seront marqués absents »), puis l'animation du sceau s'affiche avec le résumé.
- **Raccourcis clavier sur ordinateur** : ↑/↓ pour changer de membre ; 1/2/3 pour présent, retard, absent ; 4/5/6 pour le hifz ; 7/8 pour la préparation ; `/` pour rechercher. On utilise des chiffres parce que la position des lettres change avec le clavier arabe.

**Variante à tester en phase 0 : « vue par axe ».** Un contrôle segmenté [الحضور | الحفظ | التحضير] en haut de l'écran n'affiche qu'**un axe** à la fois. Les lignes tiennent sur 56 px, ce qui montre environ 12 membres par écran au lieu de 6. La vue complète, une ligne par membre avec les trois axes, reste la vue par défaut, comme l'exige le cahier ; la vue par axe sert d'accélérateur. On valide avec 2 ou 3 vrais responsables sur leur téléphone.

**Ordinateur** : un tableau dense, une ligne de 48 px par membre avec les colonnes nom, présence, heure, hifz, préparation et note. Le panneau latéral montre l'historique récent du membre sélectionné.

#### B. « Aujourd'hui » (accueil d'un responsable)

```
┌──────────────────────────────────────────┐
│ Mardi 8 décembre · 17 جمادى الآخرة       │ hégirien facultatif
├──────────────────────────────────────────┤
│ ┌──────────────────────────────────────┐ │
│ │ مجلس النور · 18:30 (dans 40 min)     │ │ carte principale
│ │ ◯ 0/25 saisis                         │ │ l'anneau se remplit pendant la saisie
│ │      [  ابدأ التسجيل  ]  (commencer)  │ │ gros bouton
│ └──────────────────────────────────────┘ │
│ À traiter                                │
│  • 1 séance en attente (jeu. 3 déc.)  ›  │
│  • 2 alertes                          ›  │
│ Cette semaine   [mar ●][jeu ○][sam ○]    │ bande horizontale
│ Assiduité 4 sem.  ▁▃▅▆ 86%               │ sparkline par مجلس
└──────────────────────────────────────────┘
```

#### C. Fiche membre (vue membre) : tout sur un seul écran de téléphone

```
┌──────────────────────────────────────────┐
│ ✦ (cadre fin, coins zellige)             │
│   Ahmed Ben Ali · مجلس النور             │
│      ╭───╮                               │
│     ( ◎◎◎ )   Présence 90% · Hifz 78%    │ trois anneaux concentriques
│      ╰───╯    Préparation 85%            │
│   ✦ Série : 7 séances consécutives       │ étoile à 8 branches (accent safran)
│   ● ● ● ◐ ● ● ✕ ● ● ● ● ●                │ 12 dernières séances, chronologie RTL
│   Dernières séances                    › │ 3 lignes, « tout voir » ouvre une feuille
│   Mon مجلس : 25 membres · 31 séances · 84%│ agrégats seulement, aucun nom
└──────────────────────────────────────────┘
```

Formulation **positive** : « حضرت 18 من 20 جلسة » (tu as assisté à 18 séances sur 20) plutôt que « غبت مرتين » (tu as été absent deux fois). Pas de rouge vif.

#### D. Vue d'ensemble d'un مجلس, sur ordinateur (bento, sans défilement à 1440 × 900)

```
┌──────────────┬──────────────┬──────────────┬───────────────────────────┐
│ Présence 86% │ Hifz 74%     │ Prépa 81%    │ Prochaine séance          │
│ ▁▃▅▆▇ +4 pts │ ●62 ◐12      │ ▅▆▅▇         │ jeu. 10 déc. 18:30 [Ouvrir]│
├──────────────┴──────────────┴──────────────┼───────────────────────────┤
│ Heatmap membres × 12 dernières séances     │ Alertes (3)               │
│ (cellules colorées, survol = détail)       │ • Omar : 3 absences       │
│                                            │ • Baisse de la préparation│
├────────────────────────────────────────────┼───────────────────────────┤
│ Répartition : ▇▇▇▇▇▇▇▇▅▅▃▂ (barre empilée) │ لوحة الشرف : top 3        │
└────────────────────────────────────────────┴───────────────────────────┘
```

Sur mobile : carrousel d'indicateurs, puis onglets [نظرة عامة | الجلسات | الأعضاء | الإحصائيات].

#### E. Membres
- Liste et détail côte à côte. Chaque ligne montre le nom, une mini-barre de présence, la série et le point du dernier statut.
- Un clic ouvre le panneau ou la feuille avec la fiche (version admin) et les actions : modifier, régénérer le code, imprimer le code, déplacer ou copier, archiver, supprimer.
- **Ajout en masse** :
  1. on colle un nom par ligne ;
  2. un aperçu tabulaire s'affiche, avec les **doublons détectés** grâce à la normalisation arabe et à une comparaison approximative ;
  3. on décoche si besoin et on confirme.

#### F. Calendrier
- Grille mensuelle RTL. Le premier jour de la semaine vient de la locale ou d'un réglage (Q11).
- Chaque jour affiche une pastille de statut (prévue, ouverte, en attente, close, annulée ou congé).
- Un clic ouvre une feuille d'actions : ouvrir, annuler (avec motif), marquer comme congé, rouvrir, ajouter une séance exceptionnelle. L'ajout est désactivé si le jour a déjà une séance.

#### G. Page publique
- En haut, très visible, l'encart **« دخول الأعضاء بالرمز الشخصي »** (entrée des membres par code personnel) : 8 cases en LTR et un bouton.
- En dessous, une bande d'indicateurs (nombre de مجالس, membres, séances, taux de présence), puis la liste des مجالس publics avec **jour et heure** de réunion.
- Le tout tient sur un écran.

#### H. Comparatif super admin
- Tableau triable des مجالس avec des sparklines.
- Courbes de croissance et de départs.
- Heatmap **jour × créneau horaire**, colorée par le taux de présence, qui montre les meilleurs moments.

#### I. Feuille de codes imprimable
- Grille A4 de 3 × 8 cartes. Chaque carte porte le nom, le code en gros (police à chasse fixe), un QR vers `/m#CODE` et le nom du مجلس.
- Pointillés de découpe.

### 8.7 Visualisation des données
- **Anneaux** pour les trois axes (fiche membre), **sparklines** pour les tendances, **barre empilée horizontale** pour la répartition des statuts (plutôt qu'un donut), **heatmap** pour l'assiduité.
- **Sens du temps** : en RTL, **le passé est à droite et le présent à gauche**, comme dans le calendrier. La convention varie selon les pays (Apple, Material), donc on **valide avec les utilisateurs** en phase 0.
- **Couleur jamais seule** : formes et libellés systématiques, et vérification de lisibilité pour le daltonisme.
- **Dignité** :
  - le tableau d'honneur montre **seulement le haut** (top 10), jamais de classement du bas ;
  - les membres sous le minimum de séances n'y figurent pas, selon le réglage ;
  - les alertes sont formulées de façon bienveillante : « قد يحتاج إلى تواصل » (pourrait avoir besoin d'être contacté) plutôt que « risque d'abandon ».

### 8.8 Animations et micro-interactions

| Moment | Animation | Durée et courbe |
|---|---|---|
| Geste sur un statut | **« Tache d'encre »** : le fond se remplit en cercle depuis le point touché (`clip-path`), l'icône rebondit légèrement, et le trait de marge change de couleur | 180 ms, accélération en sortie (*ease-out*) |
| Statut choisi | La pastille **s'élargit pour montrer son libellé**, les autres se réduisent à l'icône (animation de mise en page Motion) | ressort, 220 ms |
| Révélation de la ligne hifz et préparation | La hauteur s'ouvre et le contenu apparaît en fondu | 200 ms |
| Compteurs | Chiffres qui **défilent** comme un compteur mécanique | 300 ms |
| « Tous présents » | **Vague** de haut en bas, avec 15 ms de décalage par ligne | 400 ms au total |
| Autre responsable | Lueur douce sur la ligne et initiale de l'auteur | 600 ms |
| Sauvegarde | Point qui pulse, puis coche ; en cas d'erreur, légère secousse et pastille terre cuite | — |
| Feuille du bas | Ressort, **glisser pour fermer** | raideur 400, amortissement 40 |
| Clôture de séance | **Sceau « خُتمت الجلسة »** (séance close) : apparition à 140 % puis retour à 100 % avec une légère rotation, éclaboussure d'encre, vibration courte sur Android | 700 ms |
| Anneaux | Tracé du trait et chiffre qui compte jusqu'à sa valeur | 800 ms, ease-out |
| Heatmap | Cellules qui apparaissent **en diagonale**, de droite à gauche | 30 ms de décalage par cellule |
| Navigation | **View Transitions** : la carte d'un مجلس se transforme en en-tête. En RTL, « avancer » **entre par la gauche** | 250 ms |
| Chargement | Étoile à 8 branches qui s'assemble (pas de squelettes à reflet) | en boucle |
| Hors ligne | Bandeau qui descend ; les boutons de saisie se désaturent et sont désactivés | 200 ms |

Règles :
- une animation **ne bloque jamais** une saisie ;
- avec `prefers-reduced-motion`, tout devient un fondu bref ou instantané ;
- micro-interactions de 120 à 200 ms, transitions de 200 à 300 ms, célébrations de 800 ms au plus et **rares**.

### 8.9 RTL et accessibilité
- `<html lang="ar" dir="rtl">`. **Uniquement des propriétés CSS logiques** ; un lint interdit `left`, `right`, `ml` et `mr`.
- **Icônes inversées** en RTL : flèches, chevrons, « retour », « suivant ».
- **Icônes non inversées** : coche, horloge, lecture et pause, et le QR.
- Les codes, heures, numéros de téléphone et emails sont isolés en `dir="ltr"` (`<bdi>`) pour éviter les inversions bidirectionnelles.
- Contraste WCAG AA, focus visible (anneau couleur safran), libellés ARIA en arabe, navigation complète au clavier (React Aria).
- Cibles tactiles de 44 px minimum ; les zones d'action sont en bas de l'écran (pouce).
- Les champs d'heure de React Aria en RTL sont **corrigés pour afficher HH:MM** et non MM:HH. On le vérifie dans les tests E2E.

### 8.10 Ton des textes
- Arabe simple et chaleureux. On vouvoie collectivement dans l'administration (`سجّلوا`, enregistrez) et on tutoie le membre (`حضرتَ`, tu as assisté).
- Exemples : « لا توجد جلسة اليوم — استمتع بيومك » (pas de séance aujourd'hui, bonne journée), « تم الحفظ » (enregistré), « لا يوجد اتصال — التسجيل معطّل مؤقتًا » (pas de connexion, saisie temporairement désactivée).
- Un responsable arabophone relit tous les libellés avant le lancement. Ils sont centralisés dans `ui/strings.ar.ts`.

---

## 9. PWA et réseau
- `app/manifest.ts` : `name: "مجلس"`, `lang: "ar"`, `dir: "rtl"`, `display: "standalone"`, couleur de thème `--primary`, icônes *maskable* (étoile à 8 branches).
- `start_url: "/?pwa=1"` redirige vers `/app` si le visiteur est connecté comme responsable, vers `/m` s'il a un cookie membre, sinon vers `/`.
- **Service worker minimal**, écrit à la main ou avec Serwist :
  - pré-cache du squelette de l'application, des polices et d'une page « hors ligne » ;
  - **aucune donnée en cache** (confidentialité et fraîcheur) ;
  - réseau uniquement pour `/api`.
- **Détection hors ligne** : `navigator.onLine`, les événements `online`/`offline` et l'échec des sondages, ce qui donne un bandeau et une saisie désactivée. Une mutation en cours qui échoue est annulée et la ligne passe en erreur, avec un bouton pour réessayer.
- **Installation iOS** : une feuille d'aide montre « Partager, puis Sur l'écran d'accueil ». Sur Android, on utilise l'invite native.

---

## 10. Rapports, exports, import

### 10.1 PDF par impression du navigateur
- Routes `/print/...` : mise en page A4 RTL, `@page { size: A4; margin: 15mm }`, en-tête avec le nom du مجلس et la période, polices embarquées, sauts de page maîtrisés.
- Le bouton « تصدير PDF » (exporter en PDF) ouvre la vue d'impression et lance `window.print()`. L'utilisateur choisit « Enregistrer en PDF ». Sur iPhone, cela passe par le menu de partage.
- Limite : ce n'est pas un téléchargement direct en un clic. Si c'est indispensable, une **v2** utilisera Chromium côté serveur, plus lourd sur Vercel.
- Types de rapports :
  - séance ;
  - mensuel, trimestriel, annuel (par مجلس) ;
  - par membre ;
  - global (super admin).

### 10.2 Excel
- ExcelJS côté serveur, envoyé en flux par un route handler.
- Chaque feuille a `views: [{ rightToLeft: true }]`, des en-têtes arabes figés, des largeurs de colonnes réglées, des couleurs de statut et des formats en pourcentage.
- Feuilles : ملخص (résumé), الجلسات (séances), الأعضاء (membres), السجل التفصيلي (registre détaillé).

### 10.3 Import (super admin)
Assistant en 4 étapes :
1. **Fichier** (.xlsx ou .json). Un **modèle** est téléchargeable.
2. **Correspondance des colonnes**, détectée automatiquement d'après les en-têtes arabes.
3. **Aperçu et validation** : erreurs ligne par ligne, doublons, dates invalides.
4. **Confirmation** : tout est écrit en **une transaction**, avec un `import_batch_id`. On peut **annuler un import entier** tant qu'il est récent.

---

## 11. Audit, corbeille, sauvegardes
- **Audit** :
  - chaque mutation écrit `before` et `after` (le diff) **dans la même transaction**, y compris chaque geste de saisie (une ligne compacte) ;
  - l'écran de consultation se filtre par entité, auteur et période, et affiche un diff lisible en arabe.
- **Journal des connexions** : succès et échecs, IP, appareil ; comptes admin **et** saisies de code membre.
- **Corbeille** :
  - elle contient les مجالس, membres et séances supprimés ;
  - **restauration en un clic** pendant 30 jours, puis purge automatique ;
  - supprimer un مجلس masque ses enfants sans les effacer ;
  - la suppression définitive anticipée exige le mot de passe et le nom du مجلس.
- **Sauvegardes** :
  - un JSON compressé par jour dans **Vercel Blob privé** (`backups/AAAA-MM-JJ.json.gz`), 30 copies conservées ;
  - le super admin peut aussi lancer un **export manuel** ;
  - restauration par un script documenté (`pnpm db:restore <fichier>`), **testé en phase 7** ;
  - la fonction de restauration à un instant donné de Neon sert de filet de sécurité supplémentaire.

---

## 12. Alertes (dans l'application seulement)
Elles sont calculées à la lecture (pas de tâche de fond) pour chaque مجلس :

| Règle | Déclencheur (réglable) |
|---|---|
| Absences consécutives | ≥ `absence_alert_streak` (3 par défaut) |
| Retards répétés | ≥ 3 retards sur les 5 dernières séances |
| Préparation ou hifz manquants | ≥ 3 séances consécutives |
| Baisse | % de présence sur les 4 dernières séances inférieur d'au moins 25 points au % des 12 précédentes, pour un membre ou un مجلس |
| Risque de décrochage | ≥ 2 absences sur les 3 dernières séances **et** tendance à la baisse |
| Séance oubliée | une séance « en attente » non traitée |

- Chaque alerte a une clé stable, de la forme règle + membre + dernière séance.
- « تمت المتابعة » (suivi effectué) la masque jusqu'à un nouvel événement.
- Le nombre d'alertes apparaît en badge dans la navigation.

---

## 13. Tests et qualité
- **Unitaires (Vitest, couche `domain/`)** :
  - chaque formule du §6 et chaque cas limite du §6.3 ;
  - toutes les transitions de la machine à états ;
  - génération et normalisation des codes ;
  - normalisation arabe de la recherche ;
  - règles d'alertes ;
  - départages du classement.
- **Permissions** : un test pour **chaque rôle × chaque action** de la matrice du §7.1, plus le cas « responsable d'un autre مجلس ».
- **Intégration (Vitest + PGlite en mémoire)** :
  - écritures concurrentes champ par champ ;
  - règle « absent » côté serveur ;
  - rapprochement idempotent (appelé deux fois, même résultat) ;
  - une écriture d'audit pour chaque mutation ;
  - verrouillage après 5 échecs ;
  - invalidation de la session membre après régénération du code.
- **E2E (Playwright)**, en viewport mobile 390 × 844 et ordinateur 1440 × 900 :
  - un responsable saisit une séance complète ;
  - « Tous présents » puis annulation ;
  - clôture ;
  - un membre se connecte par code et par lien `#` ;
  - **la page publique ne contient aucun nom** ;
  - impression des vues ;
  - bandeau hors ligne ;
  - champs d'heure en HH:MM.
- **CI** (GitHub Actions) : lint, typage, tests unitaires et d'intégration à chaque push ; E2E sur les *previews* Vercel.

---

## 14. Feuille de route

> Estimation pour **un développeur seul** à temps plein, assisté par Claude Code. Le total est d'environ **12 à 15 semaines**. Les phases se suivent, mais P5 et P6 peuvent se chevaucher.

| Phase | Contenu | Livrable et critère de fin |
|---|---|---|
| **P0 — Cadrage et design** (1–2 sem.) | Répondre aux questions du §16 ; planche d'inspiration (captures Mobbin, applications de halaqa, Thmanyah) ; tests de polices ; jetons de couleur ; **prototype cliquable de l'écran de séance** (vue complète et vue par axe) testé par 2–3 responsables sur leur téléphone | Tokens figés, écran de séance validé, sens du temps des graphiques tranché |
| **P1 — Fondations** (1 sem.) | Dépôt, Next.js, Tailwind et tokens, Biome, schéma Drizzle et migrations, PGlite en local, Neon et Vercel (région fra1), Better Auth, `can()`, `audit()`, CI | Connexion admin avec 2FA, déployé sur une preview Vercel |
| **P2 — مجالس et membres** (1–1,5 sem.) | CRUD des مجالس, affectation des responsables, membres, ajout en masse, codes (génération, régénération, feuille imprimable avec QR) | Un مجلس et 25 membres créés, feuille de codes imprimée |
| **P3 — Planning et séances** (1,5 sem.) | Planning hebdomadaire historisé, génération des séances, machine à états, `reconcile`, calendrier, annulation et congés, séances exceptionnelles | Tests de la machine à états au vert, calendrier fonctionnel |
| **P4 — Écran de séance** (2 sem.) | Saisie champ par champ, règles serveur, sondage multi-responsables, mises à jour optimistes, tous présents et annulation, retard, excuses, clôture et sceau, raccourcis, bandeau hors ligne | Deux téléphones saisissent la même séance sans conflit ; 25 membres saisis en **moins de 60 s** |
| **P5 — Statistiques et suivi** (2 sem.) | Moteur `stats.ts`, fiche membre (anneaux, série, heatmap), vue d'ensemble en bento, tableau d'honneur, alertes, comparatif admin | 100 % des cas du §6 testés |
| **P6 — Public et partage** (1 sem.) | Page publique, saisie du code et anti-force brute, session membre, liens de partage et QR | E2E « aucun nom public » au vert |
| **P7 — Rapports et administration** (1,5–2 sem.) | Vues d'impression, export Excel RTL, import et annulation d'import, corbeille, journaux, sauvegardes et **essai de restauration** | Une restauration complète réussie depuis une sauvegarde |
| **P8 — Finitions et lancement** (1–1,5 sem.) | PWA, finition des animations, accessibilité, performance (démarrage à froid, prefetch), relecture des textes arabes, recette avec de vrais responsables, domaine, mise en production | Lighthouse ≥ 90 sur mobile, recette signée |

---

## 15. Coûts

| Poste | Départ | Quand payer |
|---|---|---|
| Vercel Hobby | 0 € | Hobby est réservé à un **usage non commercial**. Si l'association le requiert, Pro coûte ~20 $/mois |
| Neon Free | 0 € | Au-delà de 1 Go ou si la latence de démarrage à froid gêne : offre Launch |
| Vercel Blob (sauvegardes) | ~0 € | Quelques Mo par jour |
| Resend Free | 0 € | Quelques emails par mois suffisent |
| Nom de domaine | ~10–15 €/an (optionnel) | Sinon `*.vercel.app` |

---

## 16. Questions ouvertes à trancher en phase 0

1. **Format du code** : l'exemple du cahier est `MJ-8K4P2X`. Le préfixe `MJ-` est-il fixe ? Faut-il 8 caractères **en plus** du préfixe ?
2. **Chiffres** : latins 0-9 (usage maghrébin, notre proposition) ou arabes orientaux ٠-٩ ? Quel **pays et fuseau** par défaut ?
3. **Dénominateur du % hifz** : le texte dit « les séances où le membre était présent **et** où son hifz a été évalué », alors que la formule divise par « toutes les séances où il était présent ». **Nous proposons la première lecture**, sinon un hifz non saisi ferait baisser le pourcentage.
4. **Classement sous le minimum de séances** : faut-il masquer ces membres ou afficher leur % rapporté au total des séances ? Nous proposons d'en faire un réglage par مجلس.
5. **Absences créées par la clôture automatique** : « sans excuse » par défaut (notre proposition) ou « non précisé » ?
6. **Délai avant « en attente »** : le même que la clôture automatique (début + 5 h, notre proposition) ou dès l'heure de début dépassée ?
7. **Second facteur du super admin** : application TOTP (plus sûre) ou code par email (plus simple) ?
8. **Tableau d'honneur sur un lien public** : les prénoms y sont visibles. Faut-il l'accepter, ou afficher des initiales ?
9. **Date hégirienne** affichée à côté de la date grégorienne ?
10. **Départage par l'avance moyenne** : comment traiter les membres sans heure d'arrivée saisie (0 ou exclusion) ? Une arrivée **dans la tolérance** mais après le début compte-t-elle comme une avance négative ?
11. **Premier jour de la semaine** dans le calendrier : samedi, dimanche ou lundi ?
12. **Base de données** : valides-tu Neon via Vercel (recommandé), ou préfères-tu Turso (SQLite) ou Supabase ?
13. **Email d'envoi** pour les réinitialisations : un domaine dédié (Resend) ou une boîte existante (SMTP) ?

---

## 17. Sources consultées
- Vercel : SQLite non supporté, système de fichiers en lecture seule — https://vercel.com/kb/guide/is-sqlite-supported-in-vercel
- Vercel : limites des crons (Hobby : une fois par jour, ±59 min) — https://vercel.com/docs/cron-jobs/usage-and-pricing
- Vercel Blob, stockage privé — https://vercel.com/docs/vercel-blob/private-storage
- Neon, offre gratuite et transition depuis Vercel Postgres — https://neon.com/docs/introduction/plans · https://neon.tech/docs/guides/vercel-postgres-transition-guide
- Supabase, mise en pause des projets gratuits — https://supabase.com/docs/guides/platform/free-project-pausing
- Turso, tarifs, et rachat par Supabase — https://turso.tech/pricing · https://supabase.com/blog/supabase-is-acquiring-turso
- Drizzle avec PGlite — https://orm.drizzle.team/docs/get-started/pglite-new · Drizzle avec Neon — https://neon.com/docs/guides/drizzle
- Better Auth : 2FA, limitation de débit, reprise d'Auth.js — https://better-auth.com/docs/concepts/rate-limit · https://better-auth.com/blog/authjs-joins-better-auth
- Next.js : PWA, View Transitions — https://nextjs.org/docs/app/guides/progressive-web-apps · https://nextjs.org/docs/app/guides/view-transitions
- React Aria : internationalisation, dates et heures en RTL — https://react-aria.adobe.com/blog/rtl-date-time
- ExcelJS `rightToLeft` / absence d'option RTL dans SheetJS — https://git.sheetjs.com/sheetjs/sheetjs/issues/927
- react-pdf sans RTL natif — https://dev.to/zakher/fixing-rtl-text-made-with-react-pdfrenderer-34oh
- Licence de la police Thmanyah — https://ask.thmanyah.com/hc/en-001/articles/45993930027281-Thmanyah-Font-for-Everyone
- Conventions RTL : inversion des icônes, graphiques, chiffres — https://developer.apple.com/design/human-interface-guidelines/right-to-left · https://m2.material.io/go/design-bidirectionality · https://doc.wikimedia.org/codex/main/style-guide/bidirectionality.html
- Applications de halaqa (fiches App Store) : مقرأة https://apps.apple.com/ba/app/maqraa/id1633664084 · رتّل https://apps.apple.com/us/app/id1608794369 · حلقات https://apps.apple.com/mx/app/halaqat/id6458532007 · مساعد المحفظ https://apps.apple.com/app/id6768823143
- Heatmap « sans pression » (Heatbit) — https://apps.apple.com/app/id6755353964
- Collection Dribbble « Arabic Dashboards » — https://dribbble.com/mohamed-yaser/collections/7684789-Arabic-Dashboards
