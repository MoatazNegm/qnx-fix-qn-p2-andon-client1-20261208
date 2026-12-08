// Module test of the andon technician rights (slice only). BUG tests fail before the fix and pass after it.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const ctx = require('../server/msContext');
const { fakeDb } = require('./harness');
const ms = require('../features/andon/server/msAndon');
const users = [{ username: 'tech.l1', name: 'Tech Line 1', site: 'Plant A', lines: JSON.stringify(['Line 1']), plants: JSON.stringify(['Plant A']), products: '[]' }];
const setDb = (us = users, rows = []) => { ctx.db = fakeDb([[/FROM users WHERE role = 'Maintenance Technician'/, { all: () => us }], [/FROM tech_shift_assignments/, { all: () => rows }]]); };
const tech = { username: 'tech.l1', role: 'Maintenance Technician', site: 'Plant A', plants: ['Plant A'], lines: ['Line 1'], products: [] };
const andonL3 = { andon_id: 'A-3', site: 'Plant A', line: 'Line 3', no_tech_on_shift: 1, status: 'Raised' };

test('BUG (ruling MS 5): a Line 1 technician may NOT act on a Line 3 andon raised with no technician on shift', () => {
  setDb(); assert.strictEqual(ms.plantTechMayAct(tech, andonL3), false);
});
test('neighbour: the Line 1 technician is on shift for Line 1', () => {
  setDb(); assert.ok(ms.techsOnShift('Plant A', 'Line 1', Date.now()).some(t => t.username === 'tech.l1'));
});
test('neighbour: the Line 1 technician is not on shift for Line 3', () => {
  setDb(); assert.ok(!ms.techsOnShift('Plant A', 'Line 3', Date.now()).some(t => t.username === 'tech.l1'));
});
test('neighbour: Line 3 has no technician on shift (the andon is flagged, nobody may fix it)', () => {
  setDb(); assert.strictEqual(ms.noTechOnShift('Plant A', 'Line 3', Date.now()), true);
});
test('role: a supervisor never gets technician rights on the andon', () => {
  setDb(); assert.strictEqual(ms.plantTechMayAct({ ...tech, role: 'Supervisor' }, andonL3), false);
});
