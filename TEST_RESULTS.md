# Antidote Verification Results

> Auto-generated from real `npm run verify:judge` execution (`scripts/verify-claims.ts`). Never hand-edit counts.

## Summary

| Step | Status | Counts | Duration |
| --- | --- | --- | --- |
| Typecheck (strict) | PASS | 0 errors | 2394ms |
| Lint (oxlint) | PASS | 71 files clean | 581ms |
| Unit tests | PASS | 75/75 passed | 3672ms |
| Clinical accuracy benchmark | PASS | 26/30 (87%) | 1ms |
| Production build | PASS | 53 PWA entries | 5217ms |
| Preview-server smoke test | PASS | 2/2 endpoints | 698ms |
| E2E tests (Playwright + axe) | PASS | 9/9 passed | 156235ms |
| MCP tests (stdio + HTTP) | PASS | 3/3 passed | 3407ms |
| Claims check | PASS | README & docs OK | 1378ms |
| Clinical regression tests | PASS | 4/4 passed | 1983ms |

## Clinical Accuracy Benchmark (30 Offline Cases)

- **Overall accuracy**: 26/30 (87%)
- **Core suite**: 15/16 (94%)
- **Unseen FDA Holdout**: 11/14 (79%)
- **Dangerous caught as Danger**: 18/20
- **Dangerous shown as Clear**: 0/20
- **No-risk regimens cleared cleanly**: 6/6

### Honest Benchmark Misses

- `bench-edge-warfarin-cranberry` — Expected **Caution**, got **Unverified**: Offline limitation: substance not in local formulary — conservatively flagged as Unverified (safe-fail; live FDA check required).
- `holdout-fluoxetine-tramadol` — Expected **Danger**, got **Caution**: Partial match (under-graded): flagged as Caution instead of Danger (Fluoxetine + Tramadol: Serotonin Syndrome & Seizure Risk).
- `holdout-methotrexate-bactrim` — Expected **Danger**, got **Unverified**: Offline limitation: substance not in local formulary — conservatively flagged as Unverified (safe-fail; live FDA check required).
- `holdout-digoxin-amiodarone` — Expected **Caution**, got **Danger**: Conservative over-grade: flagged as Danger instead of Caution (Digoxin + Amiodarone: Severe Digoxin Toxicity Risk).
