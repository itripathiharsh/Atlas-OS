# Pulse: anonymous pulse surveys, eNPS and exit interviews

**Status:** spec, not built · **Owner:** By HVT · **Plugs into:** Atlas Insights, CEO Command Centre, HR Operations (premium add-on)
**Working name:** "Pulse". Check that the name and domain are free before launch.

---

## 1. What it is

Pulse lets a company ask its people short, regular, **truly anonymous** questions and see the trend over time: how people feel about workload, their manager, growth and pay. It includes the standard **eNPS** question ("How likely are you to recommend working here?"), plus onboarding and **exit surveys**.

Plugged into Atlas, the CEO screen and Insights get a "team mood" trend by department. New joiners get a 30-day check-in automatically, and people leaving get an exit survey when their offboarding starts.

**Who it's for:** founders and HR at 20–1,000-person companies who find out about problems only when someone resigns.

**What it is not:** not a performance review tool (Atlas has that), not a full 360° tool, and not a way to identify who said what.

---

## 2. Core ideas (anonymity is the whole product)

1. **Minimum group size.** No result is shown for any group with fewer than **5 responses** (configurable, never below 3). This applies to every filter, so you can't narrow down to one person by combining "Engineering + Pune + joined this year".
2. **Answers aren't stored next to who answered.** The database keeps *that* someone responded (for the response rate and reminders) in one table, and *what* they answered in another, with no user id on the answers. Only coarse attributes are kept with an answer: department, location, tenure band.
3. **Comments are shown as written, but never with names**, and admins can't see them until the group reaches the threshold.
4. **Tell people the rules.** Every survey shows "Anonymous: answers are shown only in groups of 5 or more. Nobody, including admins, can see your individual answers."
5. **Short and frequent beats long and yearly.** The default is 3–5 questions every 2 weeks, about 60 seconds to answer.

---

## 3. Features

### 3.1 Survey types
- **Pulse**: a rotating set of 3–5 questions every 1, 2 or 4 weeks.
- **eNPS**: "On a scale of 0–10, how likely are you to recommend [Company] as a place to work?", plus "Why?" eNPS = % promoters (9–10) − % detractors (0–6). Quarterly by default.
- **Onboarding check-ins**: day 7, 30 and 90 after joining ("Do you have what you need?").
- **Exit survey**: sent when someone is offboarding. The reason for leaving, what would have kept them, and would they come back. *Exit surveys can be named or anonymous, chosen by the company and told to the employee.*
- **Custom survey**: one-off (e.g. "Return to office plan", "Diwali party feedback").

### 3.2 Question library
- About 60 ready-made questions in **themes**: workload, manager, growth, recognition, pay & benefits, belonging, tools, wellbeing, leadership, hybrid work.
- Types: 1–5 scale (strongly disagree → strongly agree), 0–10 (eNPS), single choice, multi choice, and free text.
- **Indian context**: questions about commute, festival leave, family needs, salary credited on time.
- **Languages**: English and Hindi in v1; question text stored per language.

### 3.3 Sending and answering
- An **answer link by email**: one click, no login, with a signed token per person per survey that works once.
- An **in-app card** in Atlas, when connected.
- **Reminders** after 2 days and 4 days to people who haven't answered. Reminders are driven by the *participation* table, not the answers.
- Mobile-first answer page: one question per screen, big tap targets, done in under a minute.
- "Skip" is allowed on every question.

### 3.4 Results
- **Overall score per theme** (0–100, from the 1–5 answers) and the **eNPS**, each with the trend over the last 6 periods.
- **By group**: department, location, tenure band, manager (manager results show only when the team has ≥ threshold responses).
- **Heatmap**: themes × departments, coloured by score; cells under the threshold are greyed out with "Not enough responses".
- **Comments**: grouped by theme, newest first, with a simple keyword filter. Optional AI summary ("Top 3 things people said this month"), when an AI key is set.
- **Response rate**: overall and by group.
- **What changed**: biggest rises and drops since the last period.

### 3.5 Acting on it
- **Action items**: from a result, HR creates an action ("Fix the Pune office Wi-Fi", owner, due date) and can publish it back to everyone as "You said, we did". That closes the loop and is why people keep answering.
- **Manager view**: managers see their own team's results (threshold applies) and the actions for their team.

### 3.6 Roles
| Role | Sees |
|---|---|
| Owner / Admin (HR) | All results (threshold applies), all comments, builds surveys |
| Leadership | Company-wide and department results, no survey editing |
| Manager | Their team's results only, when the team meets the threshold |
| Employee | Answers surveys and sees published "You said, we did" updates |

Nobody, not even the owner, can see individual answers. Make this impossible in the data model, not just hidden in the UI.

---

## 4. Screens
1. Answer page (public link, no login): intro with the anonymity promise, then the questions, then "thanks".
2. Admin: dashboard (eNPS ring, theme scores, response rate, trend), survey builder (library + custom), schedule, results (by group, heatmap, comments), actions, people & groups (synced or CSV), settings (threshold, languages, reminders), API keys and webhooks.
3. Manager: my team's results and actions.
4. Employee: "You said, we did" feed.

---

## 5. Tech stack
Same as Duedate: Next.js + TypeScript, Supabase, Vercel, and daily cron (send surveys, send reminders, close surveys, compute rollups).
Charts: a small chart library (Recharts) or hand-drawn SVG, matching the Atlas style.

---

## 6. Data model
```text
organisations, memberships                -- as Duedate (roles: owner|admin|leadership|manager|employee)
people          id, org_id, external_ref (Atlas profile id), email, name, department, location,
                manager_person_id, joined_on, active        -- roster only; never joined to answers
groups_cache    person_id, department, location, tenure_band ('<6m'|'6-12m'|'1-3y'|'3y+'), manager_person_id

surveys         id, org_id, kind (pulse|enps|onboarding|exit|custom), title, anonymous (bool),
                schedule JSONB, opens_at, closes_at, status (draft|scheduled|open|closed), created_by
survey_questions id, survey_id, question_id, position
questions       id, org_id (null = library), theme, kind (scale5|nps|single|multi|text), text JSONB {en, hi},
                options JSONB, is_library

participation   id, survey_id, person_id, token_hash, sent_at, reminded_at[], responded (bool), responded_at
                -- knows WHO responded, never WHAT

responses       id, survey_id, submitted_at (rounded to the day), department, location, tenure_band,
                manager_key (hashed manager id, used only for ≥ threshold rollups)
                -- NO person_id, NO token, NO email
answers         id, response_id, question_id, value_num, value_choice, value_text

rollups         survey_id, period, group_type, group_value, theme, score, enps, n   -- precomputed; only rows with n ≥ threshold are readable
actions         id, org_id, title, theme, group_type, group_value, owner_id, due_on, status, published (bool), body
api_keys / webhook_endpoints / webhook_deliveries / audit_log   -- prefix 'pu_live_'
```
**Anonymity checklist:** responses carry no user id. `submitted_at` is rounded to the day so timing can't identify anyone. Result queries go through a server function that applies the threshold; the browser never reads `responses` directly (RLS denies it). Named exit surveys (`anonymous = false`) are the only exception and are clearly labelled.

---

## 7. API + webhooks
Auth: `Authorization: Bearer pu_live_…`.
```
GET  /api/v1/me
PUT  /api/v1/people/:external_ref            ← Atlas syncs the roster { email, name, department, location, manager_ref, joined_on, active }
POST /api/v1/triggers/onboarding             ← { external_ref, joined_on }  → schedules day 7/30/90 check-ins
POST /api/v1/triggers/exit                   ← { external_ref, last_working_date } → sends the exit survey
GET  /api/v1/summary?period=2026-12          → { enps, enps_trend[], response_rate, themes: [{ theme, score, delta }],
                                                 departments: [{ name, score, n }] }   // threshold applied
GET  /api/v1/open-surveys?person=:external_ref → [{ survey_id, title, answer_url }]   // for the in-app card
```
| Webhook | When |
|---|---|
| `survey.opened` | A survey goes out |
| `survey.closed` | Results are ready (includes the summary, threshold applied) |
| `score.dropped` | A theme or eNPS fell by ≥ 10 points for a group that meets the threshold |

---

## 8. How it plugs into Atlas
Atlas has `profiles` (with department, location, lifecycle_status: joined → onboarding → active → on_leave → offboarding → exited), `departments`, `teams` and `hr_offboarding` (user_id, last_working_date, status).

1. **Registry**: `'pulse'` in the `org_extensions` check and in `EXTENSIONS` (surface: Insights). Connect with a `pu_live_` key.
2. **Roster sync**: nightly and on change, push active profiles (email, name, department, location, manager, join date) with `PUT /people`.
3. **Triggers**:
   - A profile's `lifecycle_status` becoming `onboarding` (or a new joiner) → `POST /triggers/onboarding`.
   - A new `hr_offboarding` row → `POST /triggers/exit`.
4. **Where it shows in Atlas**:
   - **CEO Command Centre**: a "Team mood" tile (eNPS + trend sparkline + the biggest mover). `score.dropped` adds a risk to the existing risk list ("Engineering wellbeing down 12 points").
   - **Insights**: a "People sentiment" section: theme scores by department (threshold applied, greyed cells under it).
   - **My Work**: "1 quick survey · 60 seconds" card from `/open-surveys`, opening the answer link.
   - **HR Operations → Offboarding**: shows "Exit survey sent / answered" (not the answers, unless the survey is named).
5. **Atlas must never store individual answers.** It only shows the rolled-up summaries Pulse returns.
6. **Mock mode**: demo eNPS (+24, trending up), theme scores and one department under the threshold, in `mockExtensions.ts`.

---

## 9. Build plan
### Phase 1: pulse + eNPS (2–3 weeks)
- Roster (CSV), question library (English), survey builder, scheduling, email links, the answer page, reminders, results with the threshold, the heatmap and comments.

**Done when:** a 30-person company runs a 2-week pulse, results appear only for groups ≥ 5, and a test shows no query can return one person's answers.

### Phase 2: Atlas + lifecycle (1–2 weeks)
- API, webhooks, onboarding and exit triggers, everything in §8.

### Phase 3: closing the loop (1–2 weeks)
- Actions and "You said, we did", the manager view, Hindi, and the AI comment summary.

## 10. Rules for building it
- Write automated tests for anonymity: the threshold across combined filters, no user id on responses, and timestamps rounded.
- The browser never queries raw responses; only the server applies thresholds.
- Show the anonymity promise on every survey and keep it true.
- Delete answers older than the retention period (default 3 years) automatically.
- Match the Atlas design language, with "by HVT" in the footer.

## 11. Open questions
1. Name and domain. 2. Default threshold of 5. Allow 3 for very small companies? 3. Exit surveys named or anonymous by default? 4. Include an AI summary in v1?
