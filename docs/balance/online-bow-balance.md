# Online bow balance pass

Baseline ef08dc70205a058c1a876d4583ef6478f0659af6. First skill reference damage per stamina: sword 120/150/190 at attack 400/450/520. Bow targets 120/150.75/189.8. Trap is conditional. No range, control, cost, reward or enemy changes. Shared gravity core unchanged; crosswave stays 160% due to its wide area. Other bow coefficients use comparable direct damage per stamina, mark/field conditional damage is explicit.

Audit: 18 single weapons × 23 scenarios × 3 growth states × 2 seed/accuracy combinations = 2484 per version; 153 pairs × 18 dungeon tiers = 2754 per version. Total 5238 matched cases, 10476 battles across two versions. Heuristic policy, not observed player win rate; two seeds confound accuracy and layout, pairs only sampled at Lv10 zero stars. Full regression and browser workflows are independent. No automatic numeric retuning or release claims.

Regression correction: retain strict later-skill progression by setting Moon distance base to 120%, each extra tile +7%, mark +18%; maximum remains 180%. Fixed stale literal trap HP expectations without weakening assertions.

## Round two: paired baseline 4b5a544

Measured baseline aggregate school efficiency: sword 102.825, body 98.052, bow 82.650; trap 42.29, prism 137.93. These are simulated effective HP damage / total stamina, not player statistics. Target bow/sword ratio 0.95–1.05, not a demonstrated outcome.

- Trap: occupied aim deals 85% immediately; other targets entering or leaving that trap take 95% once, interrupt movement; previously hit target cannot trigger again. Line 110%, field 90% + 90%. Preserve zone duration and cost.
- Prism: v4 reflection ×0.85, scatter ×0.80; retain legacy snapshots, geometry, ray order, cast costs and increasing per-target caps. Full-hit modern caps 153% and 160%.
- Cloud 72/105/165%; Mountain 66/99/158%; Moon 82/120/140% (200% at max marked distance). Star: single target only +17 percentage points pull, +25 points ruin; unchanged multi-target damage and core. Volley unchanged.
- Forest v3: keep Foundation exact HP/ATK curve, scale subsequent boss/root/wolf HP and attack progressively; preserve warning cap and escape protection. New rooms snapshot curve. No rewards or ticket changes.
- Rerun all 5,238 matched cases per revision, using the immediately previous Online version as baseline. No claim of parity or final balance until CI outputs are available.
