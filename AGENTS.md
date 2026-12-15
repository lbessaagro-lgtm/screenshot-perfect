<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.

<!-- LOVABLE:END -->

## Project rules

- Signed-in pages live under `src/routes/_authenticated/` (client-only gate) and read data with the browser Supabase client through `queryOptions` in `src/lib/queries.ts`; RLS is the access boundary. Why: session lives in the browser, so no server functions are needed for ordinary reads.
- Quote requests, proposals and orders are written only through the SQL functions `create_quote_request`, `submit_proposal`, `accept_proposal`, `update_order_status` and `register_order_receipt`; those tables have no insert/update policies. Why: each write spans several tables and must check who is acting.
- RLS policies that cross quote tables use the SECURITY DEFINER helpers (`owned_request_ids`, `company_request_ids`, `user_company_ids`). Why: direct sub-selects between those tables recurse.
- Comparison maths lives in `src/lib/proposals.ts`; order balances and received-stock maths live in `src/lib/orders.ts`, each with adjacent tests under `src/test/`. Why: one tested source for what the producer sees.
- Requests and orders snapshot names and destination text instead of joining live profile/property rows. Why: history must not change when records are edited later.
- UI copy is Brazilian Portuguese; colors come from tokens in `src/styles.css`.
- Property import uses toGeoJSON and fflate in browser-only actions, accepts property points/boundaries (not routes), and persists geometry only after owner review; validation and parsing live in `src/lib/properties.ts`. Why: reuse proven file parsers and keep location data private without GPS navigation.
- Commercial catalog rows are company-private and managed by administrators or managers through browser CRUD with RLS; validation lives in `src/lib/company-catalog.ts`. Why: keep each reseller's prices isolated without changing accepted proposal snapshots.
- Supplier distance is calculated in `src/lib/suppliers.ts` from a producer-owned property and an optional commercial company location, without expanding service coverage; unknown locations are excluded only when a radius is active. Why: avoid fabricated distances and preserve municipality-only purchases without navigation.
- Company invitations and membership changes use authenticated SQL functions, verify the confirmed account email on acceptance, and preserve at least one administrator; `src/lib/team.ts` mirrors form validation. Why: prevent self-assigned roles and cross-company privilege escalation; invitation links do not grant access by themselves.
- New quote assignments prioritize municipal service areas over state areas; SQL helpers restrict open-quote reads and proposal writes to the assigned representative or company management, while an RTV reads only quotes assigned to them, and orders are readable on the selling side only by administrators, managers and logistics (`user_order_company_ids`). Management reassigns only open quotes through `assign_quote_representative`; territory edits affect new quotes only. Why: keep commercial ownership private without changing accepted order snapshots.
- Per-company profile permissions are decided by the SQL helper `company_role_allows` (administrators always allowed, clients never) and mirrored for the UI in `src/lib/hierarchy.ts`; new configurable capabilities are added to both and enforced in SQL, never only in the UI. Levels and reporting lines are organisational only and changed through `set_member_hierarchy`, which rejects cycles. Why: one source of truth for what each profile may do, without tying access to free-form levels.
- Company portfolios include only producers who already quoted that company and are read through authenticated SQL functions; managers assign active commercial members, while an RTV sees and annotates only their own clients. Why: prevent account discovery and cross-company access while leaving quote and order snapshots unchanged.
- Field visits are written only through SQL functions (`schedule_field_visit`, `update_field_visit`, `cancel_field_visit`, `save_field_visit_report`, `add_field_visit_photo`, `remove_field_visit_photo`); each visit snapshots producer, region, RTV and the company checklist, only its RTV fills the report, and finished or cancelled visits are immutable. Photos live in the private `visit-photos` bucket under `company/visit/photo.jpg`, resized in the browser and shown through signed URLs; rules mirror in `src/lib/visits.ts`. Why: keep visit history stable and private to the RTV and whoever holds the `visitas` permission.
- Order approval is decided only through `decide_order_approval` (permission `aprovacoes`); a trigger sets each new order's approval from the company's rule at creation, `update_order_status` refuses pending orders, and a refusal cancels the order with a mandatory reason. Queue grouping and labels live in `src/lib/orders.ts`. Why: logistics must never move an order management has not released, and rule changes must not rewrite existing orders.
- Price autonomy is a per-membership flag changed only through `set_member_price_autonomy`; `submit_proposal` marks a proposal pending when the sender has no autonomy, the producer's RLS and `accept_proposal` see only released proposals, and `decide_proposal_approval` releases or returns it. Client mirrors live in `src/lib/proposals.ts`. Why: unapproved prices must never reach the producer, whatever the UI shows.
- Signed-in screens use `src/components/layout.tsx` (`PageHeader`, `TabBar`, `Toolbar`, `DataTable`, `StatusTag`, `Panel`); lists use `DataTable`, secondary content goes in tabs, company settings live in `/empresa/configuracoes`; colors, radius and density (`html.erp`) come from `src/styles.css`. Why: one ERP-style structure for every module.
- Profiles and what each may open live in `src/lib/profiles.ts`; the sidebar and the `_authenticated` guard read it via `src/lib/workspace.ts`, and seller screens use `useProfileMemberships()`. New modules go into that matrix. Why: one place decides menus and URL access.
- The base profile is a row in `account_profiles` (sign-up trigger or `choose_account_profile`, never editable); producer writes and company creation check it in SQL; the stored active environment is only a UI preference. Why: profiles are validated by the database.
- In `company_role_allows` the RTV holds no configurable permission and logistics only `pedidos` (mirror: `isConfigurable` in `src/lib/hierarchy.ts`). Why: the owner's matrix keeps management away from the RTV.
