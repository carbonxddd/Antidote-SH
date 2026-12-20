# Antidote Verification Results

> Auto-generated from real `npm run verify:judge` execution (`scripts/verify-claims.ts`). Never hand-edit counts.

## Summary

| Step | Status | Counts | Duration |
| --- | --- | --- | --- |
| Typecheck (strict) | PASS | 0 errors | 2384ms |
| Lint (oxlint) | PASS | 71 files clean | 558ms |
| Production build | PASS | 52 PWA entries | 5826ms |
| Unit tests | PASS | 75/75 passed | 5769ms |
| Clinical accuracy benchmark | PASS | 27/30 (90%) | 1ms |
| Preview-server smoke test | PASS | 2/2 endpoints | 697ms |
| E2E tests (Playwright + axe) | PASS | 9/9 passed | 208811ms |
| MCP tests (stdio + HTTP) | PASS | 3/3 passed | 3637ms |
| Claims check | PASS | README & docs OK | 1355ms |
| Clinical regression tests | PASS | 7/7 passed | 2217ms |

## Clinical Accuracy Benchmark (30 Offline Cases)

- **Overall accuracy**: 27/30 (90%)
- **Core suite**: 15/16 (94%)
- **Unseen FDA Holdout**: 12/14 (86%)
- **Dangerous caught as Danger**: 19/20
- **Dangerous shown as Clear**: 0/20
- **No-risk regimens cleared cleanly**: 6/6

### Honest Benchmark Misses

- `bench-edge-warfarin-cranberry` — Expected **Caution**, got **Unverified**: Offline limitation: substance not in local formulary — conservatively flagged as Unverified (safe-fail; live FDA check required).
- `holdout-fluoxetine-tramadol` — Expected **Danger**, got **Caution**: Partial match (under-graded): flagged as Caution instead of Danger (Fluoxetine + Tramadol: Serotonin Syndrome & Seizure Risk).
- `holdout-digoxin-amiodarone` — Expected **Caution**, got **Danger**: Conservative over-grade: flagged as Danger instead of Caution (Digoxin + Amiodarone: Severe Digoxin Toxicity Risk).
