import assert from 'node:assert/strict';
import { test } from 'node:test';
import Evaluation from '../models/evaluation.model.js';
import HumanBodyPoint from '../../human-body/models/humanBodyPoint.model.js';
import { assertEvaluationEditable } from '../services/evaluationGuard.js';
import { resolveHumanBodyPointId } from '../../human-body/controllers/humanBodyPoint.helper.js';

const transaction = { LOCK: { SHARE: 'SHARE', UPDATE: 'UPDATE' } } as any;

test('point helper propagates the caller transaction to lookup and creation', async t => {
    const options: any[] = [];
    t.mock.method(HumanBodyPoint, 'schema', (() => ({
        findOne: async (value: any) => { options.push(value); return { get: (key:string) => key==='id'?'existing':null }; },
        create: async (_value: any, option: any) => { options.push(option); return { get: () => 'created' }; }
    })) as any);
    assert.equal(await resolveHumanBodyPointId('fixture', { humanBodyPointId: 'existing' }, 'actor', transaction), 'existing');
    assert.equal(await resolveHumanBodyPointId('fixture', { pointToCreate: {} }, 'actor', transaction), 'created');
    assert.ok(options.every(option => option.transaction === transaction));
});

test('evaluation guard locks the editable source for the caller transaction and keeps legacy behavior', async t => {
    let options: any;
    let lookups = 0;
    t.mock.method(Evaluation, 'schema', (() => ({
        findByPk: async (_id: string, option: any) => {
            lookups++; options = option;
            return { get: (key: string) => ({ status: 'DRAFT', createdAt: new Date(), userId: 'actor' })[key] };
        }
    })) as any);
    await assertEvaluationEditable('fixture', null, 'actor', transaction);
    assert.equal(lookups, 0);
    await assertEvaluationEditable('fixture', 'evaluation', 'actor', transaction);
    assert.equal(options.transaction, transaction);
    assert.equal(options.lock, 'SHARE');
    await assert.rejects(assertEvaluationEditable('fixture', 'evaluation', 'other', transaction),
        (error: any) => error.statusCode === 404);
});
