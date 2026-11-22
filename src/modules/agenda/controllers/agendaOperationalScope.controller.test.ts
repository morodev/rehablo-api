import assert from 'node:assert/strict';
import {it, TestContext} from 'node:test';
import {sequelize} from '../../../config/database.js';
import AgendaEvent from '../models/agendaEvent.model.js';
import AgendaEventException from '../models/agendaEventException.model.js';
import TimeOffRequest from '../models/timeOffRequest.model.js';
import {findAllAgendaEvents, findAgendaEventsByUsers, findAllHolidays, searchAgendaEvents,
    therapistDayDashboard, eventDashboardWithFilter, updateAgendaEvent, deleteAgendaEvent,
    updateRecurringEvent, deleteRecurringEvent, getAllEventExceptions} from './agenda.controller.js';
import {getTimeOffRequests, getTimeOffRequestById} from './timeOff.controller.js';

const id = (n: number) => 'bbbbbbbb-bbbb-4bbb-8bbb-' + String(n).padStart(12, '0');
const site = id(1), otherSite = id(2), operator = id(3), eventId = id(4);
const sql = (where: any) => (sequelize.getQueryInterface().queryGenerator as any).selectQuery('agenda_events', {where});
function run(handler: any, req: any): Promise<{status: number; body: any}> {
    return new Promise(resolve => {
        const res: any = {statusCode: 200, status(code: number) {this.statusCode = code; return this;},
            json(body: any) {resolve({status: this.statusCode, body}); return this;}};
        handler(req, res, (error: any) => resolve({status: error?.statusCode ?? 500, body: error}));
    });
}
function fixture(t: TestContext, scope: string, selectedSite: string | null = site) {
    const reads: any[] = [];
    t.mock.method(AgendaEvent, 'schema', (() => ({
        findAll: async (options: any) => {reads.push(options.where); return [];},
        findOne: async (options: any) => {reads.push(options.where); return null;}
    })) as any);
    t.mock.method(sequelize, 'transaction', (async (fn: any) => fn({LOCK: {UPDATE: 'UPDATE'}})) as any);
    const req: any = {tenantSchema: 'test_scope', user: {sub: operator, sid: selectedSite},
        access: {scope, userId: operator, structureId: selectedSite, resource: 'agenda', action: 'read'},
        body: {id: eventId, event: {recurringEventId: eventId}, mode: 'all'}, params: {timeOffRequestId: eventId},
        query: {id: eventId, start: '2026-11-01', end: '2026-12-01', date: '2026-11-22',
            startDate: '2026-11-01', endDate: '2026-12-01', calendarIds: operator,
            event: JSON.stringify({recurringEventId: eventId}), mode: 'all'}};
    return {req, reads};
}
const reads = {findAllAgendaEvents, findAgendaEventsByUsers, findAllHolidays, searchAgendaEvents,
    therapistDayDashboard, eventDashboardWithFilter};
for (const scope of ['own', 'structure', 'tenant']) {
    for (const [name, handler] of Object.entries(reads)) it(`${name}: ${scope} stays within the selected site`, async t => {
        const f = fixture(t, scope);
        const response = await run(handler, f.req);
        assert.equal(response.status, 200);
        assert.equal(f.reads.length, 1);
        assert.ok(sql(f.reads[0]).includes(`"structureId" = '${site}'`), sql(f.reads[0]));
        if (scope === 'own') assert.ok(sql(f.reads[0]).includes(`"calendarId" = '${operator}'`));
    });
    for (const [name, handler] of Object.entries({updateAgendaEvent, deleteAgendaEvent, updateRecurringEvent, deleteRecurringEvent})) {
        it(`${name}: ${scope} requires the site before loading an event by ID`, async t => {
            const f = fixture(t, scope);
            assert.equal((await run(handler, f.req)).status, 404);
            assert.equal(f.reads.length, 1);
            assert.ok(sql(f.reads[0]).includes(`"structureId" = '${site}'`), sql(f.reads[0]));
            if (scope === 'own') assert.ok(sql(f.reads[0]).includes(`"calendarId" = '${operator}'`));
        });
    }
    it(`absence reads and details: ${scope} use the current site`, async t => {
        const f = fixture(t, scope);
        t.mock.method(TimeOffRequest, 'schema', (() => ({findAll: async ({where}: any) => {f.reads.push(where); return [];},
            findOne: async ({where}: any) => {f.reads.push(where); return null;}})) as any);
        await run(getTimeOffRequests, f.req); await run(getTimeOffRequestById, f.req);
        assert.equal(f.reads.length, 2);
        for (const where of f.reads) assert.ok(sql(where).includes(`"structureId" = '${site}'`), sql(where));
    });
}
it('changing from site A to B changes the OWNER query instead of returning both sites', async t => {
    const f = fixture(t, 'tenant');
    await run(findAllAgendaEvents, f.req);
    f.req.access.structureId = otherSite; f.req.user.sid = otherSite;
    await run(findAllAgendaEvents, f.req);
    assert.ok(sql(f.reads[0]).includes(`"structureId" = '${site}'`));
    assert.ok(sql(f.reads[1]).includes(`"structureId" = '${otherSite}'`));
});
it('a missing selected site fails closed even for tenant-wide permission', async t => {
    const f = fixture(t, 'tenant', null);
    await run(findAllAgendaEvents, f.req);
    assert.match(sql(f.reads[0]), /1\s*=\s*0/);
});
it('recurrence exceptions are restricted to the events visible in the current site', async t => {
    const f = fixture(t, 'tenant');
    const exceptionReads: any[] = [];
    t.mock.method(AgendaEvent, 'schema', (() => ({findAll: async ({where}: any) => {
        f.reads.push(where); return [{id: eventId}];
    }})) as any);
    t.mock.method(AgendaEventException, 'schema', (() => ({findAll: async (options: any) => {
        exceptionReads.push(options?.where); return [];
    }})) as any);
    assert.equal((await run(getAllEventExceptions, f.req)).status, 200);
    assert.equal(f.reads.length, 1);
    assert.ok(sql(f.reads[0]).includes(`"structureId" = '${site}'`));
    assert.ok(sql(exceptionReads[0]).includes(eventId));
});
