# Structure cleanup backlog

Recorded December 3, 2026. Follow-up ideas from a static repository audit;
these are recommendations, not approved implementation work. Verify current
references and behavior before making changes.

- Correct the README directory map to use `src/` paths and distinguish theme
  tokens from styles. Explain where feature code, shared UI, and editor sections
  belong.
- Move the used Notion helper from `src/pages/api/notion/` into `src/lib/`.
  Check whether the sibling `notion-client.ts` can be removed.
- Consolidate board-document read helpers duplicated between `src/api/bod/`
  and `src/services/index.ts`; update both public and backoffice consumers.
- Consider feature-specific service files instead of the mixed services barrel.
- Review likely unused files: `src/styles/Home.module.css`,
  `src/atoms/GraphicsRequestsAtom.ts`, `src/atoms/JotformSubmissionsAtom.ts`,
  and the `fetchRequests` export in `src/services/index.ts`. Remove related
  barrel exports if their definitions are deleted.
- Confirm whether `src/data/404Images.json`, `src/data/featured-events.json`,
  and `src/data/fsl-chapters.json` have any manual or external consumers before
  removing them. No filename references were found in tracked code.
- Confirm whether the starter `/api/hello` endpoint has external consumers
  before removing it.
- Stop tracking `public/search-index.json` while preserving its existing
  generation before development and builds.
- Review duplicate static assets individually. Some identical files are used at
  both paths; check external URLs before removing any public asset. Deletion
  does not reduce existing Git history.
- Gradually organize ordinary page partials with their feature modules, keeping
  schema-driven editor sections distinct. Extract cohesive parts of large pages
  when changing those features rather than undertaking a broad rewrite.
- Label historical migration plans and retained design handoffs with their
  current status so they are not mistaken for current implementation guidance.

For any cleanup batch, check imports, exports, scripts, generated outputs, and
affected URLs; run type checking, linting, and relevant tests. Keep route removal
and asset deletion separate from mechanical file moves where practical.
