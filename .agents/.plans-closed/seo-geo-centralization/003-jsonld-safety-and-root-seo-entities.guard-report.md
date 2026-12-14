# Guard report — 003 jsonld-safety-and-root-seo-entities

**Recommendation: PASS** — shared JSON-LD escaping (`serializeJsonLd`), canonical `Humanspeak` Organization entity, `RootLayout` `InteractionCounter` replacement, `SeoHead` `ogType`/`markdownHref`, `CompareIndexV2` HTML escaping, context cleanups, and 14 new unit/SSR tests all verified green on snapshot `0409a3c`.
**Reviewed at** `0409a3c` · 2026-12-14 15:02 · **Plan planned at** `1432451`
**Batch integration** — committed on shared batch branch `feat/seo-geo-centralization` (`0409a3c`); PR deferred until batch close.

## Done criteria

| Criterion                                                                                           | Result | Evidence                                                              |
| --------------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------- |
| `pnpm run check` exits 0                                                                            | met    | Reproduced on `0409a3c`: `svelte-check found 0 errors and 0 warnings` |
| `pnpm run test` exits 0                                                                             | met    | Reproduced on `0409a3c`: 53/53 tests pass                             |
| `node --test src/lib/utils/json-ld.test.mjs src/lib/components/breadcrumb-json-ld.test.mjs` exits 0 | met    | Reproduced via `pnpm run test` on `0409a3c`: all 20 tests pass        |
| `trunk check` exits 0                                                                               | met    | Reproduced on `0409a3c`: `✔ No new issues`                            |
| `grep -rn "AggregateRating" src/lib/components/RootLayout.svelte` returns no matches                | met    | Reproduced on `0409a3c`: `NO_AGGREGATE_RATING_OK`                     |
| `grep -rn "Humanspeak, Inc." src/lib/components/` returns no matches                                | met    | Reproduced on `0409a3c`: `NO_HUMANSPEAK_INC_OK`                       |
| No files outside the in-scope list are modified                                                     | met    | `git diff --stat 6fc7cd3..0409a3c` touches only the 11 in-scope files |
| Batch `README.md` status row for `003` updated to `DONE`                                            | met    | Updated by guard alongside this report                                |

## Spirit

The diff completely fulfills Plan 003's security and SEO entity intent: every JSON-LD emitter in scope now escapes `<`, U+2028, and U+2029 via `serializeJsonLd`, all Organization references unify on `@id: "https://humanspeak.com/#org"` with `name: "Humanspeak"`, `RootLayout` drops the spam-risk `AggregateRating` in favor of `InteractionCounter` (`LikeAction`) while emitting `SoftwareApplication` unconditionally and honoring `hideNpm`, `SeoHead` supports `ogType` and site-relative `markdownHref`, `CompareIndexV2` escapes HTML in `defaultIntro`, and compare/brut layouts clean up shared contexts on unmount.

## Scope & conduct

- In-scope only? Yes — 9 modified + 2 created files strictly within scope.
- STOP conditions respected? Yes — Step 1 red tests failed against baseline before fixes; no STOP conditions fired.
- Plan amendments during execution: none.

## Residual risk / follow-ups

- `DocsLayoutV2.svelte` still emits unescaped JSON-LD until Wave 2 Plan 010 adopts `serializeJsonLd` and `createHumanspeakOrg`.
- `trunk check` reports 2 pre-existing non-blocking notices on legacy `trunk-ignore(eslint/...)` comments in `RootLayout.svelte` and `BreadcrumbJsonLd.svelte` (unrelated to this diff).
