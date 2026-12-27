# Contributing

## Making a change

1. Branch from `Dev`: `git switch -c feature/short-name origin/Dev`.
2. Run the checks below.
3. Open a pull request into `Dev`. Say what changed, why, how you tested it and what is left.
4. Merge when the checks pass. `Dev` then goes to `Test`, and `Test` to `Production`, by pull request.

## Checks

```sh
npm run typecheck && npm test && npm run build -w @roamcut/web
cd apps/api && uv run ruff check . && uv run ruff format --check . && uv run mypy && uv run pytest
```

## House rules

- **Colours:** use only `packages/shared/src/palette.ts`: white cards, mocha text,
  and red and blue gradients on buttons and outline icons. Only the map uses ordinary map colours. Show errors with weight and a border.
- **Icons and drawings** live once in `icons.ts` and `art.ts` in `packages/shared/src`.
- **Movement:** every animation must stop when the device asks for less motion.
- **Shared logic** goes in `SharedTools`, once per language. Both versions must pass
  `packages/shared/split-cases.json`.
- **Outside services** are reached only through `apps/api/src/roamcut_api/providers`. Code in
  `core/` must never import a provider.
- **Database:** add a migration; never edit one that has been pushed. Every new table needs access
  rules, explicit grants and a test. Then run `npm run gen:types`.
- **Money** is a whole number of pence or cents.
- **Every function** has a short comment that says why it exists.
- **Secrets** never go in the repository. Server keys never go in either app.
- **Pages** in the console call `requirePortal()` themselves, not only in their layout.
