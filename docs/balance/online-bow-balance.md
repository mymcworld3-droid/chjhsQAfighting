# Online bow balance pass

Baseline ef08dc70205a058c1a876d4583ef6478f0659af6. First skill reference damage per stamina: sword 120/150/190 at attack 400/450/520. Bow targets 120/150.75/189.8. Trap is conditional. No range, control, cost, reward or enemy changes. Shared gravity core unchanged; crosswave stays 160% due to its wide area. Other bow coefficients use comparable direct damage per stamina, mark/field conditional damage is explicit.

Audit: 18 single weapons × 23 scenarios × 3 growth states × 2 seed/accuracy combinations = 2484 per version; 153 pairs × 18 dungeon tiers = 2754 per version. Total 5238 matched cases, 10476 battles across two versions. Heuristic policy, not observed player win rate; two seeds confound accuracy and layout, pairs only sampled at Lv10 zero stars. Full regression and browser workflows are independent. No automatic numeric retuning or release claims.

Regression correction: retain strict later-skill progression by setting Moon distance base to 120%, each extra tile +7%, mark +18%; maximum remains 180%. Fixed stale literal trap HP expectations without weakening assertions.
