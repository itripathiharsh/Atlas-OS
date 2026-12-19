# Standup: async daily check-ins

**Status:** spec, not built · **Owner:** By HVT · **Plugs into:** Atlas My Work, Projects, project health (premium add-on)
**Working name:** "Standup". Check that the name and domain are free before launch. A more distinctive name may be better.

---

## 1. What it is

Standup replaces the daily 15-minute status meeting with a **60-second written check-in**. Every morning each person gets a link (or an in-app card) and answers: **What did you do yesterday? What will you do today? Anything blocking you?** The team lead gets **one rolled-up summary**, blockers are flagged, and the history becomes a searchable work log.

Plugged into Atlas:
- People can pick their Atlas tasks into "today".
- **Blockers flow into Atlas project health** as blockers.
- Managers see the team summary on My Work.
- It skips people on leave or on a holiday.

**Who it's for:** engineering, product, design, ops and agency teams of 3–50, especially distributed teams across Indian cities and timezones.

**What it is not:** not time tracking, not a task manager (Atlas has projects and tasks), and not a surveillance tool.

---

## 2. Core ideas
1. **Under 60 seconds or people stop.** Three short boxes, yesterday prefilled from the previous "today", and keyboard-first.
2. **Respect the calendar.** No prompt on weekends, public holidays for the person's state, or approved leave.
3. **Blockers are the most valuable output.** Every blocker gets an owner and a status until it's resolved.
4. **Readable summary over raw text.** The lead reads one digest, not ten messages.
5. **No guilt-tripping.** It shows participation as a team rate, and there's no public "who didn't post" shaming.

---

## 3. Features

### 3.1 Teams and schedules
- Teams with members and a lead. One person can be in several teams.
- **Schedule per team**: which days, the prompt time (each person's local time, IST by default) and a summary time (e.g. prompt 09:30, summary 11:00).
- **Question set per team**: the default three questions, or custom ones (e.g. "Mood 1–5", "Any PRs to review?"). Up to 5 questions.
- **Skip rules**: weekends, the person's state holiday calendar, approved leave (from Atlas when connected), and a personal "I'm off today" toggle.

### 3.2 Answering
- **Email at prompt time** with a one-click link (signed token, no login).
- **Web app / in-app card** in Atlas, when connected.
- **Yesterday prefilled** from the previous day's "today" answer, so people can tick or edit it.
- **Pick Atlas tasks** into today (when connected): a searchable list of the person's open tasks, and a ticked task is linked.
- **Blocker box** with an optional "who can unblock this?" (pick a person) and a severity (slowing me down / fully blocked).
- **Mood (optional)**: 1–5 emoji, shown only as a team average.
- Edit until the summary time, then the answer locks (later edits are marked "edited").
- **Markdown-lite**: bullets, links and `code`.

### 3.3 The summary
- At summary time, the lead (and optionally the whole team) gets **one digest** by email and in-app:
  - **Blockers first**: who, what and since when, with the "unblocker" named.
  - **Today's plan** per person (collapsible).
  - **Done yesterday** highlights.
  - Participation: "7 of 8 checked in · Rohan on leave".
- **Optional AI summary** (when an AI key is set): a 3-line overview of the team's day, e.g. "Payroll v3 is on track; two people are blocked on the bank file format."

### 3.4 Blockers
- Every blocker becomes a **blocker item** with status `open → acknowledged → resolved`, an owner (the unblocker) and age.
- The unblocker gets notified, and can reply or resolve it from the email or app.
- An open blocker carries over to the next day's standup automatically ("Still blocked?").
- **Blocker board** per team: everything open, oldest first.

### 3.5 History and search
- A **timeline per person and per team**, by day.
- **Search** across all standups ("bank file", "invoice bug").
- **Weekly digest** on Friday: each person's week in bullet points, useful for 1:1s and self-reviews.
- **Export** as Markdown/CSV for a date range (performance review prep).

### 3.6 Team insights (team-level only)
- Participation rate over time.
- Blockers opened vs. resolved per week, and average time to resolve.
- Mood trend (team average, shown only with ≥ 3 answers).
- No individual activity scores or ranking.

### 3.7 Roles
| Role | Can do |
|---|---|
| Owner / Admin | Teams, schedules, settings, billing |
| Lead | Their team's summary, blocker board, history and questions |
| Member | Answer, see their team's standups (per team setting) and their own history |
| Viewer | Read-only (e.g. a founder following several teams) |

---

## 4. Screens
1. Answer page (email link): the questions, yesterday prefilled, task picker, blocker box, mood, then "done, see you tomorrow".
2. Today: the team's standups as cards, blockers on top.
3. Blocker board.
4. History: person and team timelines, search.
5. Summary email + in-app digest.
6. Admin: teams, members, schedule, questions, holidays (state calendars), integrations (Atlas, Slack later), API keys and webhooks.

---

## 5. Tech stack
Same as Duedate: Next.js + TypeScript, Supabase, Vercel, and a cron **every 15 minutes** (send prompts and summaries at each person's local time).
- Email: any SMTP or a provider's free tier.
- **Reply by email** (optional, phase 3): Cloudflare Email Routing → a Cloudflare Worker (both free) that parses the reply and posts it to the API.
- **Slack app** (phase 3): Slack's API is free. Send the prompt as a DM and post the summary to a channel.

---

## 6. Data model
```text
organisations, memberships          -- roles: owner|admin|lead|member|viewer
people          id, org_id, external_ref (Atlas profile id), email, name, timezone (default Asia/Kolkata), state_code, active
teams           id, org_id, name, lead_id, visibility (team|org), summary_recipients (lead|team)
team_members    team_id, person_id
schedules       team_id, weekdays[], prompt_time (time), summary_time (time), questions JSONB, mood_enabled
holidays        id, org_id (null = national/state library), state_code, day (DATE), name
absences        id, person_id, day (DATE), source (atlas_leave|manual), note    -- days to skip

checkins        id, team_id, person_id, day (DATE), answers JSONB { yesterday, today, extra[] },
                mood (1-5, nullable), submitted_at, edited_after_lock (bool), status (pending|submitted|skipped)
                UNIQUE (team_id, person_id, day)
checkin_tasks   checkin_id, task_ref (Atlas task id), title_snapshot, kind (yesterday|today)
blockers        id, team_id, checkin_id, raised_by, text, unblocker_id, severity (slow|blocked),
                status (open|acknowledged|resolved), resolved_at, project_ref (Atlas project id), carried_days
prompt_tokens   id, person_id, team_id, day, token_hash, used_at
summaries       id, team_id, day, body_md, ai_body, sent_at
api_keys / webhook_endpoints / webhook_deliveries / audit_log   -- prefix 'su_live_'
```

---

## 7. API + webhooks
Auth: `Authorization: Bearer su_live_…`.
```
GET  /api/v1/me
PUT  /api/v1/people/:external_ref        ← roster sync { email, name, state_code, active }
PUT  /api/v1/teams/:external_ref         ← Atlas team or project → Standup team { name, lead_ref, member_refs[] }
PUT  /api/v1/absences                    ← { person_ref, days: ['2026-12-24','2026-12-25'], source: 'atlas_leave' }
GET  /api/v1/today?person=:ref           → { pending: [{ team, answer_url }], submitted: [...] }
GET  /api/v1/summary?team=:ref&day=      → { participation, blockers[], people: [{ name, today, yesterday }] }
GET  /api/v1/blockers?status=open&project_ref=…
GET  /api/v1/tasks-hook?person=:ref      ← Standup calls Atlas (through the connected key) for the task picker
```
| Webhook | When |
|---|---|
| `checkin.submitted` | Someone posted (team, person ref, day, task refs) |
| `blocker.opened` / `blocker.resolved` | A blocker changed (text, unblocker, project ref) |
| `summary.ready` | The team digest is ready |

For the task picker, Standup needs to read the person's open Atlas tasks. Either Atlas pushes them nightly and on change (`PUT /api/v1/people/:ref/tasks`), or Standup calls an Atlas endpoint with a key Atlas issues. **Pushing is simpler and keeps Atlas closed**; prefer it.

---

## 8. How it plugs into Atlas
Atlas has `projects`, `tasks` (with project_id), `teams`, `departments`, leave with approvals, and holidays. Project health already counts **blockers** (`blockersCount` in `calculateProjectHealth` / `healthForProjectTasks` in `src/lib/projectHealth.ts`).

1. **Registry**: `'standup'` in the `org_extensions` check and in `EXTENSIONS` (surface: My Work). Connect with a `su_live_` key.
2. **Roster + teams**: push profiles, and either Atlas `teams` or project members as Standup teams.
3. **Leave and holidays**: when leave is **approved**, push those days with `PUT /absences`. Push the person's state too, so state holidays are skipped.
4. **Tasks**: push each person's open tasks (id, title, project) nightly and when tasks change, for the "today" picker.
5. **Blockers → project health**: `blocker.opened` with a `project_ref` → store it in a new Atlas table `project_blockers` (project_id, text, raised_by, opened_at, resolved_at, source 'standup'). `blockersCount` for health = open rows. `blocker.resolved` closes the row.
6. **Where it shows in Atlas**:
   - **My Work**: "Today's standup · 60 sec" card for members, and a team summary card for leads (blockers first).
   - **Project detail**: a "Blockers" list with the source, and the health pill reflecting them.
   - **Task detail**: "Mentioned in Ananya's standup on 16 Dec" (from `checkin.submitted` task refs).
   - **Performance**: a "Week by week" export for self-reviews (links to Standup).
7. **Mock mode**: a demo Payroll team with 5 check-ins today, 1 blocker on the DPDP project, in `mockExtensions.ts`.

---

## 9. Build plan
### Phase 1: core (2 weeks)
- Teams, schedules, email prompts (local time, 15-minute cron), the answer page with prefill, the summary email, the today view, history, and holiday/absence skipping (manual + state library).

**Done when:** a 6-person team gets prompts at 09:30 IST, nobody is prompted on a holiday or their leave day, and the lead gets one digest at 11:00 with blockers on top.

### Phase 2: blockers + Atlas (1–2 weeks)
- Blocker items and the board, carry-over, the API, webhooks, and everything in §8.

### Phase 3: reach (1–2 weeks)
- Reply by email (Cloudflare), the Slack app, the AI summary, the weekly digest, insights and export.

## 10. Rules for building it
- Prompts and summaries go out at each person's **local time**; store times as `time` + timezone and compute in that zone.
- The 15-minute cron must be **idempotent**: never send a prompt twice for the same person, team and day.
- Prompt links are single-person, single-day tokens, stored hashed.
- Insights are team-level only; no individual "activity score".
- Match the Atlas design language, with "by HVT" in the footer.

## 11. Open questions
1. Name and domain ("Standup" is generic). 2. Default question set, and is mood on by default? 3. Do members see each other's standups by default (visibility: team) or only the lead? 4. Slack in v1 or phase 3?
