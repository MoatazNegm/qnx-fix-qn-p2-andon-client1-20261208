# Fix task QN-P2-ANDON: a technician of another line can acknowledge an andon when no technician is on shift

## Bug
On QN Lean, a Maintenance Technician assigned to Line 1 can acknowledge (and work) an andon raised on Line 3 of the same plant when
Line 3 had no technician on shift at the raise. `PATCH /api/andons/:id/status` answers 200 for him.

## Evidence
Confirmed twice by a judge (QN Lean test 318, MS-02): `plantTechMayAct(user, andon)` in `features/andon/server/msAndon.js`
(about lines 61-65) returns true for ANY technician of the plant when `andon.no_tech_on_shift` is set, so the PATCH route
(`features/andon/server/index.js` about line 315, outside this slice) lets him act. The same function also turns the alert of an
off-line technician from "information only" into an active alert (`register`, about line 162).

## Expected behaviour (user ruling MS 5, 2026-10-26)
"No technician on shift: nobody else may fix it (no plant-wide fallback)." An andon raised with no technician on shift is NOT
opened to the other technicians of the plant. A technician may act on an andon only when he is on shift for that andon's line
(techsOnShift). `plantTechMayAct` must therefore never grant rights (return false), or be removed with its two callers kept
working (the PATCH route in index.js calls `ms.plantTechMayAct`, so keep the export with the same signature).

## Boundary (change ONLY these files)
- `features/andon/server/msAndon.js` (plantTechMayAct; the comment above it; nothing else is needed)

Everything else in the slice is a STUB (fixed answers, same names) or a test: `server/msContext.js`, `server/scope.js`,
`server/priority.js`, `server/platform/msUtil.js`, `features/downtime/server/msDowntime.js`,
`features/site-time/server/msTime.js`, `tests/harness.js`. Do not change the stubs; the master drops them when merging.

## Module test
`node --test tests/*.test.js` (Node 20+, no install; also `npm test`). Before the fix the test marked BUG fails. After the fix all tests pass. Add at least
5 test cases of your own in `tests/` (normal, edge, refusal, neighbour regression, role variant).

## Return
Publish your fixed slice as a NEW public repo and send its name back as the result of this task.
