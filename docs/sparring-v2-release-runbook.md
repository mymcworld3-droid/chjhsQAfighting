# 1v1 release runbook (not yet deployed)
## Before deployment
- Existing integrated 0e47559 B20 CI: both mobile workflows, focused browser, reference audit passed; same three baseline reward assertions fail; Workers build failed.
- R0 b03ba0d: push regression 3999/3995 pass/3 known failures/1 skip; all four R0 policy tests passed; focused browser passed. Final checks for subsequent commit required.
- The complete current main baseline c0f3f748ec72856edfc4320782641aba68b9c95b is the pre-release source reference. Reconfirm main and actual **last live Render deploy ID/commit** immediately before any merge. Do not assume latest main equals current live deployment.
- Confirm the intended Render workspace and exact service URL, service ID, repo/branch, auto-deploy, GAME_DATA_BACKEND=d1, D1 binding and existing healthy deployment. Do not print tokens or account credentials.
- Worker dry-run workflow bundles exact source/config without deploying or applying migrations. A passing dry-run does not establish that Cloudflare dashboard build/settings or production gateway are healthy; obtain actual failed build logs.
- Check the three known failing tests remain baseline-only, no new failures. Do not bypass release blocks.
## Limited production validation, only after operator approval
- The only implemented launch configuration is a **restricted fair-mode pilot**, not public/free-mode release. Explicitly verify and allowlist two test account UIDs via SPARRING_PILOT_UIDS; never use shared real player accounts without authorization. Set GAME_DATA_BACKEND=d1 and SPARRING_RELEASE_MODE=pilot only after target and rollback are confirmed. No env has been changed by this commit.
- Verify non-allowlisted account has no entry and cannot access any sparring API. Two independent authenticated browsers: create/join, ready, turn-based quiz with real authorized source and realtime combat, verify connection loss/retry, final result and history, permanent balances unchanged. Review D1 and Render errors/cost, compare original game workflows.
- Free-mode legacy score/attack/HP and weapon provenance are not yet verified. Full public release, free mode, global rate limits, retention and load validation remain blocked.
## Rollback
- First disable SPARRING_RELEASE_MODE (remove value) and restart/redeploy the intended service; server denies old cached clients. If service health regresses, restore recorded last-known-good deploy via Render dashboard or redeploy that exact commit, not an unverified latest branch. Revert the release merge with normal Git history if necessary, never force-reset main. Verify live health, original gameplay and no sparring API access; preserve historical receipts, do not delete production D1 tables or data.
