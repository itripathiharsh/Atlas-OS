# Deskly: hybrid desk booking, meeting rooms and visitor passes

**Status:** spec, not built · **Owner:** By HVT · **Plugs into:** Atlas Attendance, Meetings, Calendar (premium add-on)
**Working name:** "Deskly". Check that the name and domain are free before launch.

---

## 1. What it is

Deskly runs the physical office for hybrid teams:
- **Book a desk** for the days you come in, and see who else is in.
- **Book meeting rooms**.
- **Visitor passes**: the host pre-registers a guest, the guest gets a QR pass, the front desk scans it, and the host is told "your guest has arrived". It replaces the paper visitor register most Indian offices still use.

Plugged into Atlas:
- A desk booking pre-fills "Office" attendance for that day.
- Atlas meetings can book a room.
- The calendar shows office days.
- The CEO and HR see how full the office is.

**Who it's for:** hybrid companies with 1–20 offices and 20–2,000 people, plus co-working operators later.

**What it is not:** not access control or door hardware, not a parking or cafeteria system (maybe later), and no SMS or WhatsApp (those are paid; email + QR are free).

---

## 2. Core ideas
1. **The floor plan is the interface.** People pick a desk on a simple map, not from a list.
2. **Bookings are by day.** Most Indian hybrid policies are "come in 3 days a week", so desks are booked by the whole day (AM/PM halves are optional). Rooms are booked by time slot.
3. **No-shows free the desk.** If nobody checks in by 11:00 IST (configurable), the desk is released and the no-show is counted.
4. **The visitor flow must work on a cheap Android phone at the gate.** The front desk scans the QR with the phone camera in the browser; no app to install.
5. **Visitor data is personal data (DPDP Act).** Collect the minimum, show the purpose and delete it after the retention period (default 90 days).

---

## 3. Features

### 3.1 Offices and floor plans
- Offices (city, address, timezone = IST), floors and **zones** (e.g. "Engineering pod", "Quiet zone").
- **Floor plan editor**: upload a floor image, then place desks and rooms as pins or shapes on it. Alternatively, a simple grid layout for offices with no image.
- Desk attributes: name/number, zone, amenities (monitor, standing desk, near window), **assigned/permanent** or **hot desk**, active.
- Room attributes: name, capacity, amenities (TV, VC kit, whiteboard), bookable by (everyone / certain teams).

### 3.2 Desk booking
- **Week view**: "Mon ✓ Tue · Wed ✓": book your office days for the next 2 weeks in a few taps.
- Map view for a day: free, booked and yours, with **who sits where** (name + photo) so people can sit near their team.
- **"Sit with my team"**: suggests free desks next to teammates who are in that day.
- **Recurring bookings** (every Tue/Thu), and **neighbourhoods**: zones reserved for a team on certain days.
- **Check-in**: a QR sticker on each desk (scan to check in) or a "Check in" button during the check-in window (e.g. 08:00–11:00). Unchecked desks release automatically.
- **Policies**: max days ahead, max bookings per week, office capacity cap (e.g. 70% for a floor).

### 3.3 Room booking
- Timeline view per office: rooms × hours, drag to book.
- "Find a room now" (free rooms for the next 30/60 minutes with enough seats).
- **Room display page**: a tablet or old phone outside the room shows "Free until 3:00 / Busy: Design review" and a "Book 30 min" button. It's just a web page in kiosk mode.
- **Auto-release**: if nobody checks in within 10 minutes of the start, the room frees up.

### 3.4 Visitor management
- **Pre-register** a guest: name, email, phone (optional), company, purpose, date/time and host. The guest gets an email with a **QR pass** and the office address and map link.
- **Walk-in flow** on the front-desk device: the guest fills a short form, the host is emailed for approval, and a pass is shown.
- **Front desk mode** (any phone or tablet): scan the QR → check in → the host gets an email (and an Atlas notification when connected) saying "Rahul from Kaveri AgroTech is at reception." Then check out on exit.
- **Visitor log**: today's visitors, who's still inside (for fire safety), and a search by date or host.
- **Optional extras**: an NDA or office rules to accept on check-in (a checkbox plus a signed timestamp), a photo taken at the desk (off by default), and printable badge page (browser print).
- **Retention**: visitor personal data is auto-deleted after N days (default 90); only counts are kept.

### 3.5 Office analytics
- Occupancy by day of the week and by office/floor; peak days.
- Desk utilisation and no-show rate.
- Room utilisation (booked vs. actually used).
- Visitors per day and the most-visited hosts.
- **Hybrid policy view**: per team, average office days per week vs. the policy (e.g. 3). Shown only at the team level, not used to police individuals.

### 3.6 Roles
| Role | Can do |
|---|---|
| Owner / Admin | Offices, floor plans, policies, analytics, team |
| Office manager | One office's desks, rooms, visitors, front desk |
| Front desk | Front desk mode only (scan, check in/out, walk-ins) |
| Employee | Book desks and rooms, invite visitors, see who's in |

---

## 4. Screens
1. Employee: home ("Your office days this week"), book desks (week + map), my bookings, rooms (timeline + "find now"), invite a visitor.
2. Front desk: a scanner, today's expected visitors, walk-in form, inside-now list.
3. Room display: a kiosk page per room.
4. Admin: offices & floors, floor plan editor, desks & rooms, policies, analytics, visitor settings (retention, NDA text), team, API keys and webhooks.
5. Public: the guest's pass page (QR + details + map link).

---

## 5. Tech stack
Same as Duedate: Next.js + TypeScript, Supabase (with **Realtime**, so the map updates live), Vercel, and cron (release no-shows, send reminders, delete old visitor data).
- QR generation: `qrcode` (free). QR scanning in the browser: `@zxing/browser` or the `BarcodeDetector` API.
- Floor plan editor: an SVG canvas with draggable pins (no paid library).
- Calendar invites for room bookings: a generated `.ics` attachment (free).

---

## 6. Data model
```text
organisations, memberships           -- roles: owner|admin|office_manager|front_desk|employee
people           id, org_id, external_ref (Atlas profile id), email, name, team, photo_url, active
offices          id, org_id, name, city, address, map_url, checkin_cutoff (time, default 11:00), capacity_pct
floors           id, office_id, name, plan_image_path, width, height
zones            id, floor_id, name, color, reserved_team, reserved_days[]
desks            id, floor_id, zone_id, code, x, y, amenities[], kind (hot|assigned), assigned_person_id, active
rooms            id, floor_id, name, x, y, w, h, capacity, amenities[], bookable_by JSONB, display_token, active

desk_bookings    id, desk_id, person_id, day (DATE), half (full|am|pm), status (booked|checked_in|released|cancelled|no_show),
                 checked_in_at, source (web|atlas|recurring), recurring_id, created_at
                 UNIQUE (desk_id, day, half) WHERE status IN ('booked','checked_in')
recurring_bookings id, person_id, desk_id (nullable = any in zone), zone_id, weekdays[], from_day, until_day
room_bookings    id, room_id, person_id, title, starts_at, ends_at, attendees[], status (booked|checked_in|released|cancelled),
                 external_ref (Atlas meeting id), created_at
                 -- exclusion constraint: no overlapping active bookings per room (Postgres tstzrange + EXCLUDE)

visitors         id, org_id, office_id, host_person_id, name, email, phone, company, purpose,
                 expected_at, pass_token_hash, status (expected|checked_in|checked_out|cancelled|denied),
                 checked_in_at, checked_out_at, nda_accepted_at, delete_after (date), created_at
policies         org_id, office_id, max_days_ahead, max_bookings_per_week, office_days_target
daily_stats      office_id, day, desks_booked, desks_used, no_shows, rooms_booked_hours, rooms_used_hours, visitors
api_keys / webhook_endpoints / webhook_deliveries / audit_log   -- prefix 'dk_live_'
```

---

## 7. API + webhooks
Auth: `Authorization: Bearer dk_live_…`.
```
GET  /api/v1/me
PUT  /api/v1/people/:external_ref             ← Atlas syncs the roster
GET  /api/v1/bookings?person=:ref&from&to     → desk days for a person (for Atlas calendar / attendance)
GET  /api/v1/office-today?office_id=…         → { booked, checked_in, capacity, visitors_expected, visitors_inside }
GET  /api/v1/rooms/available?office_id&starts_at&ends_at&min_capacity
POST /api/v1/rooms/:id/book                   ← { title, starts_at, ends_at, organiser_ref, attendees_refs[], external_ref }
DELETE /api/v1/room-bookings/:external_ref    ← Atlas cancels the room when a meeting is cancelled
```
| Webhook | When |
|---|---|
| `desk.checked_in` | Someone checked in at a desk (person ref, office, time) |
| `desk.no_show` | A desk was released for a no-show |
| `visitor.arrived` | A visitor checked in (host ref, visitor name and company only) |
| `room.booked` / `room.released` | A room booking was made or freed |

---

## 8. How it plugs into Atlas
Atlas has `attendance_logs` (user_id, work_date, clock_in, clock_out, work_mode: remote / office / focus, status, location) and `meetings` (title, date, time, duration, status). It has no room or location field on meetings yet.

1. **Registry**: `'deskly'` in the `org_extensions` check and in `EXTENSIONS` (surface: Attendance). Connect with a `dk_live_` key.
2. **Roster sync**: push active profiles nightly and on change.
3. **Attendance**: `desk.checked_in` → an edge function `deskly-webhook` upserts today's `attendance_logs` row with `work_mode = 'office'`, `clock_in` = check-in time in IST, and `location` = office name. If the person already clocked in, it only sets the location. Booked-but-not-checked-in days show as "Planned: office" on Attendance (from `GET /bookings`).
4. **Meetings**: add `room_name TEXT`, `room_ref TEXT` to `meetings` (new migration). On the meeting create/edit form, a "Book a room" picker (from `/rooms/available`) books through `POST /rooms/:id/book`. Cancelling the meeting releases the room.
5. **Calendar**: the user's desk days show as "Office · Bengaluru" all-day items.
6. **Notifications**: `visitor.arrived` → an Atlas notification for the host ("Rahul from Kaveri AgroTech is at reception").
7. **CEO / HR**: an "Office today" tile (booked / in now / capacity, and visitors) on the CEO Command Centre and HR Operations.
8. **Mock mode**: a demo Bengaluru office with 40 desks, 18 booked today, 2 visitors expected, in `mockExtensions.ts`.

---

## 9. Build plan
### Phase 1: desks (2–3 weeks)
- Offices, floors, the grid + image floor plans, desks, the week booking view, the live map, check-in by QR/button, auto-release, and policies.

**Done when:** 30 people can book their office days for 2 weeks, the map updates live when someone books, and an unchecked desk is released at 11:00 IST.

### Phase 2: rooms + visitors (2 weeks)
- Rooms with no-overlap enforcement, the timeline, room display kiosk, auto-release, and the full visitor flow with QR, front desk mode, emails and retention deletion.

### Phase 3: Atlas + analytics (1–2 weeks)
- API, webhooks, everything in §8, and the analytics.

## 10. Rules for building it
- Enforce no double-booking **in the database** (unique index / exclusion constraint), not only in the UI.
- All times in **Asia/Kolkata**. Desk days are `DATE`, room slots are `timestamptz`.
- QR tokens are random, single-purpose and stored hashed; a visitor pass expires at the end of the visit day.
- Delete visitor personal data after `delete_after` and log the deletion.
- The front desk and room display pages must work on a low-end Android browser.
- Analytics on attendance patterns are team-level only.
- Match the Atlas design language, with "by HVT" in the footer.

## 11. Open questions
1. Name and domain. 2. Desk check-in by QR sticker, button, or both? 3. Collect visitor phone numbers at all (with no SMS)? 4. Priced per desk, per office, or per employee?
