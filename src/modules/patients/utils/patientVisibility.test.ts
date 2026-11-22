import assert from 'node:assert/strict';
import {it} from 'node:test';
import {sequelize} from '../../../config/database.js';
import {normalizePatientVisibleStructureIds, patientVisibilitySql, patientVisibilityWhere, patientVisibleInStructure} from './patientVisibility.js';

const a = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const b = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

it('all-sites patients are visible in any selected site while restrictions allow one or several sites', () => {
    for (const site of [a, b]) assert.equal(patientVisibleInStructure({visibleStructureIds: null, structureId: a}, site), true);
    assert.equal(patientVisibleInStructure({visibleStructureIds: [a]}, a), true);
    assert.equal(patientVisibleInStructure({visibleStructureIds: [a]}, b), false);
    assert.equal(patientVisibleInStructure({get: () => [a, b]}, b), true);
    for (const patient of [{}, {visibleStructureIds: []}, {visibleStructureIds: 'ALL'}]) {
        assert.equal(patientVisibleInStructure(patient, a), false);
    }
    assert.equal(patientVisibleInStructure({visibleStructureIds: null}, null), false);
});

it('normalizes explicit restrictions and rejects empty or malformed selections', () => {
    assert.equal(normalizePatientVisibleStructureIds(null), null);
    assert.deepEqual(normalizePatientVisibleStructureIds([b, a.toUpperCase(), a]), [a, b]);
    for (const value of [undefined, [], 'ALL', [null], ['invalid'], [a, 2]]) {
        assert.throws(() => normalizePatientVisibleStructureIds(value), /almeno una sede valida/);
    }
});

it('generates a PostgreSQL array visibility predicate without using the origin site', () => {
    const generator = (sequelize.getQueryInterface() as any).queryGenerator;
    const sql = generator.selectQuery('patients', {where: patientVisibilityWhere(b)});
    assert.match(sql, /"visibleStructureIds" IS NULL/);
    assert.match(sql, /"visibleStructureIds" @> ARRAY/);
    assert.ok(sql.includes(b));
    assert.ok(!sql.includes('"structureId"'));
    assert.match(generator.selectQuery('patients', {where: patientVisibilityWhere(null)}), /1=0/);
    assert.equal(patientVisibilitySql(b, 'p'), `("p"."visibleStructureIds" IS NULL OR "p"."visibleStructureIds" @> ARRAY['${b}']::uuid[])`);
    assert.equal(patientVisibilitySql(null), '1=0');
    assert.throws(() => patientVisibilitySql(b, 'p";DROP'), /Alias/);
    assert.throws(() => patientVisibilitySql("';DROP"), /Identificativo/);
});
