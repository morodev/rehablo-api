import assert from 'node:assert/strict';
import {it} from 'node:test';
import {Op} from 'sequelize';
import {sequelize} from '../../../config/database.js';
import {Structure, StructureUser} from '../../auth/models/index.js';
import Patient from '../models/patient.model.js';
import {findAll, findOne, savePatient, update} from './patient.controller.js';

const siteA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', siteB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const foreign = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', tenant = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function matches(row: any, where: any): boolean {
    if (where?.val === '1=0') return false;
    return Reflect.ownKeys(where ?? {}).every(key => {
        const value = where[key];
        if (key === Op.and) return Array.isArray(value) ? value.every(item => matches(row, item)) : matches(row, value);
        if (key === Op.or) return value.some((item: any) => matches(row, item));
        if (value && typeof value === 'object' && Op.contains in value) {
            return Array.isArray(row[key]) && value[Op.contains].every((id: string) => row[key].includes(id));
        }
        return row[key] === value;
    });
}

function fixture(t: any, site: string | null = siteA, scope = 'structure') {
    const rows: any[] = [
        {id: 'all', structureId: siteA, visibleStructureIds: null, name: 'Shared', archivedAt: null},
        {id: 'a', structureId: siteB, visibleStructureIds: [siteA], name: 'Only A', archivedAt: null},
        {id: 'b', structureId: siteA, visibleStructureIds: [siteB], name: 'Only B', archivedAt: null},
        {id: 'both', structureId: siteA, visibleStructureIds: [siteA, siteB], name: 'Both', archivedAt: null},
        {id: 'archived', structureId: siteA, visibleStructureIds: null, name: 'Archived', archivedAt: new Date()}
    ];
    const wrap = (row: any) => row ? Object.assign(row, {get(key: string) {return this[key];}}) : null;
    let writes = 0;
    const queryLog: any[] = [];
    const model = {
        findAll: async ({where}: any) => {queryLog.push(where); return rows.filter(row => matches(row, where)).map(wrap);},
        findOne: async ({where}: any) => {queryLog.push(where); return wrap(rows.find(row => matches(row, where)));},
        create: async (values: any) => {writes++; const row = {...values, id: 'new', archivedAt: null}; rows.push(row); return wrap(row);},
        update: async (values: any, {where}: any) => {const selected = rows.filter(row => matches(row, where));
            selected.forEach(row => {writes++; Object.assign(row, values);}); return [selected.length];}
    };
    t.mock.method(Patient, 'schema', () => model);
    t.mock.method(Structure, 'findOne', async () => site ? {id: site} : null);
    t.mock.method(StructureUser, 'findOne', async () => site ? {structureId: site} : null);
    t.mock.method(Structure, 'count', async ({where}: any) => {
        assert.equal(where.tenantId, tenant);
        return where.id[Op.in].filter((id: string) => [siteA, siteB].includes(id)).length;
    });
    t.mock.method(sequelize, 'transaction', async (work: any) => work({LOCK: {UPDATE: 'UPDATE'}}));
    const req = {tenantSchema: 'rehablo_' + 'd'.repeat(32), body: {}, params: {patientId: 'all'}, query: {},
        user: {id: 'author', tid: tenant, tenants: [{id: tenant}]},
        access: {resource: 'patient', action: 'update', scope, userId: 'author', structureId: site}};
    return {rows, req, queryLog, writes: () => writes, invoke: (handler: any, body: any = {}, id = 'all') =>
        new Promise<any>((resolve, reject) => {
            let status = 0;
            const res: any = {status(code: number) {status = code; return res;}, json(payload: any) {resolve({status, payload}); return res;}};
            handler({...req, body, params: {patientId: id}}, res, reject);
        })};
}

for (const scope of ['structure', 'tenant']) {
    it(`${scope}: lists shared and selected patients in the current site independently from origin`, async t => {
        const f = fixture(t, siteB, scope);
        const result = await f.invoke(findAll);
        assert.equal(result.status, 200);
        assert.deepEqual(result.payload.data.map((row: any) => row.id), ['all', 'b', 'both']);
        assert.equal((await f.invoke(findOne, {}, 'a')).status, 404);
        assert.equal((await f.invoke(update, {name: 'Denied'}, 'a')).status, 404);
        assert.equal(f.writes(), 0);
    });

    it(`${scope}: a selected site is required even for unrestricted patients`, async t => {
        const f = fixture(t, null, scope);
        assert.deepEqual((await f.invoke(findAll)).payload.data, []);
        assert.equal((await f.invoke(findOne)).status, 404);
        assert.equal((await f.invoke(savePatient, {name: 'New', privacyConsent: true})).status, 400);
    });
}

it('creation defaults to every tenant site and preserves the immutable origin and author', async t => {
    const f = fixture(t);
    const result = await f.invoke(savePatient, {name: 'New', privacyConsent: true, structureId: siteB, userId: 'forged'});
    assert.equal(result.status, 201);
    assert.equal(result.payload.data.visibleStructureIds, null);
    assert.equal(result.payload.data.structureId, siteA);
    assert.equal(result.payload.data.userId, 'author');
});

it('creation accepts several tenant sites and normalizes duplicates', async t => {
    const f = fixture(t);
    const result = await f.invoke(savePatient, {name: 'New', privacyConsent: true, visibleStructureIds: [siteB, siteA.toUpperCase(), siteA]});
    assert.equal(result.status, 201);
    assert.deepEqual(result.payload.data.visibleStructureIds, [siteA, siteB]);
});

it('rejects malformed, empty and foreign-tenant visibility on creation and updates', async t => {
    const f = fixture(t);
    for (const visibleStructureIds of [[], ['invalid'], [foreign], 'ALL', [null]]) {
        await assert.rejects(f.invoke(savePatient, {name: 'New', privacyConsent: true, visibleStructureIds}), {statusCode: 422});
        await assert.rejects(f.invoke(update, {contact: {name: 'Changed'}, visibleStructureIds}), {statusCode: 422});
    }
    assert.equal(f.writes(), 0);
});

it('explicit restriction and reset affect subsequent access without changing origin', async t => {
    const f = fixture(t);
    const restricted = await f.invoke(update, {contact: {name: 'Restricted'}, visibleStructureIds: [siteA, siteB]});
    assert.deepEqual(restricted.payload.data.visibleStructureIds, [siteA, siteB]);
    assert.equal(restricted.payload.data.structureId, siteA);
    const reset = await f.invoke(update, {visibleStructureIds: null});
    assert.equal(reset.payload.data.visibleStructureIds, null);
    assert.equal(reset.payload.data.structureId, siteA);
});

it('omitting the explicit field preserves restrictions even when a stale contact contains null', async t => {
    const f = fixture(t);
    await f.invoke(update, {visibleStructureIds: [siteA]});
    const result = await f.invoke(update, {contact: {name: 'Renamed', visibleStructureIds: null, structureId: siteB}});
    assert.deepEqual(result.payload.data.visibleStructureIds, [siteA]);
    assert.equal(result.payload.data.structureId, siteA);
});

it('allows restricting to another site and returns saved data once before subsequent access is denied', async t => {
    const f = fixture(t);
    const result = await f.invoke(update, {visibleStructureIds: [siteB]});
    assert.equal(result.status, 200);
    assert.deepEqual(result.payload.data.visibleStructureIds, [siteB]);
    assert.equal((await f.invoke(findOne)).status, 404);
    assert.equal((await f.invoke(update, {visibleStructureIds: null})).status, 404);
});
