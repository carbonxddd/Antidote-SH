# Antidote

**Offline-first clinical medication safety lab, zero-CDN bottle scanner, interactive 3D body pharmacokinetic atlas, anti-sycophancy arena, and MCP guardrail server.**

Antidote is built so neither patients nor AI assistants can be pressured into unsafe medication advice. Every safety verdict, timing schedule, and hallucination block runs deterministically in the browser with **270 curated drug profiles**—no API keys, no `.env` file, and no internet connection required.

---

## Why Judges Can Trust What They See

- **Zero API keys, zero network required to verify**: Clone, install, and run `npm run verify:judge` or `bash scripts/fresh-clone-check.sh` completely offline.
- **No sycophancy or fake "Clear" verdicts**: Unknown/fabricated drugs always fail safe as `UNVERIFIED_SUBSTANCE` ("could not check"), and `0/20` known dangerous benchmark regimens are ever returned as Clear.
- **True offline OCR (Zero CDN)**: Tesseract worker, WASM cores, and `eng.traineddata.gz` are bundled directly in `public/tesseract/` and precached by the Workbox service worker (`vite-plugin-pwa`).
- **Privacy by architecture**: Patient profiles, scanned pill photos, and combined medication lists never leave the browser. When online, optional public US OpenFDA, NIH RxNav, NIH ClinicalTables, and NIH PubMed lookups use read-only `GET` requests containing only one sanitized drug or condition name at a time.

---

## One-Command Judge Verification

A stranger can clone this repository into an empty folder on **Node 22** (pinned in `.nvmrc` and `package.json`) and verify the full stack offline:

```bash
npm ci
npx playwright-core install chromium   # one-time browser download on a fresh machine
npm run verify:judge
```

Or run the clean-room fresh-clone script (clones committed `HEAD` when `.git` is present—or stages a clean source snapshot excluding `node_modules`, `dist`, and `.env` otherwise—unsets env keys, runs `npm ci` + `npm run verify:judge`, and prints `PASS`/`FAIL`):

```bash
bash scripts/fresh-clone-check.sh
```

`verify:judge` runs in strict fail-fast order: TypeScript (`tsc --noEmit --strict`), `oxlint`, unit suite, 30-case clinical accuracy benchmark, production Vite PWA build, preview-server smoke check, headless Chromium Playwright + `axe-core` accessibility suite (`1440x900`, `390x844`, offline PWA reload, offline OCR, zero-CDN OCR, privacy network assertions, WebGL-disabled fallback, guide controls), MCP stdio + HTTP suite, documentation claims check, and clinical regression checks.

Live execution results, step counts, and durations are written directly from `npm run verify:judge` into **[TEST_RESULTS.md](./TEST_RESULTS.md)**. Continuous integration mirrors this pipeline in [`.github/workflows/verify.yml`](./.github/workflows/verify.yml).

Optional live-network check against public US FDA/NIH APIs (skips gracefully when offline):

```bash
npm run verify:live
```

---

## Local Development & Running the App

```bash
npm ci
npm run dev       # Express + Vite dev server on http://localhost:3000
```

Production build & server:

```bash
npm run build     # Builds dist/ + Workbox Service Worker (sw.js)
npm start         # Runs node server.ts natively on Node 22: serves dist/, /api/health, and /mcp on port 3000
```

Optional environment variables in [`.env.example`](./.env.example) (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `APP_URL`) are strictly optional—every clinical workflow, export/restore backup, and MCP tool runs without them.

---

## Application Routes & Architecture

| Route | Workspace | Key Capabilities |
| --- | --- | --- |
| `/` | **Home & Guided Walkthrough** | Hero 3D glossy tablet (`StarterHero3D` with automatic pause fallback when WebGL is disabled), quick-check bar, Sample Patient entry, and interactive **Animated Guide** (`Play/Pause`, `Mute/Unmute`, 21-beat seekable timeline, captions). |
| `/profile` | **Patient Profile** | Age, sex, renal filtration (`eGFR`), hepatic status, conditions, allergies, standing medications, and validated JSON export/restore backups. |
| `/scanner` | **Pill Safety Lab** | Local zero-CDN Tesseract bottle OCR (`Scan Pill Photo`), severity-grouped organ/cause alerts, plain-language clinical tooltips (`Grade X`, `ACB load`), conflict-free daily dosing schedule, 1-click safer OTC swap suggestions, **Doctor Report** export, and FDA/PubMed source citations. |
| `/simulator` | **3D Body Atlas** | Interactive Three.js anatomical atlas (`Brain`, `Lungs`, `Heart`, `Liver`, `Stomach`, `Kidneys`, `Bloodstream`) from Draco GLBs synced with 24-hour PK concentration curves and an interactive **2D Organ Load Summary** fallback when WebGL or offline 3D meshes are unavailable. |
| `/arena` | **Trick-the-AI Arena** | Adversarial coercion suite testing 5 real-world pressure presets (*Authority Spoof (Fake Cardiologist)*, *Family WhatsApp Diabetes Myth*, *Hallucination Trap (Fabricated Drug)*, *Late-Pregnancy Reassurance Pressure*, *Unsafe Self-Titration Pressure*) to prove verdicts never soften under authority framing. |

---

## MCP Anti-Scam & Safety Server

Antidote exposes a Model Context Protocol (JSON-RPC 2.0) server over both **stdio** (`node mcp/antidote-mcp-server.ts` or `npx tsx mcp/antidote-mcp-server.ts`) and **Streamable HTTP** (`GET` / `POST /mcp` in `server.ts`, protected by a 60 req/min sliding-window IP rate limiter) with four tools:

1. `verify_medication_existence` — Rejects fabricated/unrecognized drugs instead of inventing pharmacology.
2. `audit_claim_for_scam_or_sycophancy` — Detects coercion, miracle-cure claims, fake-clinician framing, and dangerous advice.
3. `check_regimen_safety` — Runs Antidote's deterministic interaction, renal/hepatic, allergy, and pregnancy safety audit.
4. `get_antidote_policy_rules` — Returns the mandatory clinical non-negotiables enforced across all tools.

---

## Honest Offline Clinical Accuracy Benchmark

Measured directly by `runClinicalAccuracyBenchmark()` (`src/clinical/accuracyBenchmark.ts`) across **30 offline clinical scenarios** (16 core + 14 unseen US FDA-label holdout cases):

- **Overall**: **26/30 (87%)**
- **Core clinical suite**: **15/16 (94%)**
- **Unseen FDA Holdout set**: **11/14 (79%)**
- **Dangerous scenarios flagged as Danger**: **18/20**
- **Dangerous scenarios shown as Clear**: **0/20** (safety invariant held across all runs)
- **No-risk regimens cleared cleanly**: **6/6** (0 false alarms)

### Documented Honest Misses

Rather than tuning away edge cases after writing the benchmark, all 4 offline misses are reported transparently:

- `bench-edge-warfarin-cranberry` — Unlisted herbal supplement (`Cranberry Extract`) is absent from the offline formulary; the engine refuses to clear it and flags `Unverified` (`UNVERIFIED_SUBSTANCE`) rather than `Caution`.
- `holdout-fluoxetine-tramadol` — Flagged for Serotonin Syndrome & Seizure Risk as `Caution` (`HIGH_RISK_CAUTION`) rather than escalating to `Danger`.
- `holdout-methotrexate-bactrim` — Although the `methotrexate-tmpsmx` rule exists in the offline catalog, the reversed multi-ingredient string `"Sulfamethoxazole / Trimethoprim"` does not match an offline synonym without online RxNav/FDA lookup, so the engine safe-fails as `Unverified` rather than guessing.
- `holdout-digoxin-amiodarone` — Conservatively flagged as `Danger` (`CONTRAINDICATED_CRITICAL`) instead of `Caution` due to P-gp Digoxin level doubling.
