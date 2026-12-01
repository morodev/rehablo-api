import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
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
import {CarePath,CarePathMember,ClinicalRecord,ClinicalOperation,ClinicalAudit,ClinicalPublication,EvaluationTemplate} from '../models/clinical.model.js';
import {createRecord,updateRecord,recordCommand,withClinicalOperation,updateTemplate,getClinicalCapabilities,recordDto,loadClinicalRecord,getProgress} from '../services/clinical.service.js';
const userId=randomUUID(),patientId=randomUUID(),structureId=randomUUID(),pathId=randomUUID(),evaluationId=randomUUID(),programId=randomUUID(),itemId=randomUUID();
function row(data:any):any{return Object.assign(data,{get(key:any){return typeof key==='string'?this[key]:Object.fromEntries(Object.entries(this).filter(([,v])=>typeof v!=='function'));},async update(values:any){Object.assign(this,values);return this;}});}
function fixture(t:any,options:any={}){
 const req={tenantSchema:'rehablo_11111111111141118111111111111111',user:{id:userId,tid:userId,sid:options.activeSite??structureId,actor:'staff',role:'THERAPIST'}} as Request;
 const transaction={LOCK:{SHARE:'SHARE',UPDATE:'UPDATE'}};
 const path=row({id:pathId,patientId,structureId,ownerUserId:userId,title:'Percorso',kind:'REHAB',status:'ACTIVE',version:1});
 const evaluation=row({id:evaluationId,carePathId:pathId,patientId,structureId,userId,status:options.completed?'COMPLETED':'DRAFT',createdAt:options.old?new Date(2000,0,1):new Date()});
 const records=new Map<string,any>(),observations=new Map<string,any>(),operations=new Map<string,any>(),rawFiles=new Map<string,any>();
 const program=row({id:programId,carePathId:pathId,patientId,structureId,authorUserId:userId,kind:'PROGRAM',title:'Programma',visibility:'OPERATIONAL',status:'CONFIRMED',version:2,evaluationId:null,data:{discipline:'PHYSIO',items:[{id:itemId,category:'EXERCISE',title:'Squat',sets:3,reps:8}]}});records.set(program.id,program);
 t.mock.method(sequelize,'transaction',async(work:any)=>work(transaction));t.mock.method(sequelize,'query',async()=>[[]]);
 t.mock.method(TenantUser,'findOne',async()=>row({role:options.role??'THERAPIST',deactivatedAt:null}));
 t.mock.method(StructureUser,'findOne',async()=>row({role:null}));t.mock.method(User,'findByPk',async()=>row({isActive:true,deactivatedAt:null}));
 t.mock.method(Tenant,'findByPk',async()=>row({featureFlags:{clinical:{enabled:options.enabled??true,medicalEnabled:true,trainingEnabled:options.trainingEnabled??true}}}));
 t.mock.method(CarePath,'schema',()=>({findOne:async()=>path}));t.mock.method(CarePathMember,'schema',()=>({findOne:async()=>row({level:'CLINICAL'})}));
 t.mock.method(Patient,'schema',()=>({findOne:async()=>row({id:patientId})}));t.mock.method(Evaluation,'schema',()=>({findByPk:async(id:string)=>id===evaluationId?evaluation:null}));
 t.mock.method(ClinicalRecord,'schema',()=>({findByPk:async(id:string)=>records.get(id)??null,findAll:async({where}:any)=>[...records.values()].filter(r=>(!where.kind||r.kind===where.kind)&&(!where.status||r.status===where.status)),create:async(data:any)=>{const value=row({id:randomUUID(),...data});records.set(value.id,value);return value;}}));
 t.mock.method(RawFile,'schema',()=>({findByPk:async(id:string)=>rawFiles.get(id)??null}));
 t.mock.method(Observation,'schema',()=>({findByPk:async(id:string)=>observations.get(id)??null,findOne:async({where}:any)=>observations.get(where.id)??null,create:async(data:any)=>{const value=row({id:randomUUID(),...data});observations.set(value.id,value);return value;}}));
 t.mock.method(ClinicalOperation,'schema',()=>({findOne:async({where}:any)=>operations.get(where.operationId)??null,create:async(data:any)=>{operations.set(data.operationId,data);return data;}}));
 t.mock.method(ClinicalAudit,'schema',()=>({create:async()=>({})}));t.mock.method(ClinicalPublication,'schema',()=>({findOne:async()=>null}));
 return {req,transaction,records,observations,rawFiles,program,evaluation};
}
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
test('absent intensity creates no quantitative result, explicit zero creates one, replay creates none',async t=>{
 const f=fixture(t);const body={operationId:randomUUID(),title:'Dolore',evaluationId,data:{code:'pain',source:'PATIENT',collectionState:'NOT_COLLECTED',side:'UNKNOWN'}};
 await createRecord(f.req,pathId,'FINDING',body);assert.equal(f.observations.size,0);
 const zero={...body,operationId:randomUUID(),data:{...body.data,collectionState:'PRESENT',intensity:0}};
 const result:any=await createRecord(f.req,pathId,'FINDING',zero);assert.equal(f.observations.size,1);
 const observation=[...f.observations.values()][0];assert.equal(observation.value,0);assert.equal(observation.side,'UNSPECIFIED');
 const replay:any=await createRecord(f.req,pathId,'FINDING',zero);assert.equal(replay.id,result.id);assert.equal(f.observations.size,1);
});
test('linked imported Observation is reused and cannot be silently overwritten',async t=>{
 const f=fixture(t);const id=randomUUID();f.observations.set(id,row({id,patientId,evaluationId,operatorId:userId,value:4,provenance:'IMPORT',metadata:{}}));
 const body={operationId:randomUUID(),title:'Rilevazione',evaluationId,data:{code:'pain',source:'DEVICE',collectionState:'PRESENT',intensity:4,observationId:id}};
 const result:any=await createRecord(f.req,pathId,'FINDING',body);assert.equal(result.data.observationId,id);assert.equal(f.observations.size,1);
 await assert.rejects(createRecord(f.req,pathId,'FINDING',{...body,operationId:randomUUID(),data:{...body.data,intensity:5}}),/corrispondere/);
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

test('published templates cannot be rewritten through archive and command replay preserves one version',async t=>{
 const f=fixture(t);const template=row({id:randomUUID(),ownerUserId:userId,structureId,name:'Modello',scope:'PERSONAL',status:'PUBLISHED',version:2,data:{items:[{code:'pain',group:'SYMPTOMS',label:'Dolore',visibility:'PRIMARY',order:0,fields:[]}]}});
 t.mock.method(EvaluationTemplate,'schema',()=>({findOne:async()=>template}));
 await assert.rejects(updateTemplate(f.req,template.id,{operationId:randomUUID(),expectedVersion:2,data:{items:[]}},'archive'),/Modifica prima/);
 assert.equal(template.data.items.length,1);
 const command={operationId:randomUUID(),expectedVersion:2};await updateTemplate(f.req,template.id,command,'archive');await updateTemplate(f.req,template.id,command,'archive');assert.equal(template.version,3);assert.equal(template.data.items.length,1);
});
test('program revision creates a new draft without changing the confirmed source',async t=>{
 const f=fixture(t);const revision:any=await recordCommand(f.req,programId,'PROGRAM','revise',{operationId:randomUUID(),expectedVersion:2});
 assert.notEqual(revision.id,programId);assert.equal(revision.parentId,programId);assert.equal(revision.status,'DRAFT');assert.equal(f.program.status,'CONFIRMED');assert.equal(f.program.version,2);
});

test('cross-site clinical writes and revisions use the active site while preserving existing provenance',async t=>{
 const activeSite=randomUUID();const f=fixture(t,{activeSite});
 const created:any=await createRecord(f.req,pathId,'FINDING',{operationId:randomUUID(),title:'Dolore',evaluationId,data:{code:'pain',source:'PATIENT',collectionState:'NOT_COLLECTED',side:'UNKNOWN'}});
 assert.equal(created.structureId,activeSite);assert.equal(f.evaluation.structureId,structureId);
 const revision:any=await recordCommand(f.req,programId,'PROGRAM','revise',{operationId:randomUUID(),expectedVersion:2});
 assert.equal(revision.structureId,activeSite);assert.equal(f.program.structureId,structureId);
 const updated:any=await updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,title:'Dolore aggiornato'});
 assert.equal(updated.structureId,activeSite);assert.equal(f.program.authorUserId,userId);
});

test('cancelling a draft finding retains but withdraws its generated quantitative observation',async t=>{
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'FINDING',{operationId:randomUUID(),title:'Dolore',evaluationId,data:{code:'pain',source:'PATIENT',collectionState:'PRESENT',intensity:3}});
 await recordCommand(f.req,created.id,'FINDING','cancel',{operationId:randomUUID(),expectedVersion:1});
 assert.equal(f.observations.size,1);const original=[...f.observations.values()][0];assert.equal(original.value,3);assert.equal(original.quality,'INVALID');assert.equal(original.metadata.withdrawnReason,'FINDING_CANCELLED');
});

const movementData=(extra:any={})=>({code:'movement',source:'PROFESSIONAL',collectionState:'PRESENT',notes:'Risposta descrittiva',movement:{schemaVersion:1,protocolKind:'FREE_OBSERVATION',gesture:{code:'SQUAT',catalogVersion:'1'},category:'CONTROL',phase:{scope:'PHASE',code:'DESCENT'},segment:{scope:'WHOLE_MOVEMENT'},responseCode:'COMPENSATION'},...extra});
const movementBody=(data:any=movementData())=>({operationId:randomUUID(),title:'Osservazione del gesto',evaluationId,data});
test('movement create, reload, correction and replay persist the full description without observations',async t=>{
 const f=fixture(t);const body=movementBody();
 const created:any=await createRecord(f.req,pathId,'FINDING',body);
 const replay:any=await createRecord(f.req,pathId,'FINDING',body);assert.equal(replay.id,created.id);
 const loaded=await loadClinicalRecord(f.req,created.id);assert.deepEqual(JSON.parse(JSON.stringify(loaded.record.data.movement)),body.data.movement);
 assert.equal(f.observations.size,0);
 const amended={...JSON.parse(JSON.stringify(created.data)),notes:'Correzione esplicita',movement:{...JSON.parse(JSON.stringify(created.data.movement)),phase:{scope:'PHASE',code:'ASCENT'}}};
 const updated:any=await updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,data:amended});
 assert.equal(updated.id,created.id);assert.equal(updated.version,2);assert.equal(updated.data.movement.phase.code,'ASCENT');assert.equal(f.observations.size,0);
 await assert.rejects(updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,data:amended}),(error:any)=>error.code==='VERSION_CONFLICT');
 await assert.rejects(createRecord(f.req,pathId,'FINDING',{...body,data:{...body.data,notes:'Altro contenuto'}}),(error:any)=>error.code==='OPERATION_CONFLICT');
 const second:any=await createRecord(f.req,pathId,'FINDING',movementBody({...body.data,movement:{...body.data.movement,phase:{scope:'PHASE',code:'BOTTOM'}}}));
 assert.notEqual(second.id,created.id);assert.equal(f.observations.size,0);
});
test('movement schema cannot be stripped by an old editor and an ordinary result cannot be converted',async t=>{
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'FINDING',movementBody());
 const stripped={...created.data};delete stripped.movement;
 await assert.rejects(updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,data:stripped}),(error:any)=>error.code==='MOVEMENT_SCHEMA_CHANGE');
 assert.equal(f.records.get(created.id).version,1);assert.equal(f.records.get(created.id).data.movement.gesture.code,'SQUAT');
 const ordinary:any=await createRecord(f.req,pathId,'FINDING',movementBody({code:'pain',source:'PATIENT',collectionState:'PRESENT',intensity:0}));
 await assert.rejects(updateRecord(f.req,ordinary.id,'FINDING',{expectedVersion:1,data:movementData()}),(error:any)=>error.code==='MOVEMENT_SCHEMA_CHANGE');
 assert.equal(f.observations.size,1);assert.equal([...f.observations.values()][0].quality,'GOOD');
 const renamed:any=await updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,title:'Titolo aggiornato'});
 assert.equal(renamed.data.movement.phase.code,'DESCENT');assert.equal(renamed.version,2);
});
test('future movement data remains readable but cannot be rewritten or confirmed',async t=>{
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'FINDING',movementBody());
 const record=f.records.get(created.id);record.data={...record.data,movement:{...record.data.movement,schemaVersion:2,newField:'Da preservare'}};
 const loaded=await loadClinicalRecord(f.req,created.id);const dto:any=await recordDto(f.req,loaded.record,loaded.access);
 assert.equal(dto.data.movement.newField,'Da preservare');assert.equal(dto.capabilities.canEdit,false);assert.equal(dto.capabilities.canConfirm,false);
 await assert.rejects(updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,data:movementData()}),(error:any)=>error.code==='UNSUPPORTED_MOVEMENT_VERSION');
 await assert.rejects(recordCommand(f.req,created.id,'FINDING','confirm',{expectedVersion:1,operationId:randomUUID()}),(error:any)=>error.code==='UNSUPPORTED_MOVEMENT_VERSION');
 assert.equal(record.version,1);assert.equal(record.data.movement.schemaVersion,2);
});
test('future catalogs, anatomical formats and nested fields cannot be stripped by a schema-v1 writer',async t=>{
 const extensions=[
  (data:any)=>({...data,movement:{...data.movement,gesture:{...data.movement.gesture,catalogVersion:'2'}}}),
  (data:any)=>({...data,side:'LEFT',movement:{...data.movement,segment:{scope:'SEGMENT',regionId:'front_left_knee',atlasVersion:'clinical-body-v2'}}}),
  (data:any)=>({...data,movement:{...data.movement,conditions:{futureMeasurement:{value:3,unit:'N'}}}}),
  (data:any)=>({...data,movement:{...data.movement,phase:{...data.movement.phase,position:0.3}}}),
  (data:any)=>({...data,futureProvenance:{source:'Da preservare'}})
 ];
 for(const extend of extensions){
  const f=fixture(t);const created:any=await createRecord(f.req,pathId,'FINDING',movementBody());
  const record=f.records.get(created.id);record.data=extend(record.data);
  const before=JSON.parse(JSON.stringify(record.data));
  const loaded=await loadClinicalRecord(f.req,created.id);const dto:any=await recordDto(f.req,loaded.record,loaded.access);
  assert.deepEqual(JSON.parse(JSON.stringify(dto.data)),before);assert.equal(dto.capabilities.canEdit,false);assert.equal(dto.capabilities.canConfirm,false);
  await assert.rejects(updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,data:movementData()}),(error:any)=>error.code==='UNSUPPORTED_MOVEMENT_VERSION');
  for(const command of ['confirm','cancel'] as const)await assert.rejects(recordCommand(f.req,created.id,'FINDING',command,{expectedVersion:1,operationId:randomUUID()}),(error:any)=>error.code==='UNSUPPORTED_MOVEMENT_VERSION');
  assert.equal(record.version,1);assert.equal(record.status,'DRAFT');assert.deepEqual(JSON.parse(JSON.stringify(record.data)),before);assert.equal(f.observations.size,0);
  t.mock.restoreAll();
 }
});
test('movement uses existing daily locks, feature flags and explicit confirmation',async t=>{
 for(const options of [{old:true},{completed:true},{enabled:false}]){
  const f=fixture(t,options);const capabilities=await getClinicalCapabilities(f.req);assert.equal(capabilities.findingSchemas?.movement,1);
  await assert.rejects(createRecord(f.req,pathId,'FINDING',movementBody()),(error:any)=>error.statusCode===409);
  assert.equal(f.observations.size,0);assert.equal(f.records.size,1);t.mock.restoreAll();
 }
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'FINDING',movementBody());
 assert.equal(created.status,'DRAFT');
 const confirmed:any=await recordCommand(f.req,created.id,'FINDING','confirm',{expectedVersion:1,operationId:randomUUID()});assert.equal(confirmed.status,'CONFIRMED');
 await assert.rejects(updateRecord(f.req,created.id,'FINDING',{expectedVersion:2,data:movementData()}),(error:any)=>error.code==='RECORD_LOCKED');
 assert.equal(f.observations.size,0);
});
test('cancelling a movement retains its description and does not affect an ordinary quantitative finding',async t=>{
 const f=fixture(t);const ordinary:any=await createRecord(f.req,pathId,'FINDING',movementBody({code:'pain',source:'PATIENT',collectionState:'PRESENT',intensity:0}));
 const created:any=await createRecord(f.req,pathId,'FINDING',movementBody());
 const cancelled:any=await recordCommand(f.req,created.id,'FINDING','cancel',{expectedVersion:1,operationId:randomUUID()});
 assert.equal(cancelled.status,'CANCELLED');assert.equal(cancelled.data.movement.responseCode,'COMPENSATION');
 assert.equal(f.observations.size,1);assert.equal(f.records.get(ordinary.id).data.intensity,0);assert.equal([...f.observations.values()][0].quality,'GOOD');
});

const painData=(pain:any={},extra:any={})=>({code:'pain_nrs',label:'Dolore NRS',source:'PATIENT',collectionState:'PRESENT',intensity:0,scale:'0_10',side:'LEFT',pain:{schemaVersion:1,contextType:'REST',observedOn:'2026-11-28',location:{regionId:'front_left_knee',atlasVersion:'clinical-body-v1'},...pain},...extra});
const painBody=(data:any=painData())=>({operationId:randomUUID(),title:'Dolore a riposo',evaluationId,data});
const painUpdateData=(saved:any)=>{const data=JSON.parse(JSON.stringify(saved.data));delete data.observationId;return data;};
test('pain saves one canonical observation with explicit day precision, zero and replay without duplication',async t=>{
 const f=fixture(t);const body=painBody(painData({}, {collectionState:'ABSENT'}));
 assert.equal((await getClinicalCapabilities(f.req)).findingSchemas?.pain,1);
 const created:any=await createRecord(f.req,pathId,'FINDING',body);const replay:any=await createRecord(f.req,pathId,'FINDING',body);
 assert.equal(replay.id,created.id);assert.equal(f.observations.size,1);assert.equal(created.capabilities.canEdit,true);
 const obs=f.observations.get(created.data.observationId);assert.equal(obs.metricCode,'clinical.pain_nrs');assert.equal(obs.value,0);assert.equal(obs.unit,'score/10');assert.equal(obs.effectiveDateTime.toISOString(),'2026-11-28T00:00:00.000Z');
 assert.equal(obs.metadata.clinicalDatePrecision,'DAY');assert.equal(obs.metadata.protocol,'PAIN_NRS_V1');assert.equal(obs.metadata.painContext.contextType,'REST');assert.equal(obs.metadata.painContext.problemId,null);
 await assert.rejects(createRecord(f.req,pathId,'FINDING',{...body,data:painData({}, {intensity:1})}),(e:any)=>e.code==='OPERATION_CONFLICT');
});
test('pain incomplete collection stays in its finding and never borrows technical dates or context',async t=>{
 const f=fixture(t);
 for(const data of [painData({observedOn:undefined}),painData({contextType:undefined}),painData({contextType:'ACTIVITY'}),painData({contextType:'WORST'}),painData({contextType:'WORST',timeframe:'OTHER'}),painData({missingReason:'UNKNOWN'},{intensity:null,collectionState:'UNCERTAIN'}),painData({contextType:'ACTIVITY',missingReason:'NOT_PERFORMED'},{intensity:null,collectionState:'NOT_COLLECTED'})]){
  const saved:any=await createRecord(f.req,pathId,'FINDING',painBody(data));assert.equal(saved.data.observationId,null);assert.deepEqual(saved.data.pain.observedOn,data.pain.observedOn);
 }
 assert.equal(f.observations.size,0);
});
test('pain note and title edits reuse the observation including JSONB property reordering',async t=>{
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'FINDING',painBody());const original=f.observations.get(created.data.observationId);
 original.metadata.painContext=Object.fromEntries(Object.entries(original.metadata.painContext).reverse());
 const renamed:any=await updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,title:'Dolore documentato'});assert.equal(renamed.data.observationId,original.id);
 const updated:any=await updateRecord(f.req,created.id,'FINDING',{expectedVersion:2,data:{...painUpdateData(renamed),notes:'Nota aggiunta'}});
 assert.equal(updated.data.observationId,original.id);assert.equal(f.observations.size,1);assert.equal(original.quality,'GOOD');
 await assert.rejects(updateRecord(f.req,created.id,'FINDING',{expectedVersion:2,data:painUpdateData(updated)}),(e:any)=>e.code==='VERSION_CONFLICT');
});
test('pain descriptor, date and intensity corrections supersede previous measurements explicitly',async t=>{
 const f=fixture(t);let saved:any=await createRecord(f.req,pathId,'FINDING',painBody());
 const problem:any=await createRecord(f.req,pathId,'PROBLEM',{operationId:randomUUID(),title:'Problema ginocchio',data:{region:'Ginocchio'}});
 const amendments=[(d:any)=>({...d,pain:{...d.pain,contextType:'ACTIVITY',activity:'Scale'}}),(d:any)=>({...d,pain:{...d.pain,observedOn:'2026-11-27'}}),(d:any)=>({...d,intensity:4}),(d:any)=>({...d,source:'CAREGIVER'}),(d:any)=>({...d,pain:{...d.pain,location:{regionId:'back_left_knee',atlasVersion:'clinical-body-v1'}}}),(d:any)=>({...d,problemId:problem.id}),(d:any)=>({...d,pain:{...d.pain,contextType:'WORST',timeframe:'OTHER',periodText:'La notte'}}),(d:any)=>({...d,pain:{...d.pain,periodText:'Il pomeriggio'}})];
 for(const amend of amendments){const prior=f.observations.get(saved.data.observationId);saved=await updateRecord(f.req,saved.id,'FINDING',{expectedVersion:saved.version,data:amend(painUpdateData(saved))});assert.notEqual(saved.data.observationId,prior.id);assert.equal(prior.quality,'INVALID');assert.equal(prior.metadata.supersededReason,'FINDING_DRAFT_CORRECTION');assert.equal(f.observations.get(saved.data.observationId).metadata.supersedesObservationId,prior.id);}
 assert.equal([...f.observations.values()].filter(o=>o.quality==='GOOD').length,1);
});
test('pain changing numeric result to missing or incomplete withdraws the previous active observation',async t=>{
 const f=fixture(t);
 for(const missing of [(d:any)=>({...d,intensity:null,collectionState:'UNCERTAIN',pain:{...d.pain,missingReason:'UNKNOWN'}}),(d:any)=>({...d,pain:{...d.pain,observedOn:undefined}}),(d:any)=>({...d,pain:{...d.pain,contextType:'ACTIVITY',activity:undefined}})]){
  const created:any=await createRecord(f.req,pathId,'FINDING',painBody());const prior=f.observations.get(created.data.observationId);const saved:any=await updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,data:missing(painUpdateData(created))});assert.equal(saved.data.observationId,null);assert.equal(prior.quality,'INVALID');
 }
 assert.equal([...f.observations.values()].filter(o=>o.quality==='GOOD').length,0);
});
test('pain refuses client links, schema conversions and unknown persisted formats without stripping data',async t=>{
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'FINDING',painBody());
 await assert.rejects(createRecord(f.req,pathId,'FINDING',painBody({...painData(),observationId:created.data.observationId})),/collegata dal server/);
 await assert.rejects(updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,data:created.data}),/collegata dal server/);
 const stripped=painUpdateData(created);delete stripped.pain;await assert.rejects(updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,data:stripped}),(e:any)=>e.code==='PAIN_SCHEMA_CHANGE');
 const ordinary:any=await createRecord(f.req,pathId,'FINDING',painBody({code:'pain',source:'PATIENT',collectionState:'PRESENT',intensity:1}));
 await assert.rejects(updateRecord(f.req,ordinary.id,'FINDING',{expectedVersion:1,data:painData()}),(e:any)=>e.code==='PAIN_SCHEMA_CHANGE');
 await assert.rejects(updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,data:movementData()}),(e:any)=>e.code==='MOVEMENT_SCHEMA_CHANGE');
 const record=f.records.get(created.id);record.data={...record.data,pain:{...record.data.pain,futureReading:'Preservare'}};
 const loaded=await loadClinicalRecord(f.req,created.id);const dto:any=await recordDto(f.req,loaded.record,loaded.access);assert.equal(dto.capabilities.canEdit,false);assert.equal(dto.capabilities.canConfirm,false);
 await assert.rejects(updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,data:painData()}),(e:any)=>e.code==='UNSUPPORTED_PAIN_VERSION');
 for(const command of ['confirm','cancel'] as const)await assert.rejects(recordCommand(f.req,created.id,'FINDING',command,{expectedVersion:1,operationId:randomUUID()}),(e:any)=>e.code==='UNSUPPORTED_PAIN_VERSION');
 assert.equal(record.data.pain.futureReading,'Preservare');assert.equal(record.version,1);
});
test('pain keeps existing flags, author and evaluation locks and cancellation withdraws only its measure',async t=>{
 for(const options of [{old:true},{completed:true},{enabled:false}]){const f=fixture(t,options);await assert.rejects(createRecord(f.req,pathId,'FINDING',painBody()),(e:any)=>e.statusCode===409);assert.equal(f.observations.size,0);t.mock.restoreAll();}
 const f=fixture(t);const ordinary:any=await createRecord(f.req,pathId,'FINDING',painBody({code:'pain',source:'PATIENT',collectionState:'PRESENT',intensity:1}));const created:any=await createRecord(f.req,pathId,'FINDING',painBody());
 const record=f.records.get(created.id);record.authorUserId=randomUUID();await assert.rejects(updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,data:painData()}),(e:any)=>e.code==='NOT_FOUND');record.authorUserId=userId;
 await recordCommand(f.req,created.id,'FINDING','cancel',{expectedVersion:1,operationId:randomUUID()});assert.equal(f.observations.get(created.data.observationId).quality,'INVALID');assert.equal(f.observations.get(ordinary.data.observationId).quality,'GOOD');
 const confirmable:any=await createRecord(f.req,pathId,'FINDING',painBody());const confirmed:any=await recordCommand(f.req,confirmable.id,'FINDING','confirm',{expectedVersion:1,operationId:randomUUID()});assert.equal(confirmed.status,'CONFIRMED');
 await assert.rejects(updateRecord(f.req,confirmable.id,'FINDING',{expectedVersion:2,data:painData()}),(e:any)=>e.code==='RECORD_LOCKED');
});
test('progress exposes explicit pain context and day precision while keeping legacy series unchanged',async t=>{
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'FINDING',painBody());
 const painObservation=f.observations.get(created.data.observationId);const ordinary=row({id:randomUUID(),metricCode:'force',unit:'N',side:'LEFT',value:50,provenance:'MANUAL',aggregation:'SINGLE',effectiveDateTime:new Date(),metadata:{protocol:'manual'}});
 t.mock.method(Evaluation,'schema',()=>({findAll:async()=>[f.evaluation]}));t.mock.method(Observation,'schema',()=>({findAll:async()=>[painObservation,ordinary]}));
 const series=await getProgress(f.req,pathId);assert.equal(series.length,2);assert.equal(series[0].painContext.contextType,'REST');assert.equal(series[0].clinicalDatePrecision,'DAY');assert.equal(series[0].points[0].value,0);assert.equal('painContext' in series[1],false);assert.equal('clinicalDatePrecision' in series[1],false);
});
