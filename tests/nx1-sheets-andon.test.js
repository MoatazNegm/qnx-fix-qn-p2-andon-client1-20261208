// Runnable checks of the client 1 validator sheets NX1A-01..NX1A-06 (sheets/NX1A-*.md). Slice only: written by the
// client 1 sheet-writer/validator, independent of the coder's tests. Each test name starts with its sheet id.
// The sheets marked BUG fail on the unfixed slice (temp repo) and pass on the fix.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const ctx = require('../server/msContext');
const { fakeApp, fakeDb, pass } = require('./harness');
const ms = require('../features/andon/server/msAndon');

const T = (username, plant, lines) => ({ username, name: username, site: plant, lines: JSON.stringify(lines), plants: JSON.stringify([plant]), products: '[]' });
const TECHS = [T('tech.l1', 'Plant A', ['Line 1']), T('tech.all', 'Plant A', ['All']), T('tech.l3', 'Plant A', ['Line 3']), T('tech.b', 'Plant B', ['Line 3'])];
const andon = (o = {}) => ({ andon_id: 'A-3', site: 'Plant A', line: 'Line 3', priority: 'P2 - High', status: 'Raised', escalation_level: 0,
  raised_at: new Date(Date.now() - 60000).toISOString(), no_tech_on_shift: 1, reopened_count: 0, operator_id: 'operator.3', ...o });
// shift rows: the stub plan has 3 shifts of 8 h from 06:00; CUR = the shift running now, OTHER = another one.
// tech.all works only the OTHER shift (off shift now); tech.l3 is assigned to Line 3 for the CUR shift.
const CUR = ms.shiftNoAt(Date.now());
const OTHER = (CUR % 3) + 1;
const SHIFTS = [{ username: 'tech.all', site: 'Plant A', line: '', shift_no: OTHER }, { username: 'tech.l3', site: 'Plant A', line: 'Line 3', shift_no: CUR }];

function world(andons, techs = TECHS, shifts = SHIFTS) {
  const db = fakeDb([
    [/FROM users WHERE role = 'Maintenance Technician'/, { all: () => techs }],
    [/FROM tech_shift_assignments/, { all: () => shifts }],
    [/FROM andons WHERE status IN/, { all: () => andons }],
  ]);
  ctx.db = db;
  ctx.requireAuth = pass; ctx.forbidSystemAdmin = pass; ctx.scopedDb = () => db;
  const app = fakeApp();
  ms.register(app);
  return { app, db };
}
const user = (username, role, plant = 'Plant A', lines = ['Line 1']) => ({ username, role, site: plant, plants: [plant], lines, products: [] });
const alertsOf = async (app, u) => { const r = await app.call('GET', '/api/andons/alerts', { user: u }); assert.strictEqual(r.status, 200); return r.body; };
const list = b => (Array.isArray(b) ? b : b.alerts);
const deliveries = db => db.log.filter(([k, sql]) => k === 'run' && /INSERT OR IGNORE INTO andon_alert_deliveries/.test(sql));

test('NX1A-01 normal: a technician on shift for Line 3 (shift assignment row) gets the active raise alert; the fallback grants nothing', async () => {
  const { app, db } = world([andon()]);
  const b = await alertsOf(app, user('tech.l3', 'Maintenance Technician', 'Plant A', ['Line 3']));
  const a = list(b).find(x => x.andon_id === 'A-3');
  assert.ok(a, 'no alert for A-3');
  assert.strictEqual(a.kind, 'raise');
  assert.strictEqual(a.no_technician_on_shift, true);
  assert.strictEqual(a.tone, true);
  assert.strictEqual(deliveries(db).length, 1, 'the raise delivery is recorded once');
  assert.strictEqual(ms.plantTechMayAct(user('tech.l3', 'Maintenance Technician', 'Plant A', ['Line 3']), andon()), false);
});

test('NX1A-02 BUG edge: an all-lines technician of the plant who is off shift gets no rights on an escalated no-tech andon (flag as text)', async () => {
  const esc = andon({ status: 'Escalated', escalation_level: 1, no_tech_on_shift: '1' });
  const tAll = user('tech.all', 'Maintenance Technician', 'Plant A', ['All']);
  assert.strictEqual(ms.plantTechMayAct(tAll, esc), false);
  const { app, db } = world([esc]);
  const a = list(await alertsOf(app, tAll)).find(x => x.andon_id === 'A-3');
  assert.strictEqual(a.kind, 'info');
  assert.strictEqual(a.read_only, true);
  assert.strictEqual(deliveries(db).length, 0);
});

test('NX1A-03 BUG refusal: the Line 1 technician sees the Line 3 no-tech andon as information only, no tone, no delivery record', async () => {
  const { app, db } = world([andon()]);
  const t1 = user('tech.l1', 'Maintenance Technician');
  assert.strictEqual(ms.plantTechMayAct(t1, andon()), false);
  const a = list(await alertsOf(app, t1)).find(x => x.andon_id === 'A-3');
  assert.deepStrictEqual({ kind: a.kind, banner: a.banner, tone: a.tone, read_only: a.read_only, note: a.note },
    { kind: 'info', banner: null, tone: false, read_only: true, note: 'Outside your shift: information only.' });
  assert.strictEqual(deliveries(db).length, 0, 'no raise delivery may be recorded for him');
});

test('NX1A-04 neighbour regression: own-line andon still raises; an acknowledged other-line andon stays hidden; flags and export unchanged', async () => {
  const own = andon({ andon_id: 'A-1', line: 'Line 1', no_tech_on_shift: 0 });
  const ack = andon({ andon_id: 'A-9', no_tech_on_shift: 0, status: 'Acknowledged', acknowledged_by: 'tech.l3', acknowledged_at: new Date().toISOString() });
  const { app } = world([own, ack]);
  const l = list(await alertsOf(app, user('tech.l1', 'Maintenance Technician')));
  assert.strictEqual(l.find(x => x.andon_id === 'A-1').kind, 'raise');
  assert.strictEqual(l.find(x => x.andon_id === 'A-9'), undefined, 'an acknowledged andon of another line is not shown to him');
  world([]);
  assert.strictEqual(ms.noTechOnShift('Plant A', 'Line 3', Date.now()), false, 'tech.l3 is on shift for Line 3');
  assert.strictEqual(ms.noTechOnShift('Plant C', 'Line 1', Date.now()), false, 'a plant without technicians: rule not applicable');
  world([], TECHS.filter(t => t.username !== 'tech.l3'));
  assert.strictEqual(ms.noTechOnShift('Plant A', 'Line 3', Date.now()), true);
  assert.strictEqual(typeof ms.plantTechMayAct, 'function');
  assert.strictEqual(ms.plantTechMayAct.length, 2, 'same signature (user, andon) for the PATCH route');
});

test('NX1A-05 role variant: operator notice and supervisor escalation keep the no-technician wording; other-plant technician gets nothing', async () => {
  const esc = andon({ escalation_level: 2, status: 'Escalated' });
  const { app } = world([esc]);
  const op = list(await alertsOf(app, user('operator.3', 'Machine Operator', 'Plant A', ['Line 3'])));
  assert.strictEqual(op.find(x => x.andon_id === 'A-3').banner, 'No technician on shift - supervisor informed');
  const sup = list(await alertsOf(app, user('supervisor.a', 'Supervisor', 'Plant A', ['All'])));
  assert.match(sup.find(x => x.andon_id === 'A-3').banner, /- no technician on shift$/);
  const tb = user('tech.b', 'Maintenance Technician', 'Plant B', ['Line 3']);
  assert.strictEqual(ms.plantTechMayAct(tb, esc), false);
  for (const role of ['Admin', 'Plant Manager', 'CI Lead', 'Supervisor', 'Machine Operator']) {
    assert.strictEqual(ms.plantTechMayAct(user('x', role, 'Plant A', ['All']), esc), false, role);
  }
});

test('NX1A-06 BUG edge: a reopened no-tech andon on a sub-line (Line 3 - Filler) stays closed to the Line 1 technician, open to the Line 3 one', async () => {
  const re = andon({ andon_id: 'A-7', line: 'Line 3 - Filler', reopened_count: 1 });
  const t1 = user('tech.l1', 'Maintenance Technician');
  assert.strictEqual(ms.plantTechMayAct(t1, re), false);
  let w = world([re]);
  const a1 = list(await alertsOf(w.app, t1)).find(x => x.andon_id === 'A-7');
  assert.strictEqual(a1.kind, 'info');
  assert.strictEqual(deliveries(w.db).length, 0);
  w = world([re]);
  const a3 = list(await alertsOf(w.app, user('tech.l3', 'Maintenance Technician', 'Plant A', ['Line 3']))).find(x => x.andon_id === 'A-7');
  assert.strictEqual(a3.kind, 'raise');
  const d = deliveries(w.db); assert.strictEqual(d.length, 1); assert.strictEqual(d[0][2][2], 1, 'delivery recorded for raise cycle 1');
});
