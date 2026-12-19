# Atlas Add-on Architecture

**Status:** IMPLEMENTED & VERIFIED  
**Migrations:** [039_addon_registry_and_atlas_flow.sql](supabase/migrations/039_addon_registry_and_atlas_flow.sql), [041_remove_atlas_flow.sql](supabase/migrations/041_remove_atlas_flow.sql)

## Core Principle
Extend Atlas Core's existing `public.plugin_registry` and `public.org_plugins` tables rather than creating parallel registry or subscription tables.

## Four Separated Concerns
| Layer | Column / Mechanism | Purpose |
|---|---|---|
| Add-on availability | `plugin_registry.active`, `plugin_registry.availability_status` (`available` \| `beta` \| `coming_soon` \| `deprecated`) | Global catalogue visibility and lifecycle |
| Organisation activation | `org_plugins.enabled`, `connected_at`, `disabled_at` | Independent admin toggle per organisation |
| Subscription entitlement | `org_plugins.entitlement_source` (`dev_manual` \| `subscription` \| `trial`), `org_plugins.subscription_status` (`manual_dev` \| `active` \| `trialing` \| `past_due` \| `cancelled` \| `expired`), `org_plugins.expires_at` | Future commercial billing hook (no payment gateway required now) |
| Runtime access | `public.is_addon_enabled(p_plugin_id, p_org_id)` | Single server-side source of truth used in RLS, RPCs, Edge Functions, and UI route guards |

## Initially Registered Add-ons (8 Products + 2 External Integrations)
1. `atlas_echo` — Atlas Echo (AI assistant)
2. `duedate` — Duedate (India statutory compliance calendar)
3. `hirewise` — Hirewise (Careers portal & referrals)
4. `pulse` — Pulse (Anonymous surveys & eNPS)
5. `deskly` — Deskly (Desk, room & visitor management)
6. `standup` — Standup (Async daily check-ins)
7. `atlas_learn` — LMS (Courses & certifications)
8. `atlas_insights` — Workforce Analytics (Executive workforce intelligence)
- Preserved integrations: `leadwise`, `recap`.
- `atlas_flow` was removed via migration `041_remove_atlas_flow.sql`.

Adding future add-ons only requires inserting a row into `public.plugin_registry`.
