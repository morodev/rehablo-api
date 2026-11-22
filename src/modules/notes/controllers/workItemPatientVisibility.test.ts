import assert from 'node:assert/strict';
import {it, type TestContext} from 'node:test';
import {Op} from 'sequelize';
import {sequelize} from '../../../config/database.js';
import {StructureUser, TenantUser, User} from '../../auth/models/index.js';
import Patient from '../../patients/models/patient.model.js';
import Note from '../models/note.model.js';
import NoteAssignment from '../models/noteAssignment.model.js';
import NoteImage from '../models/noteImage.model.js';
import {getNoteImageContent} from './noteImage.controller.js';
import {localStorageAdapter} from '../../measurements/storage/localStorageAdapter.js';
import Reminder from '../models/reminder.model.js';
import ReminderAssignment from '../models/reminderAssignment.model.js';
import {createNote, getNoteById, getNotes, updateNote} from './workItemNote.controller.js';
import {createReminder, getReminderById} from './workItemReminder.controller.js';

const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;
const siteA = id(1), siteB = id(2), actor = id(3), colleague = id(4), patientId = id(5), tenantId = id(6);
function matches(row: any, where: any, patients: any[] = []): boolean {
    return Reflect.ownKeys(where ?? {}).every(key => {
        const value = where[key];
        if (key === Op.and) return value.every((part: any) => matches(row, part, patients));
        if (key === Op.or) return value.some((part: any) => matches(row, part, patients));
        if (value?.[Op.in]?.val) {
            const selected = /ARRAY\['([^']+)'\]/.exec(value[Op.in].val)?.[1];
            return patients.some(patient => patient.id === row[key] && selected &&
                (patient.visibleStructureIds === null || patient.visibleStructureIds?.includes(selected)));
        }
        if (value?.[Op.in]) return value[Op.in].includes(row[key]);
        if (value?.[Op.notIn]) return !value[Op.notIn].includes(row[key]);
        if (value?.[Op.contains]) return Array.isArray(row[key]) && value[Op.contains].every((id: string) => row[key].includes(id));
        if (value && Op.ne in Object(value)) return row[key] !== value[Op.ne];
        return row[key] === value;
    });
}
function fixture(t: TestContext, selected = siteB) {
    const patient: any = {id: patientId, structureId: siteA, visibleStructureIds: null, archivedAt: null};
    const notes: any[] = [{id: id(10), structureId: siteA, createdByUserId: actor, ownerUserId: actor, patientId,
        title: 'Original note', type: 'INTERNAL', archived: false}];
    const reminders: any[] = [], noteAssignments: any[] = [{noteId: id(10), userId: actor}], reminderAssignments: any[] = [];
    const images: any[] = [{id: id(11), noteId: id(10), structureId: siteA, ownerUserId: actor, storagePath: 'fixture', originalName: 'note.png', mimeType: 'image/png'}];
    let sequence = 20;
    const staff = {role: 'THERAPIST'};
    function record(row: any): any {return {...row, get: (key: unknown) => typeof key === 'string' ? row[key] : {...row},
        update: async (changes: any) => {Object.assign(row, changes); return record(row);}};}
    function repository(rows: any[]) {return {
        findOne: async ({where}: any) => {const row = rows.find(row => matches(row, where, [patient])); return row ? record(row) : null;},
        findAll: async ({where, raw}: any = {}) => rows.filter(row => matches(row, where, [patient])).map(row => raw ? {...row} : record(row)),
        create: async (values: any) => {const row = {id: id(++sequence), ...values}; rows.push(row); return record(row);},
        destroy: async ({where}: any) => {for (let i = rows.length - 1; i >= 0; i--) if (matches(rows[i], where)) rows.splice(i, 1);},
        bulkCreate: async (values: any[]) => {rows.push(...values);}
    };}
    for (const [model, rows] of [[Patient, [patient]], [Note, notes], [Reminder, reminders],
        [NoteAssignment, noteAssignments], [ReminderAssignment, reminderAssignments], [NoteImage, images]] as const) {
        t.mock.method(model, 'schema', (() => repository(rows as any[])) as any);
    }
    t.mock.method(StructureUser, 'findAll', (async () => [{userId: actor, structureId: selected, role: staff.role},
        {userId: colleague, structureId: selected, role: 'THERAPIST'}]) as any);
    t.mock.method(TenantUser, 'findAll', (async () => [{userId: actor, role: 'THERAPIST'}, {userId: colleague, role: 'THERAPIST'}]) as any);
    t.mock.method(User, 'findAll', (async ({where}: any) => [{id: actor, name: 'Actor'}, {id: colleague, name: 'Colleague'}]
        .filter(user => !where?.id?.[Op.in] || where.id[Op.in].includes(user.id))) as any);
    const imageRead = t.mock.method(localStorageAdapter, 'read', async () => Buffer.from('synthetic-image'));
    t.mock.method(sequelize, 'transaction', (async (work: any) => work({LOCK: {UPDATE: 'UPDATE'}})) as any);
    const req: any = {tenantSchema: 'rehablo_' + 'a'.repeat(32), params: {noteId: notes[0].id}, query: {}, body: {},
        user: {sub: actor, tid: tenantId, sid: selected, perms: ['note:create:own', 'note:update:own', 'reminder:create:own', 'reminder:update:own']},
        access: {scope: 'own', userId: actor, structureId: selected, resource: 'note', action: 'create'}};
    const run = (handler: any, body: any = {}, params: any = req.params) => new Promise<any>((resolve, reject) => {
        let status = 200; const res: any = {status(value: number) {status = value; return res;}, setHeader() {},
            send(buffer: Buffer) {resolve({status, buffer}); return res;},
            json(payload: any) {resolve({status, payload}); return res;}};
        handler({...req, body, params}, res, reject);
    });
    return {patient, notes, reminders, noteAssignments, req, run, staff, images, imageRead};
}

it('[cross-site] refuses reading a note from another selected site even when its creator matches', async t => {
    const f = fixture(t);
    assert.equal((await f.run(getNoteById)).status, 404);
});

it('[cross-site] refuses updating another-site note and never moves it implicitly', async t => {
    const f = fixture(t);
    assert.equal((await f.run(updateNote, {title: 'Moved'})).status, 404);
    assert.equal(f.notes[0].structureId, siteA);
    assert.equal(f.notes[0].title, 'Original note');
});

it('retains same-site creator and assignee rights without allowing unrelated colleagues', async t => {
    const f = fixture(t, siteA);
    assert.equal((await f.run(getNoteById)).status, 200);
    assert.equal((await f.run(updateNote, {title: 'Renamed'})).status, 200);
    assert.equal(f.notes[0].title, 'Renamed');
    f.notes[0].createdByUserId = colleague;
    f.noteAssignments.length = 0;
    assert.equal((await f.run(getNoteById)).status, 404);
    f.noteAssignments.push({noteId: f.notes[0].id, userId: actor});
    assert.equal((await f.run(updateNote, {title: 'Collaborated'})).status, 200);
    f.notes[0].type = 'CLINICAL';
    assert.equal((await f.run(updateNote, {title: 'Denied'})).status, 403);
});

it('reads shared patient clinical notes only with the original clinical ACL and retains origin on an authorized edit', async t => {
    const f = fixture(t); f.notes[0].type = 'CLINICAL';
    assert.equal((await f.run(getNoteById)).status, 200);
    assert.equal((await f.run(getNotes)).payload.data.length, 1);
    assert.equal((await f.run(updateNote, {title: 'Clinical progress'})).status, 200);
    assert.equal(f.notes[0].structureId, siteA);
    f.notes[0].createdByUserId = colleague; f.noteAssignments.length = 0;
    assert.equal((await f.run(getNoteById)).status, 404);
    f.notes[0].createdByUserId = actor; f.patient.visibleStructureIds = [siteA];
    assert.equal((await f.run(getNoteById)).status, 404);
    assert.deepEqual((await f.run(getNotes)).payload.data, []);
    f.patient.visibleStructureIds = null; f.staff.role = 'SECRETARY';
    assert.equal((await f.run(getNoteById)).status, 404);
    assert.deepEqual((await f.run(getNotes)).payload.data, []);
});

it('keeps clinical notes without a patient in their own site', async t => {
    const f = fixture(t); f.notes[0].type = 'CLINICAL'; f.notes[0].patientId = null;
    assert.equal((await f.run(getNoteById)).status, 404);
    assert.deepEqual((await f.run(getNotes)).payload.data, []);
});

it('reads an image of a shared clinical note only while patient visibility, clinical role and note ACL allow it', async t => {
    const f = fixture(t); f.notes[0].type = 'CLINICAL';
    const params = {imageId: f.images[0].id};
    assert.equal((await f.run(getNoteImageContent, {}, params)).status, 200);
    assert.equal(f.imageRead.mock.callCount(), 1);
    f.patient.visibleStructureIds = [siteA];
    assert.equal((await f.run(getNoteImageContent, {}, params)).status, 404);
    f.patient.visibleStructureIds = null; f.staff.role = 'SECRETARY';
    assert.equal((await f.run(getNoteImageContent, {}, params)).status, 404);
    f.staff.role = 'THERAPIST'; f.notes[0].createdByUserId = colleague; f.noteAssignments.length = 0;
    assert.equal((await f.run(getNoteImageContent, {}, params)).status, 404);
    assert.equal(f.imageRead.mock.callCount(), 1);
});

it('keeps operational note images and unattached uploads private to their site and owner', async t => {
    const f = fixture(t), params = {imageId: f.images[0].id};
    assert.equal((await f.run(getNoteImageContent, {}, params)).status, 404);
    f.images[0].noteId = null;
    assert.equal((await f.run(getNoteImageContent, {}, params)).status, 404);
    f.images[0].structureId = siteB;
    assert.equal((await f.run(getNoteImageContent, {}, params)).status, 200);
    f.images[0].ownerUserId = colleague;
    assert.equal((await f.run(getNoteImageContent, {}, params)).status, 404);
    assert.equal(f.imageRead.mock.callCount(), 1);
});

for (const type of ['ADMIN', 'INTERNAL', 'CLINICAL']) {
    it(`creates a ${type} note for a shared patient in the selected site without moving old notes`, async t => {
        const f = fixture(t);
        const result = await f.run(createNote, {type, title: 'Shared patient', patientId, assignedUserIds: [actor]});
        assert.equal(result.status, 201);
        assert.equal(f.notes[1].structureId, siteB);
        assert.equal(f.notes[0].structureId, siteA);
        f.patient.visibleStructureIds = [siteA];
        assert.equal((await f.run(createNote, {type, title: 'Restricted', patientId})).status, 404);
    });
}

it('creates a reminder for a shared patient only in the selected site and retains reminder detail isolation', async t => {
    const f = fixture(t);
    assert.equal((await f.run(createReminder, {title: 'Call', patientId})).status, 201);
    assert.equal(f.reminders[0].structureId, siteB);
    f.req.access.structureId = siteA;
    assert.equal((await f.run(getReminderById, {}, {reminderId: f.reminders[0].id})).status, 404);
    f.req.access.structureId = siteB; f.patient.visibleStructureIds = [siteA];
    assert.equal((await f.run(createReminder, {title: 'Blocked', patientId})).status, 404);
});
