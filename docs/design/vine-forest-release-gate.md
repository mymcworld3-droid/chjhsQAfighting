# Vine forest release gate

The dungeon stays hidden until the official asset is committed, all required checks pass on the release candidate, and real-device acceptance is complete. The development browser fixture enables hidden content only in its isolated test server. Do not enable it on production.

Official approved asset: public/assets/dungeons/vine-forest.png (1254 x 1254 RGBA; SHA-256 39a747ad8adf2f50cc0f0e2c18ac977bd610ffea12dfd02c61c1567570dacab4). The generic fallback is not release approval.

Required checks: six-tier balance, deterministic layout, locked warnings, escape and stamina, clipped VFX and damage, exact bow probabilities, duplicate receipts, authenticated browser start/resume/reload/settlement on Chromium and WebKit, previous Peak/Wild acceptance, full cultivation regression, sparring, native story and bow simulator; actual iOS Safari and low-end device frame pacing and repeated entry/exit memory review. No claim of exhaustive reachability or physical-device performance from Node or headless tests.


The browser acceptance now requires the exact approved PNG and verifies its SHA-256, manifest Git blob hash, browser-decoded size and nonempty transparent/opaque pixel regions. Fallback artwork cannot pass this release acceptance.

## Release decision — 2026-12-09

The owner explicitly authorized opening the public forest before the remaining physical-device acceptance was available. This is a release exception, not a passing real-device result. iOS Safari frame pacing, low-end device performance and repeated entry/exit memory review remain open. Existing gameplay, unlock, reward and regression checks remain required; the public browser fixture must not use the hidden-content override. Revert the public catalog flag and regenerate the module manifest if a blocking issue is found. No production deployment is implied by the Online branch change.
