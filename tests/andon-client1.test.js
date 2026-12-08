// Module tests added by the client 1 fixer for QN-P2-ANDON (user ruling MS 5: no plant-wide fallback when no
// technician is on shift). Slice only; uses the stubs and the harness of the slice.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const ctx = require('../server/msContext');
const { fakeDb, fakeApp } = require('./harness');
const ms = require('../features/andon/server/msAndon');

const T = (username, line, extra = {}) => ({ username, name: username, site: 'Plant A', lines: JSON.stringify([line]), plants: JSON.stringify(['Plant A']), products: '[]', ...extra });
const asUser = (u, role = 'Maintenance Technician') => ({ username: u.username, role, site: u.site, plants: JSON.parse(u.plants), lines: JSON.parse(u.lines), products: [] });
const setDb = (us, andons = []) => {
  ctx.db = fakeDb([
    [/FROM users WHERE role = 'Maintenance Technician'/, { all: () => us }],
    [/FROM tech_shift_assignments/, { all: () => [] }],
    [/FROM andon_alert_deliveries/, { get: () => undefined }],
    [/FROM andons/, { all: () => andons }],
  ]);
};
const andonL3 = { andon_id: 'A-3', site: 'Plant A', line: 'Line 3', priority: 'P1', status: 'Raised', no_tech_on_shift: 1, raised_at: new Date().toISOString(), reopened_count: 0 };
const alertsFor = async (user) => {
  ctx.requireAuth = (req, res, next) => next();
  ctx.forbidSystemAdmin = (req, res, next) => next();
  ctx.scopedDb = () => ctx.db;
  const app = fakeApp(); ms.register(app);
  const r = await app.call('GET', '/api/andons/alerts', { user });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  return (Array.isArray(r.body) ? r.body : (r.body.alerts || [])).filter(a => a.andon_id === 'A-3');
};

test('normal: a technician on shift for Line 3 may act on the Line 3 andon through techsOnShift, not through the fallback', () => {
  const l3 = T('tech.l3', 'Line 3'); setDb([T('tech.l1', 'Line 1'), l3]);
  assert.ok(ms.techsOnShift('Plant A', 'Line 3', Date.now()).some(t => t.username === 'tech.l3'));
  assert.strictEqual(ms.plantTechMayAct(asUser(l3), andonL3), false);
});

test('edge: the no-technician flag in other shapes (string, boolean) opens nothing to a Line 1 technician', () => {
  const l1 = T('tech.l1', 'Line 1'); setDb([l1]);
  for (const flag of ['1', true, 2]) assert.strictEqual(ms.plantTechMayAct(asUser(l1), { ...andonL3, no_tech_on_shift: flag }), false);
  assert.strictEqual(ms.plantTechMayAct(asUser(l1), { ...andonL3, no_tech_on_shift: 0 }), false);
});

test('refusal: missing user or andon, and a technician of another plant, never get rights', () => {
  const l1 = T('tech.l1', 'Line 1'); setDb([l1]);
  assert.strictEqual(ms.plantTechMayAct(null, andonL3), false);
  assert.strictEqual(ms.plantTechMayAct(asUser(l1), null), false);
  assert.strictEqual(ms.plantTechMayAct({ ...asUser(l1), site: 'Plant B', plants: ['Plant B'] }, andonL3), false);
});

test('neighbour regression: the alert of a Line 1 technician for the no-technician Line 3 andon stays information only', async () => {
  const l1 = T('tech.l1', 'Line 1'); setDb([l1], [andonL3]);
  const al = await alertsFor(asUser(l1));
  assert.strictEqual(al.length, 1);
  assert.strictEqual(al[0].kind, 'info');
  assert.strictEqual(al[0].read_only, true);
  assert.strictEqual(al[0].tone, false);
});

test('neighbour regression: a technician on shift for Line 3 still gets the active raise alert', async () => {
  const l3 = T('tech.l3', 'Line 3'); setDb([T('tech.l1', 'Line 1'), l3], [andonL3]);
  const al = await alertsFor(asUser(l3));
  assert.strictEqual(al.length, 1);
  assert.strictEqual(al[0].kind, 'raise');
  assert.strictEqual(al[0].tone, true);
});

test('role variant: admin, plant manager, supervisor and an all-lines technician get no fallback rights', () => {
  const l1 = T('tech.l1', 'Line 1'); const all = T('tech.all', 'All'); setDb([l1, all]);
  for (const role of ['Admin', 'Plant Manager', 'Supervisor']) assert.strictEqual(ms.plantTechMayAct(asUser(l1, role), andonL3), false);
  assert.strictEqual(ms.plantTechMayAct(asUser(all), andonL3), false);
  // the all-lines technician covers Line 3 by his own assignment (normal path), which is unchanged
  assert.ok(ms.techsOnShift('Plant A', 'Line 3', Date.now()).some(t => t.username === 'tech.all'));
});
