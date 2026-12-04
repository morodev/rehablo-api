import assert from 'node:assert/strict';
import { test } from 'node:test';
import Evaluation from '../models/evaluation.model.js';
import HumanBodyPoint from '../../human-body/models/humanBodyPoint.model.js';
import MetricDefinition from '../../measurements/models/catalog/metricDefinition.model.js';
import Observation from '../../measurements/models/observation.model.js';
import { resolveHumanBodyPointId } from '../../human-body/controllers/humanBodyPoint.helper.js';
import { ingestObservations } from '../../measurements/services/observation.service.js';

const transaction = { LOCK: { SHARE: 'SHARE', UPDATE: 'UPDATE' } } as any;
const record = (values: Record<string, unknown>) => ({get: (key: string) => values[key], ...values});
test('point lookup refuses a point belonging to another patient', async t => {
    t.mock.method(HumanBodyPoint, 'schema', (() => ({findOne: async () => record({id:'point',userId:'actor',patientId:'other',evaluationId:null})})) as any);
    await assert.rejects(resolveHumanBodyPointId('fixture', {humanBodyPointId:'point',patientId:'patient'}, 'actor', transaction),
        (error: any) => error.statusCode===400 || error.statusCode===404);
});
test('a point retains its evaluation guard even when the caller omits evaluationId', async t => {
    t.mock.method(HumanBodyPoint, 'schema', (() => ({findOne: async () => record({id:'point',userId:'actor',patientId:'patient',evaluationId:'closed'})})) as any);
    t.mock.method(Evaluation, 'schema', (() => ({findByPk: async () => record({id:'closed',userId:'actor',patientId:'patient',status:'COMPLETED',createdAt:new Date()})})) as any);
    await assert.rejects(resolveHumanBodyPointId('fixture', {humanBodyPointId:'point',patientId:'patient'}, 'actor', transaction),
        (error: any) => error.statusCode===409);
});
test('missing, empty and boolean observations never become a measured zero', async t=>{
    t.mock.method(MetricDefinition,'findAll',(async()=>[record({code:'pain',unit:'score',higherIsBetter:false})]) as any);
    let written: any[]=[];
    t.mock.method(Observation,'schema',(()=>({bulkCreate:async(values:any[])=>{written=values;return values;}})) as any);
    const values=[null,undefined,'',false,0];
    const result=await ingestObservations('fixture',values.map(value=>({patientId:'patient',metricCode:'pain',value,provenance:'MANUAL'})) as any,{tenantId:'tenant',operatorId:'actor'});
    assert.equal(result.skipped.length,4);
    assert.equal(written.length,1);
    assert.equal(written[0].value,0);
});
