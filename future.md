# Future work

## Recap → Atlas (two-way)

Today the Recap add-on is link-out only: `src/components/extensions/RecapPanel.tsx` shows on meetings with a Google Meet link and opens the Recap workspace. Atlas can't read anything from Recap because Recap has no API yet.

### Step 1: add an API to Recap (in the Recap repo)
- API keys for workspaces, the same pattern as Leadwise (`sm_live_…` keys, checked server-side).
- `GET /api/v1/meetings?meet_url=…` returns a meeting's summary, transcript (including Hinglish), decisions and action items.
- A webhook (`recap.meeting.processed`) fired when a recording finishes processing, signed with a shared secret.

### Step 2: pull it into Atlas
- Add a `recap_meeting` action to `supabase/functions/extensions/index.ts`; the key stays server-side, as with Leadwise.
- Match the Recap meeting to the Atlas meeting by Google Meet link.
- Save the summary into `meetings.summary` and decisions into `decisions`.
- In `RecapPanel`, show the summary and a short transcript preview instead of only a link.
- A one-click "Create task" on each action item, assigned to the person named, linked to the meeting.
- Optional: post the recap to a discussion channel (`#general` / `#engineering`).

### Step 3: link Recap calls to Leadwise
- When a Recap meeting includes a Leadwise organisation's contact, show the call on that organisation in the Leadwise panel.

## New add-on: Duedate (statutory compliance calendar)

A new By HVT product that plugs into Atlas like Leadwise. Full spec: [specs/duedate-compliance-calendar.md](specs/duedate-compliance-calendar.md).

Atlas-side work when it's ready: section 9 of the spec (registry, connect, server actions, HR Ops / CEO / Payroll / Calendar panels, mock data).

## More new add-ons (specs written)

Each is a separate By HVT product that plugs into Atlas the same way as Leadwise: an API key stored encrypted on the server, plus webhooks. Section 8 of each spec lists the Atlas-side work.

- **Hirewise**: careers site + employee referrals → [specs/hirewise-careers-referrals.md](specs/hirewise-careers-referrals.md)
- **Pulse**: anonymous pulse surveys, eNPS, exit interviews → [specs/pulse-surveys-enps.md](specs/pulse-surveys-enps.md)
- **Deskly**: hybrid desk booking, meeting rooms, visitor passes → [specs/deskly-desks-rooms-visitors.md](specs/deskly-desks-rooms-visitors.md)
- **Standup**: async daily check-ins, blockers into project health → [specs/standup-async-checkins.md](specs/standup-async-checkins.md)

Shared Atlas work for all of them: turn the hard-coded add-on list (`ExtensionId` in `src/services/extensionsService.ts` and the check in `031_extensions.sql`) into a data-driven registry, so each new add-on is a new row, not a code change.
