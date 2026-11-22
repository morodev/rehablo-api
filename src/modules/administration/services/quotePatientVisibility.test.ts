import assert from 'node:assert/strict';
import {it} from 'node:test';
import {Op} from 'sequelize';
import {sequelize} from '../../../config/database.js';
import Patient from '../../patients/models/patient.model.js';
import {Structure} from '../../auth/models/index.js';
import {accessibleQuotePatient, quoteScopeWhere, validateQuoteDraft} from './quoteAccess.js';

const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;
const a = id(1), b = id(2), actor = id(3), patientId = id(4), tenant = id(5);
const request = (scope = 'structure'): any => ({tenantSchema: 'rehablo_' + 'a'.repeat(32),
    user: {sub: actor, sid: b, tid: tenant}, access: {scope, userId: actor, structureId: b}});

it('quote scope preserves quote site and creator boundaries while patient scope uses explicit visibility', () => {
    const generator = (sequelize.getQueryInterface() as any).queryGenerator;
    const req = request();
    const sql = generator.selectQuery('quotes', {where: quoteScopeWhere(req)});
    assert.ok(sql.includes(`"quotes"."structureId" = '${b}'`));
    assert.ok(sql.includes('"visibleStructureIds" IS NULL'));
    assert.ok(sql.includes(`ARRAY['${b}']::uuid[]`));
    const own = generator.selectQuery('quotes', {where: quoteScopeWhere(request('own'))});
    assert.ok(own.includes(`"quotes"."createdByUserId" = '${actor}'`));
    assert.ok(own.includes(`"userId" = '${actor}'`));
    assert.deepEqual(quoteScopeWhere(request('tenant')), {}, 'explicit tenant-wide quote access is unchanged');
});

it('new quotes use the selected site for a shared patient while retaining the original patient site', async t => {
    const patient = {id: patientId, structureId: a, visibleStructureIds: null};
    t.mock.method(Patient, 'schema', (() => ({findOne: async ({where}: any) => {
        const condition = where[Op.and][1].id[Op.in].val;
        assert.ok(condition.includes('visibleStructureIds'));
        assert.ok(condition.includes(b));
        return patient;
    }})) as any);
    t.mock.method(Structure, 'findOne', (async ({where}: any) => where.id === b && where.tenantId === tenant ? {id: b} : null) as any);
    const payload: any = {patientId, issuedAt: '2099-01-01', expiresAt: '2099-12-31'};
    await validateQuoteDraft(request(), payload);
    assert.equal(payload.structureId, b);
    assert.equal(patient.structureId, a);
    await assert.rejects(validateQuoteDraft(request(), {...payload, structureId: a}), {statusCode: 403});
    const missing = request(); missing.user.sid = missing.access.structureId = null;
    await assert.rejects(validateQuoteDraft(missing, {...payload, structureId: undefined}), {statusCode: 422});
});

it('denies quote patient lookup when patient visibility excludes the selected site', async t => {
    const req = request();
    t.mock.method(Patient, 'schema', (() => ({findOne: async ({where}: any) => {
        assert.match(where[Op.and][1].id[Op.in].val, /visibleStructureIds/);
        return null;
    }})) as any);
    await assert.rejects(accessibleQuotePatient(req, patientId), {statusCode: 404});
});
