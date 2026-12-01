import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {sequelize} from '../../../config/database.js';
import Patient from '../../patients/models/patient.model.js';
import Observation from '../../measurements/models/observation.model.js';
import ImportProfile from '../../measurements/models/catalog/importProfile.model.js';
import MetricDefinition from '../../measurements/models/catalog/metricDefinition.model.js';
import {preview,importCsv,csvPreviewFingerprint} from '../../measurements/controllers/import.controller.js';
import {prepareObservationRows} from '../../measurements/services/observation.service.js';
const patientId=randomUUID(),userId=randomUUID(),structureId=randomUUID();
const row=(values:any)=>({...values,get:(key:string)=>values[key]});
function fixture(t:any){
 const saved:any[]=[];const state={visible:true,mapping:{patientColumn:'Patient',dateColumn:'Date',rules:[{metricCode:'FORCE',valueColumn:'Force',fromUnit:'N',side:{column:'Side'},aggregation:'RAW'}]}};
 t.mock.method(sequelize,'transaction',async(work:any)=>work({LOCK:{SHARE:'SHARE',UPDATE:'UPDATE'}}));t.mock.method(sequelize,'query',async()=>[[]]);
 t.mock.method(Patient,'schema',()=>({findOne:async()=>state.visible?row({id:patientId}):null}));
 t.mock.method(ImportProfile,'findOne',async()=>row({name:'Profilo pubblicato',definition:state.mapping}));
 t.mock.method(MetricDefinition,'findAll',async()=>[row({code:'FORCE',unit:'N',higherIsBetter:true})]);
 t.mock.method(Observation,'schema',()=>({findAll:async()=>saved,bulkCreate:async(values:any[])=>{const rows=values.map(value=>row({id:randomUUID(),...value}));saved.push(...rows);return rows;}}));
 const req:any={tenantSchema:'rehablo_11111111111141118111111111111111',user:{id:userId,tid:userId,sid:structureId,actor:'staff',tenants:[{id:userId}]},access:{scope:'own',userId,structureId},body:{sourceId:'custom',patientId,csv:'Patient,Date,Force,Side\nExample,2026-01-02T00:00:00.000Z,0,LEFT\nExample,2026-01-02T00:00:00.000Z,2,RIGHT'}};
 return {req,saved,state};
}
function run(handler:any,req:any):Promise<any>{return new Promise((resolve,reject)=>{const res:any={status(code:number){this.code=code;return this;},json(body:any){resolve({...body,httpStatus:this.code});return this;}};handler(req,res,reject);});}
test('CSV preview and actual ingestion share canonical rows, preserve zero and preview performs no write',async t=>{
 const f=fixture(t);const response=await run(preview,f.req);assert.equal(response.httpStatus,200);assert.equal(response.data.rowCount,2);assert.equal(response.data.observations.length,2);assert.equal(response.data.observations[0].value,0);assert.equal(response.data.observations[0].unit,'N');assert.equal(response.data.observations[0].provenance,'IMPORT');assert.equal(f.saved.length,0);
 f.req.body.previewFingerprint=response.data.previewFingerprint;f.req.body.operationId=randomUUID();const imported=await run(importCsv,f.req);assert.equal(imported.data.imported,2);
 for(let i=0;i<2;i++)for(const key of ['metricCode','value','unit','side','aggregation','provenance'])assert.deepEqual(f.saved[i][key],response.data.observations[i][key]);
 const retry=await run(importCsv,f.req);assert.equal(retry.data.replayed,true);assert.equal(f.saved.length,2);
});
test('changed CSV or mapping rejects reviewed import while ordinary import remains available',async t=>{
 const f=fixture(t);const response=await run(preview,f.req);f.req.body.previewFingerprint=response.data.previewFingerprint;f.req.body.csv+='\nExample,2026-01-02T00:00:00.000Z,3,LEFT';
 await assert.rejects(run(importCsv,f.req),(e:any)=>e.statusCode===409);assert.equal(f.saved.length,0);delete f.req.body.previewFingerprint;const normal=await run(importCsv,f.req);assert.equal(normal.httpStatus,201);
 t.mock.restoreAll();const second=fixture(t);const before=await run(preview,second.req);second.req.body.previewFingerprint=before.data.previewFingerprint;second.state.mapping.rules[0].aggregation='BEST';await assert.rejects(run(importCsv,second.req),(e:any)=>e.statusCode===409);assert.equal(second.saved.length,0);
});
test('CSV preview enforces patient visibility and reports invalid units through the same normalizer',async t=>{
 const f=fixture(t);f.state.visible=false;await assert.rejects(run(preview,f.req),(e:any)=>e.statusCode===404);assert.equal(f.saved.length,0);
 const invalid:any={patientId,metricCode:'FORCE',value:0,unit:'kg',provenance:'IMPORT'};const result=prepareObservationRows([invalid],{tenantId:userId,operatorId:userId},{FORCE:{unit:'N',higherIsBetter:true}});assert.equal(result.toCreate.length,0);assert.equal(result.skipped.length,1);
});
test('preview fingerprints are stable across dictionary order and allow attaching the original after preview',()=>{
 const first=csvPreviewFingerprint({csv:'x',patientId,sourceId:'x'}, {rules:[]},{A:{unit:'N',higherIsBetter:true},B:{unit:'m',higherIsBetter:false}});
 const second=csvPreviewFingerprint({csv:'x',patientId,sourceId:'x',rawFileId:randomUUID()}, {rules:[]},{B:{higherIsBetter:false,unit:'m'},A:{higherIsBetter:true,unit:'N'}});assert.equal(first,second);
});
