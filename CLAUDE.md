# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

The app is implemented (Next.js 16 + Drizzle + Postgres). The approved spec (cahier des charges, in Arabic) is `دفتر التحملات — تطبيق مجلس (الإصدار النهائي).pdf` and remains the source of truth. `PLAN.md` (in French) holds the design rationale, the UI/UX direction (§8) and the open questions (§16). The defaults chosen for those questions are listed at the end of this file.

**Reading the spec:** the PDF's text layer drops the lam-alef ligature (لا), and this inverts meaning. For example, the extracted text says moderators "can" create councils, but the rendered page says they **cannot**. Read the rendered page images, not just the extracted text.

## Commands

```bash
npm run dev                 # dev server on :3000 (local PGlite database in .data/pglite, auto-migrated)
npm run build               # production build;  npm start  serves it
npm test                    # Vitest: unit + integration (in-memory PGlite, no Docker)
npx vitest run tests/unit/stats.test.ts      # one file
npx vitest run -t "auto-closes"              # one test by name
npm run typecheck           # tsc --noEmit
npm run lint                # Biome (npm run format auto-fixes)
npm run db:generate         # after editing src/server/db/schema.ts: writes a new SQL migration in drizzle/
npm run db:migrate          # applies migrations to DATABASE_URL (Neon); runs automatically in the Vercel build
npm run db:seed             # demo data: 2 councils, ~10 weeks of history
npm run db:create-admin -- "Name" username "password"   # first super admin in production
npm run dev:session -- mod      # LOCAL ONLY: prints a staff cookie for curl/browser checks
```

- Demo accounts after `db:seed`: `admin` / `admin-majlis-2026`, `mod` / `mod-majlis-2026`, and members `member` (… `member2`) / `member-majlis-2026`.
- `scripts/seed-demo.ts` fills a database with a rich demo (moderators and members: password `demo1234`); `--ibadat-only` adds only the members' accounts and «عبادات» to a database that already has it.
- **PGlite allows one process at a time.** Stop `npm run dev` before running `db:seed`, `db:create-admin` or `dev:session` against `.data/pglite`, or the store can be corrupted. Delete `.data/pglite` to start over.
- Scripts run with `tsx --conditions=react-server` so that `import "server-only"` resolves. Tests alias it to an empty module in `vitest.config.ts`.
- Headless browsers crash intermittently against `next dev` on this machine. Take screenshots against `npm run build && npm start` instead.

## Architecture

```
src/domain/   pure TS, no I/O, unit-tested: stats.ts (every formula of cahier §4), session-state.ts (state machine),
              schedule.ts, attendance-rules.ts, alerts.ts, arabic.ts (search normalization), time.ts (timezones),
              ibadat.ts («العبادات»), evolution.ts, radar.ts
src/server/   db/ (schema.ts; client.ts = Neon when DATABASE_URL is set, else PGlite), auth/ (custom: staff-core,
              member-core, session.ts = cookies, lockout), permissions.ts (can/assertCan, single source of truth), audit.ts,
              services/* (all mutations)
src/app/      routes only. (auth)/: the home page `/` is the login page for everyone (/login redirects to it), /signup.
              me/: the member's own space. (public)/: /c/[token] member card links, /s/[token] council share pages.
              _card/: the stats card shared by /c/[token] and /me.
              app/(shell)/: pages with the nav. app/(focus)/: full-screen recording screen. print/: A4 views (PDF via the
              browser). api/: recording endpoints, Excel export, backup, daily cron. actions/: server actions.
src/ui/       design system: viz.tsx (hand-made SVG charts), sheet.tsx (React Aria bottom sheet), labels.ts, format.ts
```

Rules that span files:
- **Every mutation goes through a service** that calls `assertCan(actor, action, councilId)` and writes `audit()` *in the same transaction*. Server actions and route handlers are thin wrappers: `run()` in `server/result.ts` and `staffRoute()` in `server/api.ts`. They map `UserError`, `ForbiddenError` and `ConflictError` to Arabic messages.
- **Lazy reconciliation instead of frequent crons.** The Vercel Hobby plan allows one cron a day, so `reconcileCouncil()` runs at the start of reads (`loadCouncilData`, the recording page…), throttled to once a minute per council.
  - It generates sessions from the versioned weekly schedule, 56 days ahead.
  - It applies the timed transitions: auto-close, or "pending".
  - `/api/cron/daily` also reconciles every council, then purges the 30-day trash and writes the backup.
- **Field-level recording.** `POST /api/sessions/[id]/record` upserts one field group: attendance, memorization or preparation.
  - The server enforces the rules: absent clears memorization and preparation, an arrival past the threshold means late, and memorization on a member who isn't attending is a 409.
  - Every row carries a `version` from a Postgres sequence.
  - The recording screen polls `GET …/changes?since=<version>` every 4 s and never overwrites a field it is still saving.
- **Entering past days** is a main use case. `ui/day-picker.tsx` (home page, council header, recording screen) opens any day, or adds a session on a day that had none.
  - When a past day is opened late, its auto-close delay runs from that opening, not from the session's start (`autoDeadline`).
  - Members registered after that day are offered on the recording screen; adding them moves their join date back (`backdateMembers`).
- **The council dashboard** (`(shell)/m/[id]/page.tsx` + `evolution.tsx`) shows one measure at a time, the council against one selected member. «النتيجة العامة» (`overallScore` in `domain/evolution.ts`) is the average of attendance, memorization, preparation and the daily «عبادات» over the modules that are on; it is the default measure and is also shown on the member card. Each point of `domain/evolution.ts` averages the last 4 sessions, because one session is only 0% or 100% for a member.
- **Statistics are computed in TypeScript** (`domain/stats.ts`) from the loaded rows, never in SQL. The app, the exports, the member card and the share pages share one implementation. Only `closed` sessions count.
- **Members can have their own account** (username + password, on `people`), by the owner's choice (December 2026, after a period without any member access). The staff still create members and add them to councils; members never join a council, record attendance, memorization or preparation, or see anyone else.
  - The account is opened by the member («أنشئ حسابك», `signup` in `services/accounts.ts`: the exact full name takes over the record the staff made, similar names are offered first) or by the staff from the member sheet (`setMemberAccount`), who then hand the username and password over. Changing the password or removing the account ends the member's logins; their data stays.
  - One login form for everyone: `signIn` (auth/member-core.ts) sends a staff username to `/app` and any other to `/me`. Usernames are unique across `staff_users` and `people`. Member cookie: `majlis_member`, 180 days.
  - `/me`: «عباداتي» (today's ticks, a calendar for past days, streaks, the month's counts), the member's stats card, and changing their password. No member codes: don't add them back.
  - Moderators add someone who is already in another council by searching everyone (`peopleToAdd`, `addPerson`), or create a new person by name.
  - Same-name `people` rows are one person for the search list, because adding the same name to two councils creates two rows.
  - Profile pictures: `people.avatar` is `preset:1`…`preset:10` (original SVGs in `public/avatars`, drawn for the app: no images taken from the web) or `upload:<version>` (a photo resized to 256 px in the browser, stored base64 in the `avatars` table, served by `/api/avatar/[id]`). `avatarUrl()` turns it into a URL; `<Avatar>` shows it, or the first letter, next to every member name.
  - **Card links** (`services/cards.ts`, table `card_links`): the staff create a public link `/c/<token>` to one member's stats card, renew it (the old one stops) or stop it. The card shows all the member's councils; chips choose the one displayed.
  - **The card is an hexagon** (`ui/radar.tsx`, axes in `domain/radar.ts`): attendance, punctuality, memorization, mastery, preparation and recent regularity (last 8 sessions), plus «العبادات» when the council counts them. The axes of a module that is off disappear, so the shape becomes a pentagon or a square. The same chart is in the member sheet.
- **«العبادات»** (`domain/ibadat.ts`, table `ibadat_entries`: one row per practice done on a day): صيام، قيام الليل، الورد، أذكار الصباح، أذكار المساء. The data belongs to the person, whatever their councils; only the member ticks them (`setIbadah`: never a future day, up to a year back; not audited, they are personal notes).
  - Each council chooses which ones it counts (`councils.ibadat`, settings). They then appear in its dashboard («العبادات» measure), the member sheet, the hexagon and «النتيجة العامة».
  - Rates: days ticked ÷ days counted, from the member's first tick ever and their join date (a day without a tick counts as not done; someone who never ticked has no rate, not 0%). Fasting is counted in days and never averaged. Each point of the dashboard curve looks at the 28 days before that session.
- **Never change `APP_SECRET` after launch**: it encrypts the share links and the card links.
- **Staff login is username + password only, by the owner's explicit choice** ("pas besoin de sécurité"). This overrides the spec: no second factor, no lockout on login, no email anywhere. Don't add them back. The super admin sets and changes passwords in the moderators screen.
- **The only lockout left** is on the password asked before a permanent deletion: 5 failures lock for 15 min, and the lock doubles on each repeat.
- **Dignity principle:** other members' names are never listed on public pages (the signup form only suggests up to 5 names similar to what was typed). A card link and `/me` show only that member's stats, and the honor board shows only the top of the ranking.
- **Help bubbles:** unclear tabs and buttons carry an «ⓘ» (`<Info k=… />` from `ui/info.tsx`). It opens on mouse hover or on tap. All texts live in `ui/help.ts`: add new ones there, not inline.
- **Styling:**
  - Tailwind v4 tokens live in `globals.css` (`--paper`, `--ink`, `--primary`, the status colours…).
  - Use logical properties only (`ms-`, `pe-`, `start-`), and wrap Latin data in `.ltr` or `dir="ltr"`.
  - Percentages go through `fmtPct`, an LTR isolate, so "94%" never renders as "%94".

## Owner requirements (beyond the spec)
- Host on **Vercel** (region iad1 = Washington, next to the Neon database in us-east-1; see `vercel.json`. Keep both in the same region: every page makes several queries) with **Neon Postgres** from the Vercel Marketplace, which is the owner's choice. Use PGlite locally. Keep the architecture simple.
- The UI/UX must be polished and practical: comfortable to use, easy to read, information found fast, and **minimal scrolling**. Animations are welcome.
- **Avoid the generic "AI-generated" look**: no indigo or purple gradients, no glassmorphism, no stock shadcn cards, no Lucide or emoji icons, no Inter, no Cairo or Tajawal by default. The chosen direction is « الدفتر »: an ink-and-paper attendance-register metaphor (see PLAN.md §8).
- The owner writes in French. The app UI is Arabic only.

## What the app is

"مجلس" (Majlis) is a cloud web app for running Quran study circles (مجالس). For each member in each session it tracks three things:
- **Attendance:** present, late or absent, with arrival time and absence excuses.
- **Memorization (الحفظ):** متقن (mastered), يحتاج مراجعة (needs review) or غير حافظ (not memorized).
- **Preparation (التحضير):** حضّر (prepared) or لم يحضّر (not prepared).

Hard constraints:
- The UI is in Arabic only and RTL everywhere, including printed and exported PDF/Excel reports.
- It is a responsive, installable PWA, optimized for one-handed use on a phone.
- It needs a network connection and has no offline data entry. When the connection drops, show a banner and disable the recording buttons.

## Roles (enforce authorization on the server, on every request)

| Role | Login | Scope |
|---|---|---|
| Super Admin | Username and password | Everything: creates, archives and deletes councils; manages moderator accounts and assignments; data import; audit and login logs; trash restore; cross-council comparison. |
| Moderator | Username and password | Only the councils assigned to them (many-to-many in both directions). Manages members, schedule, recording, council settings and share links. **Cannot** create or delete councils, and **cannot** manage moderator accounts. |
| Member | Username and password (optional) | Only `/me`: ticks their own «عبادات» and sees their own stats card. The staff can also send them a link to that card. Nothing about other members. |
| Public visitor | None | Sees only the login page at `/`. Can open the council share links and member card links they were given. |

Dignity principle: lists of absences, lateness, and memorization or preparation shortfalls are visible only to the Super Admin and to that council's moderators.

## Domain model and rules that span modules

- **Adding members:** only the super admin and moderators add members (members have no access). Bulk paste shows a preview and warns about duplicates. A member can be moved or copied to another council and keeps their history. Join date defaults to the date added and can be edited.
- **Per-council module toggles:** the memorization and preparation modules can each be turned off. When a module is off, its fields disappear from the recording screen and from reports.
- **Scheduling:** each council has its own weekly schedule in its own timezone. Sessions are generated from that schedule, and extra sessions can be added. A council can have at most one session per day.
- **Session states:**
  - The states are scheduled, open, pending confirmation (معلّقة بانتظار التأكيد), closed and cancelled. A cancelled session can also be marked as a holiday.
  - An open session with some attendance recorded closes automatically 5 hours after its start. The limit is configurable up to 24 hours. Every member not yet recorded becomes absent.
  - A scheduled session whose time passes with no attendance recorded at all becomes **pending confirmation**. It does **not** close as a mass absence.
  - Admins and moderators can reopen a closed session.
- **Recording screen:**
  - "Mark all present" sets attendance only. Memorization and preparation stay "not recorded". There is also a "mark all prepared" button when the preparation module is on.
  - An optional arrival time next to "present" gives early-arrival minutes, which are used as a tie-breaker. If that time is past the council's lateness threshold, the status changes to late automatically, with a warning.
  - For a late member, an optional arrival time gives the minutes late.
  - An absence is either excused or unexcused, with a reason (illness, travel, exam, work, family, other) and an optional note.
  - An absent member's memorization and preparation are set to "not recorded" automatically, so they are not counted as shortfalls.
- **Concurrency:** each tap saves its own field at once, atomically (field-level atomic save), so several moderators can record the same session at the same time without overwriting each other. The screen shows live counters and instant search by name.
- **Soft delete:** deleted councils, members and sessions go to a trash bin for 30 days. Permanently deleting a council or a moderator needs the Super Admin's password again, plus typing the council's name for a council. Repeated wrong attempts trigger a temporary lockout. Archiving hides an item from active lists but keeps all of its history. Disabling a moderator account ends their current login session at once.
- **Audit:** every create, update and delete is logged with who did it, when, the old value and the new value. Successful and failed logins are logged too.
- **Backups:** an automatic backup runs daily and the last 30 are kept. The Super Admin can also export a backup manually.
- **Smart alerts:** these appear only inside the app, for moderators and admins; there are no WhatsApp or SMS messages. They flag:
  - N consecutive absences (configurable per council)
  - repeated lateness
  - repeated sessions not prepared or not memorized
  - a drop against the member's or council's own average
  - members at risk of dropping out
  - pending-confirmation sessions that were never resolved

## Calculation rules (section 4 of the spec; these need automated tests)

- **Counted sessions:** only completed or closed sessions count. Future, cancelled, holiday and pending-confirmation sessions are excluded.
- **Membership window:** nothing before a member's join date or after their archive date counts against them.
- **Attendance %** = (present + late) ÷ the member's counted sessions × 100. Late counts as attended, and the minutes late are still recorded.
- **Memorization %** = (متقن + يحتاج مراجعة) ÷ sessions the member attended × 100. Absences are excluded, and the two positive grades are still reported separately.
- **Preparation %** = (حضّر) ÷ sessions the member attended × 100.
- **Streak:** present or late adds 1. A cancelled session leaves it unchanged. Any absence, excused or not, resets it to 0.
- **Leaderboard:** members are ranked by attendance % in descending order. A member must reach the council's minimum number of counted sessions, or else the percentage is shown against all completed sessions. Ties are broken in this order:
  1. average early-arrival minutes
  2. higher memorization %
  3. higher preparation %
  4. fewer total minutes late

  There are no individual or group goals.

## Other required features

- **Public page:** dropped by the owner. The home page `/` is the staff login page (a logged-in staff member is sent to `/app`). The `councils.is_public` column is kept but no longer used or shown.
- **Share links:** a link per council that shows only the sections the moderator picks (stats, leaderboard or calendar). The link can be revoked or regenerated, has a QR code and a copy button.
- **Reports:** session, monthly, quarterly and yearly reports, per council or per member, plus an all-councils report for the Super Admin. All export to PDF and Excel with correct Arabic RTL.
- **Dashboards:** a heatmap of member attendance across sessions, with filters by period, member and status. The Super Admin also sees a cross-council comparison: growth and dropout, and the best days and times.
- **Import:** a Super Admin-only one-time import of earlier data from Excel or JSON.

## Security requirements

- Hash passwords with a standard secure algorithm.
- Login sessions expire automatically.
- The spec also asks for lockouts on member codes and staff logins, and for password reset by email. The owner dropped all three.
- The app must scale to dozens of councils and hundreds of members.

## Defaults chosen for the open questions (PLAN.md §16; change them if the owner decides otherwise)

- **Locale:** Western digits 0-9 (`LOCALE = "ar-u-nu-latn"` in `ui/format.ts`). The default timezone is `Africa/Tunis`, and the calendar week starts on Monday.
- **Rates:** the memorization and preparation denominator is the attended sessions *where a rating was recorded*.
- **Auto-close:** absences it creates are "absent without excuse", flagged `attendance_source = auto`. A session becomes "pending" after the same delay (start + `auto_close_hours`) if nothing at all was recorded.
- **Leaderboard:** members below the minimum are hidden by default (council setting `leaderboard_below_min_mode`). For the earliness tie-break, a member without a recorded arrival time counts as 0.
- **Authentication** is custom (scrypt, database sessions, a lockout table) instead of Better Auth as PLAN.md §3 suggested. This means fewer moving parts, and only the staff log in.
- **Not built yet:**
  - the Excel/JSON import wizard (cahier §3.8). The `admin.import` permission and the `import_batches` table already exist.
  - a printable report per member.
  - View Transitions page animations.
