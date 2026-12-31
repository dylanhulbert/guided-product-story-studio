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

## Architecture

- All domain data is one relational model in `src/data/types.ts` (flat lists keyed by id, many-to-many as join lists). Why: it must map onto PostgreSQL tables later without reshaping.
- Screens never write data directly: writes go through `src/data/actions.ts`, storage through the `Repository` interface in `src/data/repository.ts`. Why: swapping browser storage for a database means one new Repository, not screen changes.
- Business rules are pure functions in `src/data/logic.ts` (capacity, ranking, scenario preview and apply), covered by `src/test/logic.test.ts`. Capacity is always derived from commitments, never stored. Why: the same code previews a scenario and applies an approved decision.
- Changes to committed work (priority, allocation, new tactics) create a Decision and apply only through `approveDecision`. Why: plans must not change while scenarios are being evaluated.
- Saved state loads in the browser after first render (`hydrate()` in the app shell); pages render only once `ready`. Why: avoids server/browser mismatches with browser storage.
- The example organization and a person's own organization are separate workspaces behind the same `Repository` (`load`/`save` take a workspace id); only the example can be reset. Why: sample data must never mix with, or overwrite, real plans.
- Filters, tabs and the selected decision live in URL search params via `src/lib/search.ts`.
- Production hosting is a Node server at DreamHost: `bun run build:node` (NITRO_PRESET=node-server, run outside Lovable) then `node .output/server/index.mjs`; steps in `docs/deploy-dreamhost.md`. Server code must run on both Node and Lovable's Worker runtime. Why: the owner self-hosts for cost while still building and previewing in Lovable.
