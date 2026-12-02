# Stage 0 asset import and visual baseline
- All 29 assets (1,340,063 bytes) exactly match the approved local SHA-256 manifest. All 29 Git blob SHA-1 values were independently matched after upload; original V2.0-spec.md, D0-manifest.json and prototype-checks.json are also byte identical.
- Asset commit aecff76a2dec68ba81765efb413e470eae9b34dc; base 5160c263e5ed5e12d42addc0807fdb545def3228.
- Visual baseline uses pinned base checkout, real source files and Chromium static fixture, not authenticated production player data; no live APIs. Both 1280x720 and 390x844 screenshots plus measurements are generated on GitHub Actions; candidate additionally checks seven compatibility sizes. Existing common navigation stays untouched.
- No deployment, PR merge or production credentials. Baseline and branch artifacts must be checked before claiming visual acceptance. Existing 3 main test failures remain documented in STAGE0-AUDIT.md.
