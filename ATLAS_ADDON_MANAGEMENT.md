# Atlas Add-on Management Guide

**Status:** IMPLEMENTED & VERIFIED  
**Screen:** `/add-ons` ([ExtensionsScreen.tsx](src/screens/ExtensionsScreen.tsx))  
**Service:** [addonsService.ts](src/services/addonsService.ts)

## Controls & Lifecycle
- Filters: **All add-ons**, **Active**, **Inactive**, **Available**.
- Each card shows icon, name, version, availability badge, entitlement status, description, feature list, dependencies, and Enable/Disable + Manage/Configure controls.
- Enabling/disabling calls `public.set_addon_enabled(p_plugin_id, p_enabled)`:
  - Restricted strictly to `admin` / `super_admin`.
  - Validates required `dependencies` without auto-enabling unrelated add-ons.
  - Writes immutable `ADDON_ENABLED` / `ADDON_DISABLED` records to `public.audit_logs` capturing `organisation_id`, `plugin_id`, `changed_by`, `previous_status`, `new_status`, and timestamp.
  - Never deletes customer records or configurations on disable. Re-enabling restores prior data.

## Dynamic UI & Server-Side Access Enforcement
- Navigation entries in `Sidebar.tsx` update automatically via `atlas:addons-changed`.
- Bookmarked routes (`/flow`, `/assistant`, `/add-ons/<slug>`) render `AddonUnavailableScreen` when disabled.
- Server APIs return HTTP `403` when disabled:
  - `/functions/v1/atlas-echo`
  - `/functions/v1/atlas-flow`
  - `/functions/v1/addons/<plugin_id>`
- PostgreSQL RLS policies and `SECURITY DEFINER` RPCs reject queries/writes whenever `is_addon_enabled(id)` returns `FALSE`.
