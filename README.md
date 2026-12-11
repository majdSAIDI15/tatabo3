# مجلس — Majlis

Application web (PWA, interface en arabe, RTL) pour suivre la présence, la mémorisation (الحفظ) et la préparation (التحضير) dans les مجالس d'étude du Coran. Les exigences fonctionnelles sont dans le cahier des charges (`دفتر التحملات … .pdf`), les choix de conception dans [PLAN.md](PLAN.md).

## Démarrer en local

Prérequis : Node.js 22 ou plus. Pas de Docker ni de compte : la base locale est un Postgres embarqué (PGlite) stocké dans `.data/`.

```bash
npm install
cp .env.example .env.local      # puis renseigner APP_SECRET (voir ci-dessous)
npm run db:seed                 # données de démonstration (facultatif)
npm run dev                     # http://localhost:3000
```

Comptes de démonstration :

| Rôle | Nom d'utilisateur | Mot de passe |
|---|---|---|
| Super admin | `admin` | `admin-majlis-2026` |
| Responsable | `mod` | `mod-majlis-2026` |
| Membre | `member` (puis `member2`…) | `member-majlis-2026` |

L'admin et les responsables créent les membres et les ajoutent aux مجالس. Un membre peut avoir son propre compte, créé par lui-même (« أنشئ حسابك » sur la page de connexion, avec son nom complet pour retrouver sa fiche) ou par un responsable depuis sa fiche (« حساب العضو »). Avec ce compte, il coche ses عبادات jour par jour (صيام، قيام الليل، الورد، أذكار الصباح والمساء) et voit sa carte de statistiques. Chaque مجلس choisit dans ses réglages les عبادات qu'il compte dans ses statistiques. Depuis la fiche d'un membre, « رابط البطاقة » crée aussi un lien public vers sa carte (hexagone).

Ajouter les comptes membres et les عبادات à une base qui a déjà la démo : `npx tsx --env-file=.env.neon --conditions=react-server scripts/seed-demo.ts --ibadat-only`.

Mot de passe oublié : le super admin en définit un nouveau dans « الإدارة » → « المسؤولون ».

Pour générer un `APP_SECRET` : `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.

## Mettre en ligne sur Vercel + Neon

1. Pousser le dépôt sur GitHub, puis l'importer dans Vercel.
2. Dans le projet Vercel, aller dans **Storage**, ajouter **Neon** (Marketplace) et choisir la région **US East (N. Virginia)**, la même que les fonctions Vercel (`iad1` dans `vercel.json`). `DATABASE_URL` est alors ajoutée automatiquement.
3. Toujours dans **Storage**, ajouter un **Blob** en accès **privé**, pour les sauvegardes quotidiennes. `BLOB_READ_WRITE_TOKEN` est ajoutée automatiquement.
4. Dans **Settings → Environment Variables**, ajouter :
   - `APP_SECRET` : 32 octets aléatoires. **Ne jamais le changer ensuite** : il chiffre les liens de partage.
   - `CRON_SECRET` : une chaîne aléatoire.
   - `APP_URL` : l'adresse publique, par exemple `https://majlis.vercel.app`.
5. Déployer. Le build applique les migrations (`vercel.json`) et le cron quotidien est déclaré automatiquement.
6. Créer le premier super admin, une seule fois, depuis votre machine :
   ```bash
   DATABASE_URL="<url Neon>" APP_SECRET="<le même secret>" npm run db:create-admin -- "الاسم" admin "mot-de-passe"
   ```

## Commandes utiles

```bash
npm test             # tests unitaires et d'intégration (formules, machine à états, permissions, verrouillages)
npm run typecheck    # vérification des types
npm run lint         # Biome
npm run build        # build de production
```
