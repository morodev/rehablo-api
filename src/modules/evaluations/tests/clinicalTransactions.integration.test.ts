import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, after, test, type TestContext } from 'node:test';
import type { RequestHandler } from 'express';

// Validate the isolated database BEFORE importing anything that initializes Sequelize.
const { requireActivitiesTestDatabase } = await import('../../../../scripts/activities-test-database.mjs');
const target = requireActivitiesTestDatabase(process.env);
process.env.DATABASE_URL = target.databaseUrl;
process.env.NODE_ENV = 'test';
process.env.DB_SSL = 'false';
process.env.JWT_SECRET ??= randomUUID();
const { sequelize } = await import('../../../config/database.js');
(sequelize as any).options.logging = false;
const auth = await import('../../auth/models/index.js');
const hb = await import('../../human-body/models/index.js');
const protocols = await import('../../protocols/models/index.js');
const catalog = await import('../../protocols/models/catalog/index.js');
const { default: Patient } = await import('../../patients/models/patient.model.js');
const questionnaire = await import('../../human-body/controllers/questionnaire.controller.js');
const { assignProtocol } = await import('../../protocols/controllers/protocolInstance.controller.js');
const { saveProtocolTemplate } = await import('../../protocols/controllers/protocolTemplate.controller.js');
const { advanceProtocolPhase } = await import('../../protocols/controllers/protocolPhaseInstance.controller.js');
const { deletePatient } = await import('../../patients/controllers/patient.controller.js');
const { updateStructureForTenant } = await import('../../auth/controllers/structure.controller.js');

const tenantId = randomUUID(), userId = randomUUID(), structureId = randomUUID();
const schema = 'rehablo_' + tenantId.replaceAll('-', '');
const publicTemplates: string[] = [], publicExercises: string[] = [];
let verified = false, createdSchema = false;
before(async () => {
    await sequelize.authenticate();
    const [rows] = await sequelize.query('SELECT current_database() AS name');
    assert.equal((rows[0] as any).name, target.databaseName);
    verified = true;
    auth.registerAuthAssociations();
    hb.registerHumanBodyAssociations();
    catalog.registerProtocolCatalogAssociations();
    protocols.registerProtocolAssociations();
    // Only the required fixture models; never server bootstrap, alter or force.
    for (const model of [auth.Tenant, auth.User, auth.UserEmail, auth.Structure, auth.StructureAvailability,
        auth.PatientPortalAccess, catalog.Exercise, catalog.ProtocolTemplate, catalog.ProtocolPhaseTemplate,
        catalog.ProtocolTemplateExercise]) await model.sync({ force: false, alter: false });
    assert.match(schema, /^rehablo_[a-f0-9]{32}$/);
    await sequelize.query('CREATE SCHEMA "' + schema + '"');
    createdSchema = true;
    for (const model of [Patient, hb.HumanBodyQuestionnaire, hb.HumanBodyQuestion, hb.HumanBodyAnswer,
        protocols.ProtocolInstance, protocols.ProtocolPhaseInstance, protocols.ProtocolExerciseLog]) {
        await (model as any).schema(schema).sync({ force: false, alter: false });
    }
    await auth.Tenant.create({ id: tenantId, businessName: tenantId, license: 'fixture', idStripe: tenantId,
        maxUserQuantity: 1, maxStructureQuantity: 1 });
    await auth.User.create({ id: userId, email: userId + '@example.invalid', password: 'fixture', isActive: true });
    await auth.Structure.create({ id: structureId, tenantId, name: 'Original structure' });
});

after(async () => {
    try {
        if (!verified) return;
        if (createdSchema) await sequelize.query('DROP SCHEMA "' + schema + '" CASCADE');
        if (publicTemplates.length) await catalog.ProtocolTemplate.destroy({ where: { id: publicTemplates } });
        if (publicExercises.length) await catalog.Exercise.destroy({ where: { id: publicExercises } });
        await auth.PatientPortalAccess.destroy({ where: { tenantId } });
        await auth.StructureAvailability.destroy({ where: { structureId } });
        await auth.Structure.destroy({ where: { id: structureId } });
        await auth.UserEmail.destroy({ where: { userId } });
        await auth.User.destroy({ where: { id: userId } });
        await auth.Tenant.destroy({ where: { id: tenantId } });
    } finally { await sequelize.close(); }
});

function invoke(handler: RequestHandler, body: any = {}, params: any = {}, extra: any = {}): Promise<{ status: number; body: any }> {
    return new Promise((resolve, reject) => {
        let status = 200;
        const res: any = { status(value: number) { status = value; return res; },
            json(value: any) { resolve({ status, body: value }); return res; } };
        handler({ tenantSchema: schema, body, params, query: {}, user: { id: userId, sub: userId,
            tid: tenantId, tenants: [{ id: tenantId }] }, access: { scope: 'tenant', userId, structureId },
            ...extra } as any, res, reject);
    });
}

async function snapshot(models: any[], publicModels: any[] = []) {
    return JSON.stringify(await Promise.all([
        ...models.map(model => model.schema(schema).findAll({ raw: true, order: [['id', 'ASC']] })),
        ...publicModels.map(model => model.findAll({ raw: true, order: [['id', 'ASC']] }))
    ]));
}

/** Execute the real write, then fail: only an actual DB rollback can restore the snapshot. */
function failAfter(t: TestContext, model: any, method: string, occurrence = 1) {
    const original = model[method];
    let writes = 0;
    const mocked = t.mock.method(model, method, async function (this: any, ...args: any[]) {
        const result = await original.apply(this, args);
        if (++writes === occurrence) throw new Error('injected after write');
        return result;
    });
    return mocked;
}

async function patientFixture() {
    return Patient.schema(schema).create({ tenantId, userId, structureId, name: 'Synthetic patient' } as any);
}
async function questionnaireFixture() {
    const parent = await hb.HumanBodyQuestionnaire.schema(schema).create({ title: 'Fixture' } as any);
    const question = await hb.HumanBodyQuestion.schema(schema).create({
        humanBodyQuestionnaireId: parent.id, text: 'Question', type: 'single' } as any);
    const answer = await hb.HumanBodyAnswer.schema(schema).create({
        humanBodyQuestionId: question.id, text: 'Answer', isCorrect: true } as any);
    return { parent, question, answer };
}
test('questionnaire definition creation rolls back its complete tree', async t => {
    const models = [hb.HumanBodyQuestionnaire, hb.HumanBodyQuestion, hb.HumanBodyAnswer];
    const before = await snapshot(models);
    failAfter(t, hb.HumanBodyAnswer, 'bulkCreate', 2);
    await assert.rejects(invoke(questionnaire.saveQuestionnaire, { title: 'New questionnaire',
        questionnaires: [{ text: 'First', type: 'single', answers: [] }, { text: 'Second', type: 'single', answers: [] }] }),
    /injected after write/);
    assert.equal(await snapshot(models), before);
});

test('questionnaire definition update restores existing title, question and answer on failure', async t => {
    const { parent, question, answer } = await questionnaireFixture();
    const models = [hb.HumanBodyQuestionnaire, hb.HumanBodyQuestion, hb.HumanBodyAnswer], before = await snapshot(models);
    failAfter(t, hb.HumanBodyAnswer.prototype, 'update');
    await assert.rejects(invoke(questionnaire.updateQuestionnaireById, { title: 'Changed', questionnaires: [{
        id: question.id, text: 'Changed question', type: 'single', answers: [{ id: answer.id, text: 'Changed answer' }] }]
    }, { questionnaireId: parent.id }), /injected after write/);
    assert.equal(await snapshot(models), before);
});

test('questionnaire definition deletion restores all children on failure', async t => {
    const { parent } = await questionnaireFixture();
    const models = [hb.HumanBodyQuestionnaire, hb.HumanBodyQuestion, hb.HumanBodyAnswer], before = await snapshot(models);
    failAfter(t, hb.HumanBodyQuestion, 'destroy');
    await assert.rejects(invoke(questionnaire.deleteQuestionnaireById, {}, { questionnaireId: parent.id }), /injected after write/);
    assert.equal(await snapshot(models), before);
});

async function protocolFixture() {
    const template = await catalog.ProtocolTemplate.create({ name: 'Fixture ' + randomUUID() } as any);
    publicTemplates.push(template.id);
    const first = await catalog.ProtocolPhaseTemplate.create({ protocolTemplateId: template.id, name: 'First', order: 0 } as any);
    const second = await catalog.ProtocolPhaseTemplate.create({ protocolTemplateId: template.id, name: 'Second', order: 1 } as any);
    return { template, first, second };
}

test('protocol template failure rolls back template, phases and exercise prescriptions', async t => {
    const exercise = await catalog.Exercise.create({ name: 'Fixture ' + randomUUID() });
    publicExercises.push(exercise.id);
    const models = [catalog.ProtocolTemplate, catalog.ProtocolPhaseTemplate, catalog.ProtocolTemplateExercise];
    const before = await snapshot([], models);
    failAfter(t, catalog.ProtocolTemplateExercise, 'create', 2);
    await assert.rejects(invoke(saveProtocolTemplate, { name: 'Failed fixture', phases: [
        { name: 'First', exercises: [{ exerciseId: exercise.id }] }, { name: 'Second', exercises: [{ exerciseId: exercise.id }] }
    ] }), /injected after write/);
    assert.equal(await snapshot([], models), before);
});

test('protocol assignment failure rolls back every phase and its parent', async t => {
    const patient = await patientFixture(), { template } = await protocolFixture();
    const models = [protocols.ProtocolInstance, protocols.ProtocolPhaseInstance], before = await snapshot(models);
    failAfter(t, protocols.ProtocolPhaseInstance, 'create', 2);
    await assert.rejects(invoke(assignProtocol, { patientId: patient.id, protocolTemplateId: template.id }), /injected after write/);
    assert.equal(await snapshot(models), before);
});

test('phase advance rollback preserves current and next phase, then success advances both', async t => {
    const patient = await patientFixture(), { template, first, second } = await protocolFixture();
    const result = await invoke(assignProtocol, { patientId: patient.id, protocolTemplateId: template.id });
    assert.equal(result.status, 201);
    const phases = await protocols.ProtocolPhaseInstance.schema(schema).findAll({
        where: { protocolInstanceId: result.body.data.id } });
    const current = phases.find(phase => phase.protocolPhaseTemplateId === first.id)!;
    const next = phases.find(phase => phase.protocolPhaseTemplateId === second.id)!;
    assert.equal(current.status, 'IN_PROGRESS'); assert.equal(next.status, 'PENDING');
    const before = await snapshot([protocols.ProtocolPhaseInstance]);
    const mocked = failAfter(t, protocols.ProtocolPhaseInstance.prototype, 'update', 2);
    await assert.rejects(invoke(advanceProtocolPhase, { progressionNotes: 'done' },
        { protocolPhaseInstanceId: current.id }), /injected after write/);
    assert.equal(await snapshot([protocols.ProtocolPhaseInstance]), before);
    mocked.mock.restore();
    assert.equal((await invoke(advanceProtocolPhase, { progressionNotes: 'done' },
        { protocolPhaseInstanceId: current.id })).status, 200);
    await current.reload(); await next.reload();
    assert.equal(current.status, 'COMPLETED'); assert.equal(next.status, 'IN_PROGRESS');
});

test('patient archive rolls back both tenant and public changes on portal failure', async t => {
    const patient = await patientFixture();
    const access = await auth.PatientPortalAccess.create({ tenantId, patientId: patient.id, userId, status: 'ACTIVE' });
    const before = await snapshot([Patient], [auth.PatientPortalAccess]);
    failAfter(t, auth.PatientPortalAccess, 'update');
    await assert.rejects(invoke(deletePatient, {}, { patientId: patient.id }), /injected after write/);
    assert.equal(await snapshot([Patient], [auth.PatientPortalAccess]), before);
    await access.reload(); assert.equal(access.status, 'ACTIVE');
});

test('patient archive changes only ACTIVE portal links, preserves REVOKED and handles absent links', async () => {
    for (const status of ['ACTIVE', 'REVOKED', null] as const) {
        const patient = await patientFixture();
        const access = status ? await auth.PatientPortalAccess.create({ tenantId, patientId: patient.id,
            userId, status, ...(status === 'REVOKED' ? { revokedAt: new Date(), revokedByUserId: userId } : {}) }) : null;
        assert.equal((await invoke(deletePatient, {}, { patientId: patient.id })).status, 200);
        await patient.reload(); assert.ok(patient.archivedAt);
        if (access) {
            await access.reload();
            assert.equal(access.status, status === 'ACTIVE' ? 'HISTORICAL' : 'REVOKED');
            if (status === 'ACTIVE') assert.equal(access.historicalAt?.getTime(), patient.archivedAt?.getTime());
            else assert.ok(access.revokedAt);
        }
    }
});

test('structure update rolls back both profile and availability edits after a later insert fails', async t => {
    const availability = await auth.StructureAvailability.create({ structureId, day: 1, enabled: true, open: '08:00', close: '18:00' });
    const before = await snapshot([], [auth.Structure, auth.StructureAvailability]);
    failAfter(t, auth.StructureAvailability, 'create');
    await assert.rejects(invoke(updateStructureForTenant, { premise: { name: 'Changed structure',
        premiseAvailabilities: [{ id: availability.id, day: 1, enabled: false },
            { day: 2, enabled: true, open: '08:00', close: '18:00' }] } }, { structureId }), /injected after write/);
    assert.equal(await snapshot([], [auth.Structure, auth.StructureAvailability]), before);
});

test('structure availability update remains incremental, including an empty array', async () => {
    const count = await auth.StructureAvailability.count({ where: { structureId } });
    const result = await invoke(updateStructureForTenant, { premise: { name: 'Committed structure',
        premiseAvailabilities: [] } }, { structureId });
    assert.equal(result.status, 200);
    assert.equal(result.body.data.name, 'Committed structure');
    assert.equal(await auth.StructureAvailability.count({ where: { structureId } }), count);
});

test('questionnaire definitions preserve default answer and incremental updates, then delete their tree', async () => {
    const created = await invoke(questionnaire.saveQuestionnaire, { title: 'Compatible', questionnaires: [
        { text: 'Original', type: 'single', answers: [] }, { text: 'Retained', type: 'single', answers: [{ text: 'Yes', isCorrect: true }] }
    ] });
    assert.equal(created.status, 201);
    const id = created.body.data.id;
    const originalQuestions = await hb.HumanBodyQuestion.schema(schema).findAll({ where: { humanBodyQuestionnaireId: id } });
    assert.equal(originalQuestions.length, 2);
    const original = originalQuestions.find(row => row.text === 'Original')!;
    const defaultAnswer = (await hb.HumanBodyAnswer.schema(schema).findOne({ where: { humanBodyQuestionId: original.id } }))!;
    assert.equal(defaultAnswer.text, '');
    assert.equal(defaultAnswer.isCorrect, false);
    assert.equal((await invoke(questionnaire.updateQuestionnaireById, { questionnaire: {
        title: 'Updated', questionnaires: [{ id: original.id, text: 'Edited', type: 'single', answers: [
            { id: defaultAnswer.id, text: 'Updated default', isCorrect: true }, { text: 'Additional', isCorrect: false }
        ] }]
    } }, { questionnaireId: id })).status, 200);
    assert.equal(await hb.HumanBodyQuestion.schema(schema).count({ where: { humanBodyQuestionnaireId: id } }), 2);
    assert.equal(await hb.HumanBodyAnswer.schema(schema).count({ where: { humanBodyQuestionId: original.id } }), 2);
    assert.equal((await invoke(questionnaire.deleteQuestionnaireById, {}, { questionnaireId: id })).status, 200);
    assert.equal(await hb.HumanBodyQuestionnaire.schema(schema).findByPk(id), null);
    assert.equal(await hb.HumanBodyQuestion.schema(schema).count({ where: { humanBodyQuestionnaireId: id } }), 0);
    assert.equal(await hb.HumanBodyAnswer.schema(schema).count({ where: { humanBodyQuestionId: originalQuestions.map(row => row.id) } }), 0);
});

test('protocol template success preserves explicit and default phase/exercise ordering', async () => {
    const exercise = await catalog.Exercise.create({ name: 'Fixture ' + randomUUID() });
    publicExercises.push(exercise.id);
    const result = await invoke(saveProtocolTemplate, { name: 'Committed ' + randomUUID(), phases: [
        { name: 'First', exercises: [{ exerciseId: exercise.id, sets: 2 }] },
        { name: 'Second', order: 5, exercises: [{ exerciseId: exercise.id, order: 4 }] }
    ] });
    assert.equal(result.status, 201);
    publicTemplates.push(result.body.data.id);
    const phases = await catalog.ProtocolPhaseTemplate.findAll({ where: { protocolTemplateId: result.body.data.id }, order: [['order', 'ASC']] });
    assert.deepEqual(phases.map(row => row.order), [0, 5]);
    const prescriptions = await catalog.ProtocolTemplateExercise.findAll({
        where: { protocolPhaseTemplateId: phases.map(row => row.id) }, order: [['order', 'ASC']] });
    assert.deepEqual(prescriptions.map(row => row.order), [0, 4]);
    assert.equal(prescriptions[0].sets, 2);
});

test('missing aggregate roots still return 404 without side effects', async () => {
    const before = await snapshot([Patient, protocols.ProtocolInstance], [auth.Structure]);
    assert.equal((await invoke(deletePatient, {}, { patientId: randomUUID() })).status, 404);
    assert.equal((await invoke(questionnaire.updateQuestionnaireById, { title: 'Missing' }, { questionnaireId: randomUUID() })).status, 404);
    assert.equal((await invoke(questionnaire.deleteQuestionnaireById, {}, { questionnaireId: randomUUID() })).status, 404);
    assert.equal((await invoke(updateStructureForTenant, { premise: { name: 'Missing' } }, { structureId: randomUUID() })).status, 404);
    assert.equal((await invoke(assignProtocol, { patientId: randomUUID(), protocolTemplateId: randomUUID() })).status, 404);
    assert.equal(await snapshot([Patient, protocols.ProtocolInstance], [auth.Structure]), before);
});
