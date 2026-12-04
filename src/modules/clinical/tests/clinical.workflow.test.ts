import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Op} from 'sequelize';
import type {Request} from 'express';
import {sequelize} from '../../../config/database.js';
import Tenant from '../../auth/models/tenant.model.js';
import TenantUser from '../../auth/models/tenantUser.model.js';
import StructureUser from '../../auth/models/structureUser.model.js';
import User from '../../auth/models/user.model.js';
import Patient from '../../patients/models/patient.model.js';
import Evaluation from '../../evaluations/models/evaluation.model.js';
import RawFile from '../../measurements/models/rawFile.model.js';
import Observation from '../../measurements/models/observation.model.js';
import {CarePath,CarePathMember,ClinicalRecord,ClinicalOperation,ClinicalAudit,ClinicalPublication,PatientClinicalHistory} from '../models/clinical.model.js';
import {createRecord,updateRecord,recordCommand,withClinicalOperation,getOrCreateEncounter,pathDetail,recordDto,loadClinicalRecord,getProgress,getPatientHistory,savePatientHistory} from '../services/clinical.service.js';
const userId=randomUUID(),patientId=randomUUID(),structureId=randomUUID(),pathId=randomUUID(),evaluationId=randomUUID(),programId=randomUUID(),itemId=randomUUID();
function row(data:any):any{return Object.assign(data,{get(key:any){return typeof key==='string'?this[key]:Object.fromEntries(Object.entries(this).filter(([,v])=>typeof v!=='function'));},async update(values:any){Object.assign(this,values);return this;}});}
function fixture(t:any,options:any={}){
 const req={tenantSchema:'rehablo_11111111111141118111111111111111',user:{id:userId,tid:userId,sid:options.activeSite??structureId,actor:'staff',role:'THERAPIST'}} as Request;
 const transaction={LOCK:{SHARE:'SHARE',UPDATE:'UPDATE'}};
 const path=row({id:pathId,patientId,structureId,ownerUserId:userId,title:'Percorso',kind:options.pathKind??'REHAB',status:options.pathStatus??'ACTIVE',version:1});
 const evaluation=row({id:evaluationId,carePathId:pathId,patientId,structureId,userId,status:options.completed?'COMPLETED':'DRAFT',createdAt:options.old?new Date(2000,0,1):new Date()});
 const records=new Map<string,any>(),observations=new Map<string,any>(),operations=new Map<string,any>(),rawFiles=new Map<string,any>();
 const program=row({id:programId,carePathId:pathId,patientId,structureId,authorUserId:userId,kind:'PROGRAM',title:'Programma',visibility:'OPERATIONAL',status:'CONFIRMED',version:2,evaluationId:null,data:{discipline:'PHYSIO',items:[{id:itemId,category:'EXERCISE',title:'Squat',sets:3,reps:8}]}});records.set(program.id,program);
 t.mock.method(sequelize,'transaction',async(work:any)=>work(transaction));t.mock.method(sequelize,'query',async()=>[[]]);
 t.mock.method(TenantUser,'findOne',async()=>row({role:options.role??'THERAPIST',deactivatedAt:null}));
 t.mock.method(StructureUser,'findOne',async()=>row({role:null}));t.mock.method(User,'findByPk',async()=>row({isActive:true,deactivatedAt:null}));
 t.mock.method(Tenant,'findByPk',async()=>row({featureFlags:{clinical:{enabled:options.enabled??true,medicalEnabled:true,trainingEnabled:options.trainingEnabled??true}}}));
 t.mock.method(CarePath,'schema',()=>({findOne:async()=>path}));t.mock.method(CarePathMember,'schema',()=>({findOne:async()=>options.revoked?null:row({level:options.level??'CLINICAL'})}));
 t.mock.method(Patient,'schema',()=>({findOne:async()=>row({id:patientId})}));t.mock.method(Evaluation,'schema',()=>({findByPk:async(id:string)=>id===evaluationId?evaluation:null}));
 t.mock.method(ClinicalRecord,'schema',()=>({findByPk:async(id:string)=>records.get(id)??null,findAll:async({where}:any)=>[...records.values()].filter(r=>(!where.kind||r.kind===where.kind)&&(!where.status||r.status===where.status)),create:async(data:any)=>{const value=row({id:randomUUID(),...data});records.set(value.id,value);return value;}}));
 t.mock.method(RawFile,'schema',()=>({findByPk:async(id:string)=>rawFiles.get(id)??null}));
 t.mock.method(Observation,'schema',()=>({findByPk:async(id:string)=>observations.get(id)??null,findOne:async({where}:any)=>observations.get(where.id)??null,create:async(data:any)=>{const value=row({id:randomUUID(),...data});observations.set(value.id,value);return value;}}));
 t.mock.method(ClinicalOperation,'schema',()=>({findOne:async({where}:any)=>operations.get(where.operationId)??null,create:async(data:any)=>{operations.set(data.operationId,data);return data;}}));
 t.mock.method(ClinicalAudit,'schema',()=>({create:async()=>({})}));t.mock.method(ClinicalPublication,'schema',()=>({findOne:async()=>null}));
 return {req,transaction,records,observations,rawFiles,program,evaluation};
}
test('daily encounter reuses only today’s draft for the same path, patient, author, structure and visibility',async t=>{
 const morning=new Date(2026,2,28,8,30);
 t.mock.timers.enable({apis:['Date'],now:morning});
 const f=fixture(t);
 const scope={carePathId:pathId,patientId,userId,structureId,clinicalVisibility:'CLINICAL',status:'DRAFT'};
 const changes=[
  {carePathId:randomUUID()},{patientId:randomUUID()},{userId:randomUUID()},{structureId:randomUUID()},
  {clinicalVisibility:'OPERATIONAL'},{status:'COMPLETED'},{createdAt:new Date(2026,2,27,23,59)}
 ];
 const existing=changes.map(change=>({...scope,id:randomUUID(),createdAt:morning,...change}));
 let inserts=0,lookups=0;
 t.mock.method(Evaluation,'schema',((schema:string)=>{
  assert.equal(schema,f.req.tenantSchema);
  return {
   findOne:async({where,transaction}:any)=>{
    assert.equal(transaction,f.transaction);lookups++;
    const [range]=where[Op.and];
    assert.equal(range.attribute.col,'createdAt');
    const start=range.logic[Op.gte],end=range.logic[Op.lt];
    assert.equal(start.getHours(),0);assert.equal(end.getHours(),0);
    return existing.find(entry=>Object.entries(where).every(([key,value])=>(entry as any)[key]===value)
     &&entry.createdAt>=start&&entry.createdAt<end)??null;
   },
   create:async(values:any,{transaction}:any)=>{
    assert.equal(transaction,f.transaction);inserts++;
    const encounter={...values,id:randomUUID(),createdAt:new Date()};
    existing.push(encounter);return encounter;
   }
  };
 }) as any);
 const operationId=randomUUID();
 const first=await getOrCreateEncounter(f.req,pathId,{operationId});
 assert.equal(inserts,1);
 for(const [key,value] of Object.entries(scope))assert.equal((existing.at(-1) as any)[key],value);
 assert.deepEqual(await getOrCreateEncounter(f.req,pathId,{operationId}),first);assert.equal(lookups,1);
 assert.deepEqual(await getOrCreateEncounter(f.req,pathId,{operationId:randomUUID()}),first);
 assert.equal(inserts,1);assert.equal(lookups,2);
 t.mock.timers.setTime(new Date(2026,2,29,0,1).getTime());
 const next=await getOrCreateEncounter(f.req,pathId,{operationId:randomUUID()});
 assert.notEqual(next.id,first.id);assert.equal(inserts,2);
});

test('an operational member receives a separate operational encounter and a replay rechecks current access',async t=>{
 const options={level:'OPERATIONAL',revoked:false};
 const f=fixture(t,options);
 let inserts=0;
 t.mock.method(Evaluation,'schema',(()=>({
  findOne:async({where}:any)=>{assert.equal(where.clinicalVisibility,'OPERATIONAL');return null;},
  create:async(values:any)=>{assert.equal(values.clinicalVisibility,'OPERATIONAL');inserts++;return {id:evaluationId};}
 })) as any);
 const operationId=randomUUID();
 assert.deepEqual(await getOrCreateEncounter(f.req,pathId,{operationId}),{id:evaluationId});
 options.revoked=true;
 await assert.rejects(getOrCreateEncounter(f.req,pathId,{operationId}),(e:any)=>e.statusCode===404);
 assert.equal(inserts,1);
});

test('an encounter requires authorized staff, path membership and an active enabled path',async t=>{
 for(const [options,code] of [
  [{role:'SECRETARY'},403],[{revoked:true},404],[{enabled:false},409],
  [{pathStatus:'SUSPENDED'},409],[{pathKind:'TRAINING',trainingEnabled:false},409]
 ] as const){
  const f=fixture(t,options);
  const lookup=t.mock.method(Evaluation,'schema',()=>{throw new Error('Unauthorized encounter lookup');});
  await assert.rejects(getOrCreateEncounter(f.req,pathId,{operationId:randomUUID()}),(e:any)=>e.statusCode===code);
  assert.equal(lookup.mock.callCount(),0);t.mock.restoreAll();
 }
});
test('session snapshots confirmed program and confirmation never marks unrecorded work performed',async t=>{
 const f=fixture(t);const result:any=await createRecord(f.req,pathId,'SESSION',{operationId:randomUUID(),title:'Seduta',evaluationId,visibility:'OPERATIONAL',data:{programId,results:[],programSnapshot:{items:[{id:'forged'}]}}});
 assert.equal(result.data.programSnapshot.version,2);assert.equal(result.data.programSnapshot.items[0].id,itemId);assert.deepEqual(result.data.results,[]);
 f.program.data.items[0].reps=99;assert.equal(result.data.programSnapshot.items[0].reps,8);
 const confirmed:any=await recordCommand(f.req,result.id,'SESSION','confirm',{operationId:randomUUID(),expectedVersion:1});
 assert.deepEqual(confirmed.data.results,[{itemId,status:'NOT_RECORDED'}]);assert.equal(confirmed.status,'CONFIRMED');
 await assert.rejects(updateRecord(f.req,result.id,'SESSION',{expectedVersion:2,title:'Overwrite'}),(e:any)=>e.code==='RECORD_LOCKED');
});
test('daily lock prevents creating today results in yesterday draft and completed evaluation',async t=>{
 for(const options of [{old:true},{completed:true}]){const f=fixture(t,options);
 await assert.rejects(createRecord(f.req,pathId,'SESSION',{operationId:randomUUID(),title:'Seduta',evaluationId,visibility:'OPERATIONAL',data:{programId,results:[]}}),(e:any)=>e.statusCode===409);
 assert.equal(f.records.size,1);t.mock.restoreAll();}
});
test('operation replay is deterministic and rejects reuse for a different command',async t=>{
 const f=fixture(t);const operationId=randomUUID();let calls=0;const run=async()=>({id:++calls});
 assert.deepEqual(await withClinicalOperation(f.req,operationId,'create',{value:1},f.transaction as any,run),{id:1});
 assert.deepEqual(await withClinicalOperation(f.req,operationId,'create',{value:1},f.transaction as any,run),{id:1});
 await assert.rejects(withClinicalOperation(f.req,operationId,'create',{value:2},f.transaction as any,run),(e:any)=>e.code==='OPERATION_CONFLICT');assert.equal(calls,1);
});
test('PT operations remain gated even inside a rehabilitation path',async t=>{
 const f=fixture(t,{role:'PERSONAL_TRAINER',trainingEnabled:false});await assert.rejects(createRecord(f.req,pathId,'PROGRAM',{operationId:randomUUID(),title:'Allenamento',visibility:'OPERATIONAL',data:{discipline:'PT',items:[]}}),(e:any)=>e.code==='FEATURE_DISABLED');
});
test('document review preserves original storage metadata and forbids caller metadata injection',async t=>{
 const f=fixture(t);const id=randomUUID(),rawId=randomUUID();
 f.rawFiles.set(rawId,row({id:rawId,tenantId:userId,uploadedBy:userId,originalName:'documento.pdf',mimeType:'application/pdf',sizeBytes:123,checksumSha256:'original'}));
 f.records.set(id,row({id,carePathId:pathId,patientId,structureId,authorUserId:userId,kind:'DOCUMENT',title:'Documento',status:'DRAFT',visibility:'CLINICAL',version:1,evaluationId:null,data:{rawFileId:rawId,documentType:'DOCUMENT',reviewStatus:'UNREAD',fileName:'documento.pdf',mimeType:'application/pdf',sizeBytes:123,checksumSha256:'original'}}));
 const saved:any=await updateRecord(f.req,id,'DOCUMENT',{expectedVersion:1,data:{reviewStatus:'READ'}});
 assert.equal(saved.data.fileName,'documento.pdf');assert.equal(saved.data.checksumSha256,'original');assert.equal(saved.data.reviewStatus,'READ');
 await assert.rejects(updateRecord(f.req,id,'DOCUMENT',{expectedVersion:2,data:{checksumSha256:'forged'}}),/Campi non ammessi/);
});

test('program revision creates a new draft without changing the confirmed source',async t=>{
 const f=fixture(t);const revision:any=await recordCommand(f.req,programId,'PROGRAM','revise',{operationId:randomUUID(),expectedVersion:2});
 assert.notEqual(revision.id,programId);assert.equal(revision.parentId,programId);assert.equal(revision.status,'DRAFT');assert.equal(f.program.status,'CONFIRMED');assert.equal(f.program.version,2);
});

test('cross-site clinical writes and revisions use the active site while preserving existing provenance',async t=>{
 const activeSite=randomUUID();const f=fixture(t,{activeSite});
 const created:any=await createRecord(f.req,pathId,'SESSION',{operationId:randomUUID(),title:'Seduta',evaluationId,visibility:'OPERATIONAL',data:{programId,results:[]}});
 assert.equal(created.structureId,activeSite);assert.equal(f.evaluation.structureId,structureId);
 const revision:any=await recordCommand(f.req,programId,'PROGRAM','revise',{operationId:randomUUID(),expectedVersion:2});
 assert.equal(revision.structureId,activeSite);assert.equal(f.program.structureId,structureId);
 const updated:any=await updateRecord(f.req,created.id,'SESSION',{expectedVersion:1,title:'Seduta aggiornata'});
 assert.equal(updated.structureId,activeSite);assert.equal(f.program.authorUserId,userId);
});

test('authorized history preserves stored finding and problem data without offering edits',async t=>{
 const f=fixture(t);
 for(const [kind,data] of [
  ['FINDING',{code:'stiffness',collectionState:'NOT_COLLECTED'}],
  ['PROBLEM',{region:'Knee',description:'Original site'}],
  ['FINDING',{code:'movement',movement:{schemaVersion:2,description:'Stored description'}}],
  ['PROBLEM',{region:'Knee',narrative:{schemaVersion:2,story:'Stored narrative'}}]
 ] as const){
  const id=randomUUID();
  f.records.set(id,row({id,carePathId:pathId,patientId,structureId,authorUserId:userId,kind,status:'DRAFT',visibility:'CLINICAL',version:1,data}));
  const loaded=await loadClinicalRecord(f.req,id);
  const dto=await recordDto(f.req,loaded.record,loaded.access);
  assert.deepEqual(dto.data,data);
  assert.deepEqual(dto.capabilities,{canEdit:false,canConfirm:false,canRevise:false,canPublish:false});
  const locked=(e:any)=>e.code==='RECORD_LOCKED';
  await assert.rejects(createRecord(f.req,pathId,kind,{operationId:randomUUID(),data}),locked);
  await assert.rejects(updateRecord(f.req,id,kind,{expectedVersion:1,title:'New title'}),locked);
  await assert.rejects(recordCommand(f.req,id,kind,'confirm',{operationId:randomUUID(),expectedVersion:1}),locked);
  assert.equal(loaded.record.version,1);assert.deepEqual(loaded.record.data,data);
 }
});
test('path detail retains goals, programs and readable problems alongside the team',async t=>{
 const f=fixture(t);
 const member=row({carePathId:pathId,userId,level:'CLINICAL',revokedAt:null});
 t.mock.method(CarePathMember,'schema',(()=>({findOne:async()=>member,findAll:async()=>[member]})) as any);
 t.mock.method(User,'findAll',(async()=>[row({id:userId,name:'Ada',surname:'Rossi'})]) as any);
 t.mock.method(Evaluation,'schema',(()=>({findAll:async()=>[]})) as any);
 const problem={...f.program,id:randomUUID(),kind:'PROBLEM',status:'DRAFT',data:{region:'Shoulder'}};
 const goal={...f.program,id:randomUUID(),kind:'GOAL',status:'DRAFT',data:{}};
 const finding={...f.program,id:randomUUID(),kind:'FINDING',status:'DRAFT',data:{code:'pain'}};
 for(const record of [problem,goal,finding])f.records.set(record.id,row(record));
 const result=await pathDetail(f.req,pathId) as any;
 assert.equal(result.members[0].name,'Ada');
 assert.deepEqual(result.problems.map((r:any)=>r.id),[problem.id]);
 assert.deepEqual(result.goals.map((r:any)=>r.id),[goal.id]);
 assert.deepEqual(result.programs.map((r:any)=>r.id),[programId]);
 assert.equal(result.problems[0].capabilities.canEdit,false);
 assert.equal(Object.hasOwn(result,'findings'),false);
 assert.equal(Object.hasOwn(result,'evaluations'),false);
});
test('progress exposes explicit pain context and day precision while keeping legacy series unchanged',async t=>{
 const f=fixture(t);
 const painObservation=row({id:randomUUID(),patientId,evaluationId,operatorId:userId,metricCode:'clinical.pain_nrs',value:0,unit:'score/10',side:'LEFT',provenance:'MANUAL',aggregation:'SINGLE',quality:'GOOD',effectiveDateTime:new Date('2026-03-15'),metadata:{painContext:{contextType:'REST'},clinicalDatePrecision:'DAY'}});
 const ordinary=row({id:randomUUID(),metricCode:'force',unit:'N',side:'LEFT',value:50,provenance:'MANUAL',aggregation:'SINGLE',effectiveDateTime:new Date(),metadata:{protocol:'manual'}});
 t.mock.method(Evaluation,'schema',()=>({findAll:async()=>[f.evaluation]}));t.mock.method(Observation,'schema',()=>({findAll:async()=>[painObservation,ordinary]}));
 const series=await getProgress(f.req,pathId);assert.equal(series.length,2);assert.equal(series[0].painContext.contextType,'REST');assert.equal(series[0].clinicalDatePrecision,'DAY');assert.equal(series[0].points[0].value,0);assert.equal('painContext' in series[1],false);assert.equal('clinicalDatePrecision' in series[1],false);
});

const completionBody=(data:any)=>({operationId:randomUUID(),title:'Raccolta strutturata',evaluationId,data});
function historyFixture(t:any,options:any={}){
 const f=fixture(t,options);const rows=new Map<string,any>();t.mock.method(PatientClinicalHistory,'schema',()=>({findByPk:async(id:string)=>rows.get(id)??null,create:async(data:any)=>{const value=row(data);rows.set(data.patientId,value);return value;}}));return {...f,rows};
}
test('patient history is one resource across problems and paths; concurrency and retry never duplicate records',async t=>{
 const f=historyFixture(t);const empty:any=await getPatientHistory(f.req,pathId);assert.equal(empty.version,0);assert.deepEqual(empty.data,{schemaVersion:1,categories:{}});
 const data={schemaVersion:1,categories:{conditions:{state:'UNKNOWN',records:[{id:randomUUID(),title:'Condizione riferita',source:'PATIENT',reviewedOn:'2024-02-29'}]}}};
 const body={data,expectedVersion:0,operationId:randomUUID()};const saved:any=await savePatientHistory(f.req,pathId,body);assert.equal(saved.version,1);assert.deepEqual(saved.data,data);assert.equal(f.rows.size,1);
 const repeated:any=await savePatientHistory(f.req,pathId,body);assert.equal(repeated.version,1);assert.equal(f.rows.size,1);
 const secondPath=randomUUID();t.mock.method(CarePath,'schema',()=>({findOne:async()=>row({id:secondPath,patientId,structureId,ownerUserId:userId,kind:'REHAB',status:'ACTIVE'})}));
 assert.deepEqual((await getPatientHistory(f.req,secondPath)).data,data);
 await assert.rejects(savePatientHistory(f.req,secondPath,{...body,operationId:randomUUID()}),(e:any)=>e.code==='VERSION_CONFLICT');
 const changed:any=await savePatientHistory(f.req,secondPath,{data:{schemaVersion:1,categories:{conditions:{...data.categories.conditions,state:'NONE_REPORTED'}}},expectedVersion:1,operationId:randomUUID()});assert.equal(changed.data.categories.conditions.records.length,1);assert.equal(f.records.size,1);assert.equal(f.observations.size,0);
});
test('patient history remains readable when disabled and rejects operational members and future schema edits',async t=>{
 const f=historyFixture(t,{enabled:false});const history=row({patientId,version:4,data:{schemaVersion:1,categories:{}}});f.rows.set(patientId,history);
 assert.equal((await getPatientHistory(f.req,pathId)).capabilities.canEdit,false);await assert.rejects(savePatientHistory(f.req,pathId,{data:history.data,expectedVersion:4,operationId:randomUUID()}),(e:any)=>e.code==='FEATURE_DISABLED');
 t.mock.method(CarePathMember,'schema',()=>({findOne:async()=>row({level:'OPERATIONAL'})}));await assert.rejects(getPatientHistory(f.req,pathId),(e:any)=>e.statusCode===404);
 t.mock.restoreAll();const enabled=historyFixture(t);enabled.rows.set(patientId,row({patientId,version:4,data:{schemaVersion:2,categories:{}}}));assert.equal((await getPatientHistory(enabled.req,pathId)).capabilities.canEdit,false);
 await assert.rejects(savePatientHistory(enabled.req,pathId,{data:{schemaVersion:1,categories:{}},expectedVersion:4,operationId:randomUUID()}),(e:any)=>e.code==='UNSUPPORTED_CLINICAL_SCHEMA');
});
test('video annotations reference originals in the same path and preserve partial normalized 2D marks',async t=>{
 const f=fixture(t);const rawId=randomUUID();f.rawFiles.set(rawId,row({id:rawId,tenantId:userId,uploadedBy:userId,mimeType:'video/mp4',originalName:'original.mp4',sizeBytes:30,checksumSha256:'hash'}));
 const target:any=await createRecord(f.req,pathId,'DOCUMENT',completionBody({rawFileId:rawId,documentType:'VIDEO'}));
 const annotation={id:randomUUID(),kind:'ANGLE',atSeconds:0,points:[{x:0,y:0},{x:0.5,y:1},{x:1,y:0}]};
 const source:any=await createRecord(f.req,pathId,'DOCUMENT',completionBody({rawFileId:rawId,documentType:'VIDEO',videoAnalysis:{schemaVersion:1,annotations:[annotation],comparison:{documentId:target.id,syncOffsetSeconds:0}}}));assert.deepEqual(source.data.videoAnalysis.annotations,[annotation]);assert.equal(f.observations.size,0);
 await assert.rejects(updateRecord(f.req,source.id,'DOCUMENT',{expectedVersion:1,data:{videoAnalysis:{schemaVersion:1,comparison:{documentId:source.id,syncOffsetSeconds:1}}}}));
 f.records.get(target.id).carePathId=randomUUID();await assert.rejects(updateRecord(f.req,source.id,'DOCUMENT',{expectedVersion:1,data:{videoAnalysis:{schemaVersion:1,comparison:{documentId:target.id,syncOffsetSeconds:1}}}}));
});

test('program category change and restoration roundtrip preserves inactive details without changing ordinary items',async t=>{
 const f=fixture(t),entry=randomUUID(),details={schemaVersion:1,exercise:{tempo:'3:1:3'},manual:{method:'Dato precedente'},education:{materials:'Foglio'}};
 let result:any=await createRecord(f.req,pathId,'PROGRAM',{operationId:randomUUID(),title:'Programma',visibility:'OPERATIONAL',data:{discipline:'PHYSIO',items:[{id:entry,category:'EXERCISE',title:'Attività',details}]}});
 for(const category of ['MANUAL_THERAPY','EDUCATION','EXERCISE']){result=await updateRecord(f.req,result.id,'PROGRAM',{expectedVersion:result.version,data:{...result.data,items:[{...result.data.items[0],category}]}});assert.deepEqual(result.data.items[0].details,details);}
 const ordinary:any=await createRecord(f.req,pathId,'PROGRAM',{operationId:randomUUID(),title:'Ordinario',visibility:'OPERATIONAL',data:{discipline:'PHYSIO',items:[{id:randomUUID(),category:'EXERCISE',title:'Attività ordinaria',reps:0}]}});assert.equal(ordinary.data.items[0].details,undefined);assert.equal(ordinary.data.items[0].reps,0);assert.equal(f.program.data.items[0].reps,8);assert.equal(f.observations.size,0);
});
