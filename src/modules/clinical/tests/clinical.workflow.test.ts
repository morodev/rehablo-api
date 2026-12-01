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
import {CarePath,CarePathMember,ClinicalRecord,ClinicalOperation,ClinicalAudit,ClinicalPublication,EvaluationTemplate,PatientClinicalHistory} from '../models/clinical.model.js';
import {createRecord,updateRecord,recordCommand,withClinicalOperation,updateTemplate,getClinicalCapabilities,recordDto,loadClinicalRecord,getProgress,getPatientHistory,savePatientHistory} from '../services/clinical.service.js';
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

const detailData=(painDetails:any={schemaVersion:1})=>({region:'Ginocchio',side:'LEFT',onset:'Esordio generale',description:'Racconto del problema',domains:['SYMPTOMS'],priority:0,painDetails});
const detailBody=(data:any=detailData())=>({operationId:randomUUID(),title:'Problema longitudinale',data});
test('problem pain details create and replay retain partial provenance without requiring a daily evaluation',async t=>{
 const f=fixture(t,{old:true});const body=detailBody({painDetails:{schemaVersion:1,notes:'Da approfondire'}});
 assert.equal((await getClinicalCapabilities(f.req)).problemSchemas?.painDetails,1);
 const first:any=await createRecord(f.req,pathId,'PROBLEM',body),replay:any=await createRecord(f.req,pathId,'PROBLEM',body);
 assert.equal(replay.id,first.id);assert.equal(first.status,'CONFIRMED');assert.equal(first.evaluationId,null);assert.equal(first.capabilities.canEdit,true);
 assert.equal(first.data.painDetails.collectionState,undefined);assert.equal(first.data.painDetails.source,undefined);assert.equal(first.data.painDetails.reviewedOn,undefined);assert.equal(f.observations.size,0);
 await assert.rejects(createRecord(f.req,pathId,'PROBLEM',{...body,data:{painDetails:{schemaVersion:1,notes:'Altro'}}}),(e:any)=>e.code==='OPERATION_CONFLICT');
});
test('legacy problems acquire details explicitly and ordinary changes retain all original problem metadata',async t=>{
 const f=fixture(t);const data=detailData();delete (data as any).painDetails;
 const legacy:any=await createRecord(f.req,pathId,'PROBLEM',detailBody(data));
 const enriched:any=await updateRecord(f.req,legacy.id,'PROBLEM',{expectedVersion:1,data:{...legacy.data,painDetails:{schemaVersion:1,source:'PATIENT',onsetRecall:'KNOWN',onset:'Da ieri'}}});
 for(const key of ['region','side','onset','description','domains','priority'])assert.deepEqual(enriched.data[key],data[key as keyof typeof data]);
 assert.equal(enriched.data.painDetails.onset,'Da ieri');assert.equal(enriched.version,2);assert.equal(enriched.status,'CONFIRMED');
 const renamed:any=await updateRecord(f.req,legacy.id,'PROBLEM',{expectedVersion:2,title:'Titolo aggiornato'});assert.deepEqual(renamed.data.painDetails,enriched.data.painDetails);
 assert.equal(renamed.data.priority,0);assert.equal(f.observations.size,0);
 await assert.rejects(updateRecord(f.req,legacy.id,'PROBLEM',{expectedVersion:2,title:'Versione obsoleta'}),(e:any)=>e.code==='VERSION_CONFLICT');
});
test('pain details cannot be stripped by old problem writers but legacy replacement behavior stays unchanged',async t=>{
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'PROBLEM',detailBody());
 await assert.rejects(updateRecord(f.req,created.id,'PROBLEM',{expectedVersion:1,data:{description:'Vecchio client'}}),(e:any)=>e.code==='PAIN_DETAILS_SCHEMA_CHANGE');
 assert.equal(f.records.get(created.id).version,1);assert.equal(f.records.get(created.id).data.painDetails.schemaVersion,1);
 const legacy:any=await createRecord(f.req,pathId,'PROBLEM',detailBody({description:'Ordinary',onset:'Old'}));
 const updated:any=await updateRecord(f.req,legacy.id,'PROBLEM',{expectedVersion:1,data:{description:'Ordinary changed'}});
 assert.equal(updated.data.description,'Ordinary changed');assert.equal(updated.data.onset,undefined);assert.equal(updated.data.painDetails,undefined);
});
test('pain detail changes preserve stored text when onset or conditional answers are unknown or absent',async t=>{
 const f=fixture(t);const details={schemaVersion:1,onsetRecall:'KNOWN',onset:'Tre settimane fa',quality:['OTHER'],qualityOther:'Descrizione',aggravating:['OTHER'],aggravatingOther:'Condizione',relief:['OTHER'],reliefOther:'Sollievo',radiation:'YES',radiationDescription:'Distribuzione',trauma:'UNKNOWN',episodeDuration:''};
 let saved:any=await createRecord(f.req,pathId,'PROBLEM',detailBody(detailData(details)));
 saved=await updateRecord(f.req,saved.id,'PROBLEM',{expectedVersion:1,data:{...saved.data,painDetails:{...details,onsetRecall:'UNKNOWN',quality:[],aggravating:[],relief:['UNKNOWN'],radiation:'NO'}}});
 for(const field of ['onset','qualityOther','aggravatingOther','reliefOther','radiationDescription','episodeDuration'])assert.equal(saved.data.painDetails[field],details[field as keyof typeof details]);
 saved=await updateRecord(f.req,saved.id,'PROBLEM',{expectedVersion:2,data:{...saved.data,painDetails:{...saved.data.painDetails,onsetRecall:'KNOWN',radiation:'YES'}}});
 assert.equal(saved.data.painDetails.onset,'Tre settimane fa');assert.equal(saved.data.painDetails.radiationDescription,'Distribuzione');assert.equal(f.observations.size,0);
});
test('future problem pain formats remain visible but every mutation and capability is readonly',async t=>{
 const extensions=[(d:any)=>({...d,painDetails:{...d.painDetails,schemaVersion:2}}),(d:any)=>({...d,painDetails:{...d.painDetails,extraAnswer:'Preservare'}}),(d:any)=>({...d,painDetails:{...d.painDetails,quality:['FUTURE']}}),(d:any)=>({...d,painDetails:null}),(d:any)=>({...d,futureProvenance:{value:'Preservare'}})];
 for(const extend of extensions){
  const f=fixture(t);const created:any=await createRecord(f.req,pathId,'PROBLEM',detailBody());const record=f.records.get(created.id);record.data=extend(record.data);const before=JSON.parse(JSON.stringify(record.data));
  const loaded=await loadClinicalRecord(f.req,record.id);const dto:any=await recordDto(f.req,loaded.record,loaded.access);assert.deepEqual(JSON.parse(JSON.stringify(dto.data)),before);assert.equal(dto.capabilities.canEdit,false);assert.equal(dto.capabilities.canConfirm,false);
  await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:1,data:detailData()}),(e:any)=>e.code==='UNSUPPORTED_PAIN_DETAILS_VERSION');
  for(const command of ['confirm','cancel'] as const)await assert.rejects(recordCommand(f.req,record.id,'PROBLEM',command,{operationId:randomUUID(),expectedVersion:1}),(e:any)=>e.code==='UNSUPPORTED_PAIN_DETAILS_VERSION');
  assert.equal(record.version,1);assert.deepEqual(JSON.parse(JSON.stringify(record.data)),before);assert.equal(f.observations.size,0);t.mock.restoreAll();
 }
});
test('problem detail edits preserve source authorship, visibility and existing evaluation locks',async t=>{
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'PROBLEM',detailBody());const record=f.records.get(created.id);
 record.authorUserId=randomUUID();await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:1,data:detailData()}),(e:any)=>e.code==='CLINICAL_ACCESS');record.authorUserId=userId;
 const updated:any=await updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:1,data:{...record.data,painDetails:{schemaVersion:1,source:'DOCUMENT'}}});
 assert.equal(updated.authorUserId,userId);assert.equal(updated.visibility,'CLINICAL');assert.equal(updated.patientId,patientId);assert.equal(updated.carePathId,pathId);assert.equal(updated.evaluationId,null);
 for(const status of ['ARCHIVED','CANCELLED']){record.status=status;await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:2,data:detailData()}),(e:any)=>e.code==='RECORD_LOCKED');}record.status='CONFIRMED';
 record.evaluationId=evaluationId;f.evaluation.createdAt=new Date(2000,0,1);await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:2,data:detailData()}),(e:any)=>e.statusCode===409);
 t.mock.restoreAll();const disabled=fixture(t,{enabled:false});await assert.rejects(createRecord(disabled.req,pathId,'PROBLEM',detailBody()),(e:any)=>e.statusCode===409);assert.equal(disabled.observations.size,0);
});
test('updating or cancelling pain details never creates, rewrites or withdraws linked NRS observations',async t=>{
 const f=fixture(t);const problem:any=await createRecord(f.req,pathId,'PROBLEM',detailBody());
 const reading:any=await createRecord(f.req,pathId,'FINDING',painBody(painData({}, {problemId:problem.id,intensity:0,collectionState:'ABSENT'})));
 const originalObservation=JSON.parse(JSON.stringify(f.observations.get(reading.data.observationId).get({plain:true})));const originalFinding=JSON.parse(JSON.stringify(f.records.get(reading.id).data));
 const updated:any=await updateRecord(f.req,problem.id,'PROBLEM',{expectedVersion:1,data:{...problem.data,painDetails:{schemaVersion:1,quality:['BURNING'],collectionState:'PRESENT',onsetRecall:'UNKNOWN'}}});
 await recordCommand(f.req,problem.id,'PROBLEM','cancel',{operationId:randomUUID(),expectedVersion:updated.version});
 assert.equal(f.observations.size,1);assert.deepEqual(JSON.parse(JSON.stringify(f.observations.get(reading.data.observationId).get({plain:true}))),originalObservation);assert.deepEqual(JSON.parse(JSON.stringify(f.records.get(reading.id).data)),originalFinding);
});


const narrativeData=(narrative:any={schemaVersion:1},extra:any={})=>({description:'Racconto del paziente',onset:'Da tre settimane',domains:['SYMPTOMS'],priority:0,narrative,...extra});
test('problem narrative create, replay and reload retain partial answers without a daily evaluation or derived goal',async t=>{
 const f=fixture(t,{old:true});const body=detailBody(narrativeData({schemaVersion:1,patientGoal:'Riprendere le passeggiate'}));
 assert.deepEqual((await getClinicalCapabilities(f.req)).problemSchemas,{painDetails:1,narrative:1,stiffnessDetails:1,clinicalDetails:1,locationDetails:1});
 const first:any=await createRecord(f.req,pathId,'PROBLEM',body),replay:any=await createRecord(f.req,pathId,'PROBLEM',body);
 assert.equal(replay.id,first.id);assert.equal(first.status,'CONFIRMED');assert.equal(first.evaluationId,null);assert.equal(first.capabilities.canEdit,true);
 const loaded=await loadClinicalRecord(f.req,first.id);assert.deepEqual(JSON.parse(JSON.stringify(loaded.record.data)),body.data);
 assert.equal(first.data.narrative.activity,undefined);assert.equal(first.data.region,undefined);assert.equal(first.data.side,undefined);assert.equal(first.data.painDetails,undefined);
 assert.equal(f.observations.size,0);assert.equal([...f.records.values()].filter(r=>r.kind==='GOAL').length,0);assert.equal(f.records.size,2);
 await assert.rejects(createRecord(f.req,pathId,'PROBLEM',{...body,data:narrativeData({schemaVersion:1,patientGoal:'Altro'})}),(e:any)=>e.code==='OPERATION_CONFLICT');
});
test('narrative enrichment preserves generic metadata and pain details and title-only updates keep both',async t=>{
 const f=fixture(t);const original=detailData({schemaVersion:1,onset:'Da ieri',quality:[],notes:''});
 const legacy:any=await createRecord(f.req,pathId,'PROBLEM',detailBody(original));
 const enriched:any=await updateRecord(f.req,legacy.id,'PROBLEM',{expectedVersion:1,data:{...legacy.data,narrative:{schemaVersion:1,activity:'Scale',patientGoal:''}}});
 for(const key of Object.keys(original))assert.deepEqual(JSON.parse(JSON.stringify(enriched.data[key])),original[key as keyof typeof original]);
 const renamed:any=await updateRecord(f.req,legacy.id,'PROBLEM',{expectedVersion:2,title:'Nuovo titolo'});
 assert.deepEqual(renamed.data,enriched.data);assert.equal(renamed.data.narrative.patientGoal,'');assert.equal(renamed.data.priority,0);assert.equal(renamed.version,3);
 await assert.rejects(updateRecord(f.req,legacy.id,'PROBLEM',{expectedVersion:2,data:{...renamed.data,narrative:{schemaVersion:1,patientGoal:'Conflitto'}}}),(e:any)=>e.code==='VERSION_CONFLICT');
 assert.equal(f.records.get(legacy.id).data.narrative.patientGoal,'');assert.equal(f.records.get(legacy.id).version,3);assert.equal(f.observations.size,0);
});
test('replacement updates independently protect both extensions while allowing explicit answer clearing',async t=>{
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'PROBLEM',detailBody(narrativeData({schemaVersion:1,activity:'Scale',patientGoal:'Camminare'},{painDetails:{schemaVersion:1,onset:'Da ieri'}})));
 for(const [remove,code] of [['narrative','PROBLEM_NARRATIVE_SCHEMA_CHANGE'],['painDetails','PAIN_DETAILS_SCHEMA_CHANGE']]){
  const data={...created.data};delete data[remove];
  await assert.rejects(updateRecord(f.req,created.id,'PROBLEM',{expectedVersion:1,data}),(e:any)=>e.code===code);
  assert.equal(f.records.get(created.id).version,1);
 }
 const clearedData={...created.data,narrative:{schemaVersion:1}};delete clearedData.onset;
 const cleared:any=await updateRecord(f.req,created.id,'PROBLEM',{expectedVersion:1,data:clearedData});
 assert.equal(cleared.data.onset,undefined);assert.deepEqual(JSON.parse(JSON.stringify(cleared.data.narrative)),{schemaVersion:1});assert.equal(cleared.data.painDetails.onset,'Da ieri');
 const ordinary:any=await createRecord(f.req,pathId,'PROBLEM',detailBody({description:'Ordinario',onset:'Ieri'}));
 const ordinaryChanged:any=await updateRecord(f.req,ordinary.id,'PROBLEM',{expectedVersion:1,data:{description:'Ordinario aggiornato'}});
 assert.equal(ordinaryChanged.data.onset,undefined);assert.equal(ordinaryChanged.data.narrative,undefined);assert.equal(ordinaryChanged.data.painDetails,undefined);
});
test('narrative-only problems may acquire pain details without inferring generic or pain onset',async t=>{
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'PROBLEM',detailBody({narrative:{schemaVersion:1,activity:'Scale'}}));
 const saved:any=await updateRecord(f.req,created.id,'PROBLEM',{expectedVersion:1,data:{...created.data,painDetails:{schemaVersion:1}}});
 assert.equal(saved.data.narrative.activity,'Scale');assert.equal(saved.data.onset,undefined);assert.equal(saved.data.painDetails.onset,undefined);assert.equal(saved.data.painDetails.source,undefined);assert.equal(f.observations.size,0);
});
test('future narrative or mixed problem formats remain readable and block replacement, title and commands',async t=>{
 const variants=[{narrative:{schemaVersion:2}},{narrative:{schemaVersion:1,extraAnswer:'Preservare'}},{narrative:null},{narrative:{schemaVersion:1,activity:null}},{narrative:{schemaVersion:1},futureProvenance:{value:'Preservare'}},{narrative:{schemaVersion:1},painDetails:{schemaVersion:2}},{narrative:{schemaVersion:2},painDetails:{schemaVersion:1}},{narrative:{schemaVersion:1},painDetails:{schemaVersion:1},futureProvenance:'Preservare'}];
 for(const variant of variants){
  const f=fixture(t);const created:any=await createRecord(f.req,pathId,'PROBLEM',detailBody(narrativeData()));const record=f.records.get(created.id);record.data={...record.data,...variant};const before=JSON.parse(JSON.stringify(record.data));
  const loaded=await loadClinicalRecord(f.req,record.id);const dto:any=await recordDto(f.req,loaded.record,loaded.access);
  assert.deepEqual(JSON.parse(JSON.stringify(dto.data)),before);assert.equal(dto.capabilities.canEdit,false);assert.equal(dto.capabilities.canConfirm,false);
  for(const body of [{expectedVersion:1,data:narrativeData()},{expectedVersion:1,title:'Solo titolo'}])await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',body),(e:any)=>e.code==='UNSUPPORTED_PROBLEM_NARRATIVE_VERSION');
  for(const command of ['confirm','cancel'] as const)await assert.rejects(recordCommand(f.req,record.id,'PROBLEM',command,{operationId:randomUUID(),expectedVersion:1}),(e:any)=>e.code==='UNSUPPORTED_PROBLEM_NARRATIVE_VERSION');
  assert.equal(record.version,1);assert.deepEqual(JSON.parse(JSON.stringify(record.data)),before);assert.equal(f.observations.size,0);t.mock.restoreAll();
 }
});
test('narrative keeps author, path, status, flag and preexisting evaluation locks',async t=>{
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'PROBLEM',detailBody(narrativeData()));const record=f.records.get(created.id);
 record.authorUserId=randomUUID();await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:1,data:narrativeData()}),(e:any)=>e.code==='CLINICAL_ACCESS');record.authorUserId=userId;
 const saved:any=await updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:1,data:{...record.data,narrative:{schemaVersion:1,activity:'Scale'}}});
 assert.equal(saved.authorUserId,userId);assert.equal(saved.visibility,'CLINICAL');assert.equal(saved.patientId,patientId);assert.equal(saved.carePathId,pathId);assert.equal(saved.evaluationId,null);
 const {access}=await loadClinicalRecord(f.req,record.id);access.path.status='COMPLETED';await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:2,data:narrativeData()}),(e:any)=>e.statusCode===409);access.path.status='ACTIVE';
 for(const status of ['ARCHIVED','CANCELLED']){record.status=status;await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:2,data:narrativeData()}),(e:any)=>e.code==='RECORD_LOCKED');}record.status='CONFIRMED';
 record.evaluationId=evaluationId;f.evaluation.createdAt=new Date(2000,0,1);await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:2,data:narrativeData()}),(e:any)=>e.statusCode===409);
 t.mock.restoreAll();const disabled=fixture(t,{enabled:false});await assert.rejects(createRecord(disabled.req,pathId,'PROBLEM',detailBody(narrativeData())),(e:any)=>e.statusCode===409);assert.equal(disabled.observations.size,0);
});
test('changing and cancelling narrative leaves linked NRS, movement, goals and programs unchanged',async t=>{
 const f=fixture(t);const problem:any=await createRecord(f.req,pathId,'PROBLEM',detailBody(narrativeData()));
 const reading:any=await createRecord(f.req,pathId,'FINDING',painBody(painData({}, {problemId:problem.id,intensity:0,collectionState:'ABSENT'})));
 const movement:any=await createRecord(f.req,pathId,'FINDING',movementBody(movementData({problemId:problem.id})));
 const goal:any=await createRecord(f.req,pathId,'GOAL',detailBody({description:'Obiettivo clinico distinto',state:'NOT_STARTED'}));
 const before=[reading.id,movement.id,goal.id,programId].map(id=>JSON.parse(JSON.stringify(f.records.get(id).get({plain:true}))));
 const observation=JSON.parse(JSON.stringify(f.observations.get(reading.data.observationId).get({plain:true})));
 const changed:any=await updateRecord(f.req,problem.id,'PROBLEM',{expectedVersion:1,data:{...problem.data,narrative:{schemaVersion:1,activity:'Scale',patientGoal:'Camminare'}}});
 await recordCommand(f.req,problem.id,'PROBLEM','cancel',{operationId:randomUUID(),expectedVersion:changed.version});
 assert.equal(f.observations.size,1);assert.equal(f.records.size,5);
 assert.deepEqual([reading.id,movement.id,goal.id,programId].map(id=>JSON.parse(JSON.stringify(f.records.get(id).get({plain:true})))),before);
 assert.deepEqual(JSON.parse(JSON.stringify(f.observations.get(reading.data.observationId).get({plain:true}))),observation);
});


const stiffnessData=(stiffnessDetails:any={schemaVersion:1},extra:any={})=>({...detailData({schemaVersion:1,onset:'Esordio dolore',quality:[],notes:''}),narrative:{schemaVersion:1,activity:'Scale',patientGoal:''},stiffnessDetails,...extra});
test('problem stiffness creates and replays partial data without daily evaluation or other derived records',async t=>{
 const f=fixture(t,{old:true});const body=detailBody({stiffnessDetails:{schemaVersion:1,duration:1.5}});
 assert.equal((await getClinicalCapabilities(f.req)).problemSchemas?.stiffnessDetails,1);
 const first:any=await createRecord(f.req,pathId,'PROBLEM',body),replay:any=await createRecord(f.req,pathId,'PROBLEM',body);
 assert.equal(replay.id,first.id);assert.equal(first.status,'CONFIRMED');assert.equal(first.evaluationId,null);assert.equal(first.capabilities.canEdit,true);
 const loaded=await loadClinicalRecord(f.req,first.id);assert.deepEqual(JSON.parse(JSON.stringify(loaded.record.data)),body.data);
 for(const field of ['collectionState','source','reviewedOn','intensity','durationUnit'])assert.equal(first.data.stiffnessDetails[field],undefined);
 assert.equal(first.data.painDetails,undefined);assert.equal(first.data.narrative,undefined);assert.equal(f.observations.size,0);assert.equal(f.records.size,2);
 await assert.rejects(createRecord(f.req,pathId,'PROBLEM',{...body,data:{stiffnessDetails:{schemaVersion:1,duration:2}}}),(e:any)=>e.code==='OPERATION_CONFLICT');
});
test('stiffness enrichment preserves all original problem data, protects each extension and retains schema on clearing',async t=>{
 const f=fixture(t);const original=stiffnessData();delete (original as any).stiffnessDetails;
 const legacy:any=await createRecord(f.req,pathId,'PROBLEM',detailBody(original));
 const enriched:any=await updateRecord(f.req,legacy.id,'PROBLEM',{expectedVersion:1,data:{...legacy.data,stiffnessDetails:{schemaVersion:1,intensity:0,duration:0,durationUnit:'MINUTES',timing:[],notes:''}}});
 for(const key of Object.keys(original))assert.deepEqual(JSON.parse(JSON.stringify(enriched.data[key])),original[key as keyof typeof original]);
 const renamed:any=await updateRecord(f.req,legacy.id,'PROBLEM',{expectedVersion:2,title:'Solo titolo'});assert.deepEqual(renamed.data,enriched.data);assert.equal(renamed.version,3);
 for(const [remove,code] of [['stiffnessDetails','STIFFNESS_DETAILS_SCHEMA_CHANGE'],['painDetails','PAIN_DETAILS_SCHEMA_CHANGE'],['narrative','PROBLEM_NARRATIVE_SCHEMA_CHANGE']]){
  const data={...renamed.data};delete data[remove];
  await assert.rejects(updateRecord(f.req,renamed.id,'PROBLEM',{expectedVersion:3,data}),(e:any)=>e.code===code);assert.equal(f.records.get(renamed.id).version,3);
 }
 const cleared:any=await updateRecord(f.req,renamed.id,'PROBLEM',{expectedVersion:3,data:{...renamed.data,stiffnessDetails:{schemaVersion:1}}});
 assert.deepEqual(JSON.parse(JSON.stringify(cleared.data.stiffnessDetails)),{schemaVersion:1});assert.equal(cleared.data.priority,0);assert.deepEqual(cleared.data.painDetails,enriched.data.painDetails);assert.deepEqual(cleared.data.narrative,enriched.data.narrative);
 await assert.rejects(updateRecord(f.req,renamed.id,'PROBLEM',{expectedVersion:3,data:stiffnessData({schemaVersion:1,notes:'Versione obsoleta'})}),(e:any)=>e.code==='VERSION_CONFLICT');assert.equal(f.records.get(renamed.id).version,4);assert.equal(f.records.get(renamed.id).data.stiffnessDetails.notes,undefined);
 const ordinary:any=await createRecord(f.req,pathId,'PROBLEM',detailBody({description:'Ordinario',onset:'Ieri'}));
 const changed:any=await updateRecord(f.req,ordinary.id,'PROBLEM',{expectedVersion:1,data:{description:'Modificato'}});assert.equal(changed.data.onset,undefined);assert.equal(changed.data.stiffnessDetails,undefined);assert.equal(f.observations.size,0);
});
test('inactive stiffness duration, conditional text and explicit unit changes survive repeated updates',async t=>{
 const f=fixture(t);const original={schemaVersion:1,duration:1.5,durationUnit:'HOURS',durationState:'ENDED',onsetRecall:'KNOWN',onset:'Da tre giorni',timing:['OTHER'],timingOther:'Situazione',intensity:0,notes:''};
 let saved:any=await createRecord(f.req,pathId,'PROBLEM',detailBody(stiffnessData(original)));
 for(const change of [{frequency:'CONTINUOUS'},{frequency:'INTERMITTENT',timing:['ALWAYS','MORNING']},{timing:[],durationState:'UNKNOWN',onsetRecall:'UNKNOWN'},{durationState:'ONGOING',onsetRecall:'WITH_PAIN'},{durationState:'ENDED',durationUnit:'MINUTES'}]){
  saved=await updateRecord(f.req,saved.id,'PROBLEM',{expectedVersion:saved.version,data:{...saved.data,stiffnessDetails:{...saved.data.stiffnessDetails,...change}}});
  assert.equal(saved.data.stiffnessDetails.duration,1.5);assert.equal(saved.data.stiffnessDetails.onset,original.onset);assert.equal(saved.data.stiffnessDetails.timingOther,original.timingOther);assert.equal(saved.data.stiffnessDetails.notes,'');assert.equal(saved.data.stiffnessDetails.intensity,0);
 }
 assert.equal(saved.data.stiffnessDetails.durationUnit,'MINUTES');assert.equal(saved.data.painDetails.onset,'Esordio dolore');assert.equal(f.observations.size,0);
});
test('future stiffness or mixed problem formats remain visible and block replacement, title, confirmation and cancellation',async t=>{
 const variants=[{stiffnessDetails:{schemaVersion:2}},{stiffnessDetails:{schemaVersion:1,futureAnswer:'Preservare'}},{stiffnessDetails:null},{stiffnessDetails:{schemaVersion:1,duration:null}},{stiffnessDetails:{schemaVersion:1},futureProvenance:{value:'Preservare'}},{stiffnessDetails:{schemaVersion:1},painDetails:{schemaVersion:2}},{stiffnessDetails:{schemaVersion:1},narrative:{schemaVersion:2}},{stiffnessDetails:{schemaVersion:1},painDetails:{schemaVersion:1},narrative:{schemaVersion:1},futureProvenance:'Preservare'}];
 for(const variant of variants){
  const f=fixture(t);const created:any=await createRecord(f.req,pathId,'PROBLEM',detailBody({stiffnessDetails:{schemaVersion:1}}));const record=f.records.get(created.id);record.data={...record.data,...variant};const before=JSON.parse(JSON.stringify(record.data));
  const loaded=await loadClinicalRecord(f.req,record.id);const dto:any=await recordDto(f.req,loaded.record,loaded.access);assert.deepEqual(JSON.parse(JSON.stringify(dto.data)),before);assert.equal(dto.capabilities.canEdit,false);assert.equal(dto.capabilities.canConfirm,false);
  for(const body of [{expectedVersion:1,data:stiffnessData()},{expectedVersion:1,title:'Solo titolo'}])await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',body),(e:any)=>e.code==='UNSUPPORTED_STIFFNESS_DETAILS_VERSION');
  for(const command of ['confirm','cancel'] as const)await assert.rejects(recordCommand(f.req,record.id,'PROBLEM',command,{operationId:randomUUID(),expectedVersion:1}),(e:any)=>e.code==='UNSUPPORTED_STIFFNESS_DETAILS_VERSION');
  assert.equal(record.version,1);assert.deepEqual(JSON.parse(JSON.stringify(record.data)),before);assert.equal(f.observations.size,0);t.mock.restoreAll();
 }
});
test('stiffness preserves current author, path, status, flag and existing daily evaluation restrictions',async t=>{
 const f=fixture(t);const created:any=await createRecord(f.req,pathId,'PROBLEM',detailBody(stiffnessData()));const record=f.records.get(created.id);
 record.authorUserId=randomUUID();await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:1,data:stiffnessData()}),(e:any)=>e.code==='CLINICAL_ACCESS');record.authorUserId=userId;
 const saved:any=await updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:1,data:{...record.data,stiffnessDetails:{schemaVersion:1,source:'DOCUMENT'}}});
 assert.equal(saved.authorUserId,userId);assert.equal(saved.visibility,'CLINICAL');assert.equal(saved.patientId,patientId);assert.equal(saved.carePathId,pathId);assert.equal(saved.evaluationId,null);
 const {access}=await loadClinicalRecord(f.req,record.id);access.path.status='COMPLETED';await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:2,data:stiffnessData()}),(e:any)=>e.statusCode===409);access.path.status='ACTIVE';
 for(const status of ['ARCHIVED','CANCELLED']){record.status=status;await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:2,data:stiffnessData()}),(e:any)=>e.code==='RECORD_LOCKED');}record.status='CONFIRMED';
 record.evaluationId=evaluationId;f.evaluation.createdAt=new Date(2000,0,1);await assert.rejects(updateRecord(f.req,record.id,'PROBLEM',{expectedVersion:2,data:stiffnessData()}),(e:any)=>e.statusCode===409);
 t.mock.restoreAll();const disabled=fixture(t,{enabled:false});await assert.rejects(createRecord(disabled.req,pathId,'PROBLEM',detailBody(stiffnessData())),(e:any)=>e.statusCode===409);assert.equal(disabled.observations.size,0);
});
test('stiffness changes and cancellation never rewrite linked generic stiffness, NRS, movement, goals or another problem',async t=>{
 const f=fixture(t);const problem:any=await createRecord(f.req,pathId,'PROBLEM',detailBody(stiffnessData()));
 const other:any=await createRecord(f.req,pathId,'PROBLEM',detailBody(stiffnessData({schemaVersion:1,duration:10})));
 const reading:any=await createRecord(f.req,pathId,'FINDING',painBody(painData({}, {problemId:problem.id,intensity:0,collectionState:'ABSENT'})));
 const legacy:any=await createRecord(f.req,pathId,'FINDING',painBody({problemId:problem.id,code:'stiffness',source:'PATIENT',collectionState:'PRESENT',intensity:25,scale:'0_100'}));
 const movement:any=await createRecord(f.req,pathId,'FINDING',movementBody(movementData({problemId:problem.id})));
 const goal:any=await createRecord(f.req,pathId,'GOAL',detailBody({description:'Obiettivo clinico distinto',state:'NOT_STARTED'}));
 const ids=[other.id,reading.id,legacy.id,movement.id,goal.id,programId];const before=ids.map(id=>JSON.parse(JSON.stringify(f.records.get(id).get({plain:true}))));
 const observations=[...f.observations.values()].map(o=>JSON.parse(JSON.stringify(o.get({plain:true}))));assert.equal(observations.length,2);assert.equal(f.observations.get(legacy.data.observationId).unit,'score/100');
 const changed:any=await updateRecord(f.req,problem.id,'PROBLEM',{expectedVersion:1,data:{...problem.data,stiffnessDetails:{schemaVersion:1,intensity:0,duration:0,durationUnit:'HOURS',frequency:'CONTINUOUS'}}});
 await recordCommand(f.req,problem.id,'PROBLEM','cancel',{operationId:randomUUID(),expectedVersion:changed.version});
 assert.equal(f.observations.size,2);assert.equal(f.records.size,7);assert.deepEqual(ids.map(id=>JSON.parse(JSON.stringify(f.records.get(id).get({plain:true})))),before);
 assert.deepEqual([...f.observations.values()].map(o=>JSON.parse(JSON.stringify(o.get({plain:true})))),observations);
});

const completionBody=(data:any)=>({operationId:randomUUID(),title:'Raccolta strutturata',evaluationId,data});
test('structured symptoms and surface marks persist independently without producing observations',async t=>{
 const f=fixture(t);const data={clinicalDetails:{schemaVersion:1,sections:{swelling:{intensity:0},paresthesia:{}}},locationDetails:{schemaVersion:1,locations:{pain:{regionId:'front_left_knee',atlasVersion:'rehablo-body-regions-v1',marks:[]},problem:{marks:[]}}}};
 const created:any=await createRecord(f.req,pathId,'PROBLEM',completionBody(data));assert.deepEqual(created.data.clinicalDetails,data.clinicalDetails);assert.deepEqual(created.data.locationDetails,data.locationDetails);assert.equal(f.observations.size,0);
 await assert.rejects(updateRecord(f.req,created.id,'PROBLEM',{expectedVersion:1,data:{description:'Only narrative'}}),(e:any)=>e.code==='CLINICAL_SCHEMA_CHANGE');
 const renamed:any=await updateRecord(f.req,created.id,'PROBLEM',{expectedVersion:1,title:'Solo titolo'});assert.deepEqual(renamed.data.clinicalDetails,data.clinicalDetails);
 f.records.get(created.id).data.clinicalDetails.schemaVersion=2;assert.equal((await recordDto(f.req,f.records.get(created.id),(await loadClinicalRecord(f.req,created.id)).access)).capabilities.canEdit,false);
 await assert.rejects(updateRecord(f.req,created.id,'PROBLEM',{expectedVersion:2,title:'No'}),(e:any)=>e.code==='UNSUPPORTED_CLINICAL_SCHEMA');
});
test('structured examination trials retain zero, negative ROM and partial conditions without score observations',async t=>{
 const f=fixture(t);const data={code:'rom',source:'PROFESSIONAL',collectionState:'NOT_COLLECTED',assessment:{schemaVersion:1,kind:'rom',answers:{mode:'ACTIVE',trials:[{id:randomUUID(),side:'LEFT',value:-5},{id:randomUUID(),side:'RIGHT',value:0}]}}};
 const record:any=await createRecord(f.req,pathId,'FINDING',completionBody(data));assert.deepEqual(record.data.assessment,data.assessment);assert.equal(f.observations.size,0);
 await updateRecord(f.req,record.id,'FINDING',{expectedVersion:1,data:{...record.data,assessment:{...data.assessment,answers:{...data.assessment.answers,movement:'Estensione'}}}});
 await assert.rejects(updateRecord(f.req,record.id,'FINDING',{expectedVersion:2,data:{code:'pain',source:'PATIENT',collectionState:'PRESENT'}}),(e:any)=>e.code==='CLINICAL_SCHEMA_CHANGE');
 await recordCommand(f.req,record.id,'FINDING','confirm',{operationId:randomUUID(),expectedVersion:2});
 await assert.rejects(updateRecord(f.req,record.id,'FINDING',{expectedVersion:3,title:'No'}),(e:any)=>e.code==='RECORD_LOCKED');
});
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
test('template answers validate against the evaluation snapshot and never mutate the published template',async t=>{
 const f=fixture(t);f.evaluation.configurationSnapshot={items:[{code:'custom',fieldDefinitions:[{id:'distance',label:'Distanza',type:'number',min:0,max:10},{id:'note',label:'Nota',type:'text',required:true}]}]};
 const response={schemaVersion:1,templateItemCode:'custom',answers:{distance:0}};const data={code:'template_custom',source:'PROFESSIONAL',collectionState:'NOT_COLLECTED',templateResponse:response};
 const result:any=await createRecord(f.req,pathId,'FINDING',completionBody(data));assert.deepEqual(result.data.templateResponse,response);assert.equal(f.observations.size,0);
 for(const answers of [{distance:11},{distance:'2'},{forged:'No'}])await assert.rejects(createRecord(f.req,pathId,'FINDING',completionBody({...data,templateResponse:{...response,answers}})));
 assert.equal(f.evaluation.configurationSnapshot.items[0].fieldDefinitions[0].max,10);
});
test('comparison snapshots keep incompatible and missing rows without inventing differences',async t=>{
 const f=fixture(t);const first=randomUUID(),second=randomUUID();const base={patientId,evaluationId,operatorId:userId,metricCode:'strength',value:0,unit:'N',side:'LEFT',aggregation:'SINGLE',quality:'GOOD',effectiveDateTime:new Date('2026-01-02'),provenance:'MANUAL',metadata:{method:'DYNAMOMETER'}};
 f.observations.set(first,row({id:first,...base}));f.observations.set(second,row({id:second,...base,value:15,unit:'kg'}));const data={code:'comparison',source:'PROFESSIONAL',collectionState:'PRESENT',comparison:{schemaVersion:1,observationIds:[first,second],referenceObservationId:first}};
 const created:any=await createRecord(f.req,pathId,'FINDING',completionBody(data));assert.equal(created.data.comparison.snapshots.length,2);assert.notEqual(created.data.comparison.snapshots[0].comparisonKey,created.data.comparison.snapshots[1].comparisonKey);assert.equal(created.data.comparison.snapshots[0].value,0);assert.equal(created.data.comparison.percentage,undefined);
 f.observations.delete(second);f.observations.get(first).value=77;const updated:any=await updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,title:'Riletto'});assert.equal(updated.data.comparison.snapshots[0].value,0);assert.equal(updated.data.comparison.snapshots[1].status,'UNAVAILABLE');
 const foreign=randomUUID();f.observations.set(foreign,row({...base,id:foreign,patientId:randomUUID()}));await assert.rejects(createRecord(f.req,pathId,'FINDING',completionBody({...data,comparison:{schemaVersion:1,observationIds:[foreign]}})),(e:any)=>e.statusCode===404);
 await assert.rejects(createRecord(f.req,pathId,'FINDING',completionBody({...data,comparison:{...data.comparison,snapshots:[]}})));
});
test('video annotations reference originals in the same path and preserve partial normalized 2D marks',async t=>{
 const f=fixture(t);const rawId=randomUUID();f.rawFiles.set(rawId,row({id:rawId,tenantId:userId,uploadedBy:userId,mimeType:'video/mp4',originalName:'original.mp4',sizeBytes:30,checksumSha256:'hash'}));
 const target:any=await createRecord(f.req,pathId,'DOCUMENT',completionBody({rawFileId:rawId,documentType:'VIDEO'}));
 const annotation={id:randomUUID(),kind:'ANGLE',atSeconds:0,points:[{x:0,y:0},{x:0.5,y:1},{x:1,y:0}]};
 const source:any=await createRecord(f.req,pathId,'DOCUMENT',completionBody({rawFileId:rawId,documentType:'VIDEO',videoAnalysis:{schemaVersion:1,annotations:[annotation],comparison:{documentId:target.id,syncOffsetSeconds:0}}}));assert.deepEqual(source.data.videoAnalysis.annotations,[annotation]);assert.equal(f.observations.size,0);
 await assert.rejects(updateRecord(f.req,source.id,'DOCUMENT',{expectedVersion:1,data:{videoAnalysis:{schemaVersion:1,comparison:{documentId:source.id,syncOffsetSeconds:1}}}}));
 f.records.get(target.id).carePathId=randomUUID();await assert.rejects(updateRecord(f.req,source.id,'DOCUMENT',{expectedVersion:1,data:{videoAnalysis:{schemaVersion:1,comparison:{documentId:target.id,syncOffsetSeconds:1}}}}));
});

const trialRecordData=(trialId:string,extra:any={})=>({code:'rom',source:'PROFESSIONAL',collectionState:'PRESENT',region:'front_left_knee',assessment:{schemaVersion:1,kind:'rom',answers:{movement:'Estensione',mode:'ACTIVE',trials:[{id:trialId,side:'LEFT',value:0,source:'MANUAL',reviewedOn:'2026-01-03',quality:'VALID',position:'SUPINE',stabilization:'Supporto distale',protocol:'Goniometria estensione v1',method:'Goniometro'}]}},...extra});
test('assessment comparison saves source identity and frozen trial values, including zero and incompatible rows',async t=>{
 const f=fixture(t),trialId=randomUUID();const source:any=await createRecord(f.req,pathId,'FINDING',completionBody(trialRecordData(trialId)));
 const trial2=randomUUID(),secondData=trialRecordData(trial2);secondData.assessment.answers.trials[0].method='Altro metodo';
 const second:any=await createRecord(f.req,pathId,'FINDING',completionBody(secondData));
 const reference={findingId:source.id,trialId};const body=completionBody({code:'comparison',source:'PROFESSIONAL',collectionState:'PRESENT',comparison:{schemaVersion:1,assessmentTrials:[reference,{findingId:second.id,trialId:trial2}],referenceAssessmentTrial:reference}});
 const result:any=await createRecord(f.req,pathId,'FINDING',body);assert.deepEqual(result.data.comparison.observationIds,[]);const snapshots=result.data.comparison.snapshots;assert.equal(snapshots[0].sourceKind,'ASSESSMENT_TRIAL');assert.equal(snapshots[0].sourceVersion,1);assert.equal(snapshots[0].value,0);assert.equal(snapshots[0].status,'AVAILABLE');assert.equal(snapshots[0].unit,'°');assert.notEqual(snapshots[0].comparisonKey,snapshots[1].comparisonKey);assert.equal(f.observations.size,0);
 f.records.get(source.id).data.assessment.answers.trials[0].value=15;f.records.get(source.id).version=2;
 const updated:any=await updateRecord(f.req,result.id,'FINDING',{expectedVersion:1,title:'Confronto storico'});assert.equal(updated.data.comparison.snapshots[0].value,0);assert.equal(updated.data.comparison.snapshots[0].status,'INVALID');assert.match(updated.data.comparison.snapshots[0].reason,/fonte è cambiata/);
 f.records.delete(second.id);const missing:any=await updateRecord(f.req,result.id,'FINDING',{expectedVersion:2,title:'Confronto con fonte non disponibile'});assert.equal(missing.data.comparison.snapshots[1].status,'UNAVAILABLE');
 await assert.rejects(updateRecord(f.req,result.id,'FINDING',{expectedVersion:3,data:{...result.data,comparison:{schemaVersion:1,observationIds:[randomUUID()]}}}),(e:any)=>e.code==='CLINICAL_SCHEMA_CHANGE');
});
test('incomplete trials remain visible as invalid comparison rows and unknown/private/cross-patient sources cannot escape scope',async t=>{
 const f=fixture(t),trialId=randomUUID(),data=trialRecordData(trialId);delete (data.assessment.answers.trials[0] as any).protocol;
 const source:any=await createRecord(f.req,pathId,'FINDING',completionBody(data));const compare=(id=source.id)=>completionBody({code:'comparison',source:'PROFESSIONAL',collectionState:'PRESENT',comparison:{schemaVersion:1,assessmentTrials:[{findingId:id,trialId}]}});
 const result:any=await createRecord(f.req,pathId,'FINDING',compare());assert.equal(result.data.comparison.snapshots[0].status,'INVALID');assert.match(result.data.comparison.snapshots[0].reason,/protocollo/);assert.equal(result.data.comparison.snapshots[0].value,0);
 await assert.rejects(createRecord(f.req,pathId,'FINDING',{...compare(),visibility:'OPERATIONAL'}),(e:any)=>e.statusCode===403);
 f.records.get(source.id).patientId=randomUUID();await assert.rejects(createRecord(f.req,pathId,'FINDING',compare()),(e:any)=>e.statusCode===404);f.records.get(source.id).patientId=patientId;
 await assert.rejects(createRecord(f.req,pathId,'FINDING',compare(randomUUID())),(e:any)=>e.statusCode===404);
 f.evaluation.userId=randomUUID();await assert.rejects(createRecord(f.req,pathId,'FINDING',compare()));
});
test('operational comparisons accept operational sources but reject clinical observation snapshots',async t=>{
 const f=fixture(t),observationId=randomUUID();f.observations.set(observationId,row({id:observationId,patientId,evaluationId,operatorId:userId,metricCode:'force',value:3,unit:'N',side:'LEFT',aggregation:'SINGLE',quality:'GOOD',provenance:'MANUAL',metadata:{}}));
 const body={...completionBody({code:'comparison',source:'PROFESSIONAL',collectionState:'PRESENT',comparison:{schemaVersion:1,observationIds:[observationId]}}),visibility:'OPERATIONAL'};
 await assert.rejects(createRecord(f.req,pathId,'FINDING',body),(e:any)=>e.statusCode===403);f.evaluation.clinicalVisibility='OPERATIONAL';
 const result:any=await createRecord(f.req,pathId,'FINDING',body);assert.equal(result.visibility,'OPERATIONAL');assert.equal(result.data.comparison.snapshots[0].sourceVisibility,'OPERATIONAL');
});

test('trial comparison requires visibility of each source evaluation independently of the destination',async t=>{
 const f=fixture(t),trialId=randomUUID();const source:any=await createRecord(f.req,pathId,'FINDING',completionBody(trialRecordData(trialId)));
 const otherId=randomUUID(),other=row({id:otherId,patientId,carePathId:pathId,userId:randomUUID(),status:'DRAFT',clinicalVisibility:'CLINICAL'});f.records.get(source.id).evaluationId=otherId;
 t.mock.method(Evaluation,'schema',()=>({findByPk:async(id:string)=>id===evaluationId?f.evaluation:id===otherId?other:null}));
 const compare=()=>completionBody({code:'comparison',source:'PROFESSIONAL',collectionState:'PRESENT',comparison:{schemaVersion:1,assessmentTrials:[{findingId:source.id,trialId}]}});
 await assert.rejects(createRecord(f.req,pathId,'FINDING',compare()),(e:any)=>e.statusCode===404);
 other.status='COMPLETED';const allowed:any=await createRecord(f.req,pathId,'FINDING',compare());assert.equal(allowed.data.comparison.snapshots[0].value,0);
 other.carePathId=randomUUID();await assert.rejects(createRecord(f.req,pathId,'FINDING',compare()),(e:any)=>e.statusCode===404);other.carePathId=pathId;
 other.patientId=randomUUID();await assert.rejects(createRecord(f.req,pathId,'FINDING',compare()),(e:any)=>e.statusCode===404);
});

test('program category change and restoration roundtrip preserves inactive details without changing ordinary items',async t=>{
 const f=fixture(t),entry=randomUUID(),details={schemaVersion:1,exercise:{tempo:'3:1:3'},manual:{method:'Dato precedente'},education:{materials:'Foglio'}};
 let result:any=await createRecord(f.req,pathId,'PROGRAM',{operationId:randomUUID(),title:'Programma',visibility:'OPERATIONAL',data:{discipline:'PHYSIO',items:[{id:entry,category:'EXERCISE',title:'Attività',details}]}});
 for(const category of ['MANUAL_THERAPY','EDUCATION','EXERCISE']){result=await updateRecord(f.req,result.id,'PROGRAM',{expectedVersion:result.version,data:{...result.data,items:[{...result.data.items[0],category}]}});assert.deepEqual(result.data.items[0].details,details);}
 const ordinary:any=await createRecord(f.req,pathId,'PROGRAM',{operationId:randomUUID(),title:'Ordinario',visibility:'OPERATIONAL',data:{discipline:'PHYSIO',items:[{id:randomUUID(),category:'EXERCISE',title:'Attività ordinaria',reps:0}]}});assert.equal(ordinary.data.items[0].details,undefined);assert.equal(ordinary.data.items[0].reps,0);assert.equal(f.program.data.items[0].reps,8);assert.equal(f.observations.size,0);
});


function reassessmentFixture(t:any,sourceData:any={code:'stiffness',source:'PATIENT',collectionState:'PRESENT',intensity:4,side:'LEFT'}){
 const f=fixture(t),sourceEvaluationId=randomUUID(),sourceId=randomUUID();
 const sourceEvaluation=row({...f.evaluation.get({plain:true}),id:sourceEvaluationId,status:'COMPLETED',createdAt:new Date(2026,0,1)});
 t.mock.method(Evaluation,'schema',()=>({findByPk:async(id:string)=>id===evaluationId?f.evaluation:id===sourceEvaluationId?sourceEvaluation:null}));
 const source=row({id:sourceId,carePathId:pathId,patientId,structureId,authorUserId:userId,kind:'FINDING',title:'Fonte precedente',status:'CONFIRMED',visibility:'CLINICAL',version:3,evaluationId:sourceEvaluationId,parentId:null,data:structuredClone(sourceData)});
 f.records.set(sourceId,source);
 const reassessment={schemaVersion:1,sourceVersion:3,sourceField:'intensity',conditionsConfirmed:true};
 const body={operationId:randomUUID(),title:'Rivalutazione',evaluationId,parentId:sourceId,data:{...sourceData,intensity:0,reassessment}};
 return {...f,source,sourceId,sourceEvaluation,body};
}
test('inline reassessment preserves the source and retry creates only one zero-valued current row',async t=>{
 const f=reassessmentFixture(t),before=structuredClone(f.source.get({plain:true}));
 const result:any=await createRecord(f.req,pathId,'FINDING',f.body),replay:any=await createRecord(f.req,pathId,'FINDING',f.body);
 assert.equal(result.parentId,f.sourceId);assert.equal(result.data.intensity,0);assert.equal(result.data.reassessment.sourceVersion,3);
 assert.equal(replay.id,result.id);assert.equal(f.records.size,3);assert.equal(f.observations.size,1);assert.deepEqual(f.source.get({plain:true}),before);
 const observation=[...f.observations.values()][0];assert.equal(observation.value,0);assert.equal(observation.evaluationId,evaluationId);assert.equal(observation.metadata.clinicalReassessment.conditionsConfirmed,true);
 const corrected:any=await updateRecord(f.req,result.id,'FINDING',{expectedVersion:1,data:{...result.data,intensity:1}});
 assert.equal(corrected.parentId,f.sourceId);assert.equal(corrected.data.reassessment.sourceVersion,3);assert.deepEqual(f.source.get({plain:true}),before);
});
test('inline saves protect source version, visibility, original evaluation and parent identity',async t=>{
 const f=reassessmentFixture(t),before=f.records.size;
 const attempts=[
  {...f.body,data:{...f.body.data,reassessment:{...f.body.data.reassessment,sourceVersion:2}}},
  {...f.body,parentId:undefined},
  {...f.body,parentId:programId},
  {...f.body,visibility:'OPERATIONAL'},
  {...f.body,evaluationId:f.source.evaluationId},
  {...f.body,data:{...f.body.data,code:'other'}}
 ];
 for(const body of attempts)await assert.rejects(createRecord(f.req,pathId,'FINDING',body));
 assert.equal(f.records.size,before);assert.equal(f.observations.size,0);
 f.source.status='CANCELLED';await assert.rejects(createRecord(f.req,pathId,'FINDING',f.body));f.source.status='CONFIRMED';
 f.source.carePathId=randomUUID();await assert.rejects(createRecord(f.req,pathId,'FINDING',f.body));f.source.carePathId=pathId;
 const changedOperation={...f.body,data:{...f.body.data,reassessment:{...f.body.data.reassessment,conditionsConfirmed:false}}};
 const first:any=await createRecord(f.req,pathId,'FINDING',changedOperation);
 assert.equal(first.data.reassessment.conditionsConfirmed,false);
 await assert.rejects(createRecord(f.req,pathId,'FINDING',f.body),(error:any)=>error.code==='OPERATION_CONFLICT');
});
test('structured reassessment requires a real trial and numeric field and stores a new trial identity',async t=>{
 const trialId=randomUUID(),nextTrial=randomUUID(),sourceData={code:'rom',source:'PROFESSIONAL',collectionState:'PRESENT',assessment:{schemaVersion:1,kind:'rom',answers:{mode:'ACTIVE',trials:[{id:trialId,side:'LEFT',value:5}]}}};
 const f=reassessmentFixture(t,sourceData);
 const data={...sourceData,assessment:{...sourceData.assessment,answers:{mode:'ACTIVE',trials:[{id:nextTrial,side:'LEFT',value:0}]}},reassessment:{schemaVersion:1,sourceVersion:3,sourceField:'value',sourceTrialId:trialId,conditionsConfirmed:true}};
 const body={...f.body,data};const created:any=await createRecord(f.req,pathId,'FINDING',body);
 assert.equal(created.data.assessment.answers.trials[0].id,nextTrial);assert.equal(created.data.assessment.answers.trials[0].value,0);assert.equal(f.source.data.assessment.answers.trials[0].value,5);assert.equal(f.observations.size,0);
 for(const change of [{sourceTrialId:randomUUID()},{sourceField:'side'},{sourceField:'invented'},{sourceTrialId:undefined}])await assert.rejects(createRecord(f.req,pathId,'FINDING',{...body,operationId:randomUUID(),data:{...data,reassessment:{...data.reassessment,...change}}}));
 const old=structuredClone(f.source.data);const updated:any=await updateRecord(f.req,created.id,'FINDING',{expectedVersion:1,data:{...created.data,assessment:{...created.data.assessment,answers:{...created.data.assessment.answers,trials:[{id:nextTrial,value:1}]}}}});
 assert.equal(updated.data.assessment.answers.trials[0].value,1);assert.deepEqual(f.source.data,old);
});
test('template option changes survive draft save and publication without rewriting evaluation snapshots',async t=>{
 const f=fixture(t),initial={code:'pain',group:'SYMPTOMS',label:'Dolore',visibility:'PRIMARY',order:0,fields:[]};
 const template=row({id:randomUUID(),ownerUserId:userId,structureId,name:'Modello',scope:'PERSONAL',status:'DRAFT',version:1,data:{items:[initial]}});
 f.evaluation.configurationSnapshot=structuredClone(template.data);
 t.mock.method(EvaluationTemplate,'schema',()=>({findOne:async()=>template}));
 const item={...initial,reference:{type:'FIRST'},reassessment:{repropose:false,showDifference:true,showPercentage:false}};
 await updateTemplate(f.req,template.id,{expectedVersion:1,data:{items:[item]}});
 assert.deepEqual(template.data.items[0].reassessment,item.reassessment);assert.equal(template.data.items[0].reference.type,'FIRST');
 await updateTemplate(f.req,template.id,{expectedVersion:2,operationId:randomUUID()},'publish');
 assert.equal(template.status,'PUBLISHED');assert.deepEqual(f.evaluation.configurationSnapshot,{items:[initial]});
 await assert.rejects(updateTemplate(f.req,template.id,{expectedVersion:3,data:{items:[]}}),(error:any)=>error.code==='TEMPLATE_IMMUTABLE');
});

test('pain reassessment retains editable capabilities, zero and server links while source stays frozen',async t=>{
 const sourceData={code:'pain_nrs',source:'PATIENT',collectionState:'PRESENT',intensity:4,side:'LEFT',scale:'0_10',pain:{schemaVersion:1,contextType:'REST',observedOn:'2026-01-02'}};
 const f=reassessmentFixture(t,sourceData),body={...f.body,data:{...f.body.data,pain:{...sourceData.pain,observedOn:'2026-12-01'}}};
 const saved:any=await createRecord(f.req,pathId,'FINDING',body);assert.equal(saved.capabilities.canEdit,true);assert.ok(saved.data.observationId);
 const originalData=structuredClone(f.source.data),editData={...saved.data,intensity:2};delete editData.observationId;
 const changed:any=await updateRecord(f.req,saved.id,'FINDING',{expectedVersion:1,data:editData});
 assert.equal(changed.capabilities.canEdit,true);assert.equal(changed.parentId,f.sourceId);assert.deepEqual(changed.data.reassessment,body.data.reassessment);
 assert.deepEqual(f.source.data,originalData);assert.equal(f.observations.size,2);
 const future=f.records.get(saved.id);future.data.reassessment.schemaVersion=2;
 const {access}=await loadClinicalRecord(f.req,saved.id),dto:any=await recordDto(f.req,future,access);
 assert.equal(dto.capabilities.canEdit,false);await assert.rejects(updateRecord(f.req,saved.id,'FINDING',{expectedVersion:2,title:'No strip'}));
});


test('successful inline save can replay after source changes but a new stale operation still conflicts',async t=>{
 const f=reassessmentFixture(t),saved:any=await createRecord(f.req,pathId,'FINDING',f.body),sourceBefore=structuredClone(f.source.get({plain:true}));
 f.source.version++;f.source.data.intensity=8;
 const replay:any=await createRecord(f.req,pathId,'FINDING',f.body);
 assert.equal(replay.id,saved.id);assert.equal(replay.data.intensity,0);assert.equal(replay.data.reassessment.sourceVersion,sourceBefore.version);assert.equal(f.observations.size,1);
 await assert.rejects(createRecord(f.req,pathId,'FINDING',{...f.body,operationId:randomUUID()}),(error:any)=>error.code==='VERSION_CONFLICT');
 const current=f.records.get(saved.id);current.status='CONFIRMED';
 const locked:any=await createRecord(f.req,pathId,'FINDING',f.body);assert.equal(locked.capabilities.canEdit,false);assert.equal(locked.status,'CONFIRMED');
 f.source.authorUserId=randomUUID();f.source.status='DRAFT';f.sourceEvaluation.status='DRAFT';
 await assert.rejects(createRecord(f.req,pathId,'FINDING',f.body),(error:any)=>error.statusCode===404);
});
test('today correction survives changed source while comparison excludes that stale reference',async t=>{
 const f=reassessmentFixture(t),saved:any=await createRecord(f.req,pathId,'FINDING',f.body);
 f.source.version++;f.source.data.intensity=7;
 const changed:any=await updateRecord(f.req,saved.id,'FINDING',{expectedVersion:1,data:{...saved.data,intensity:2,notes:'Nota odierna conservata'}});
 assert.equal(changed.data.intensity,2);assert.equal(changed.data.notes,'Nota odierna conservata');assert.equal(changed.data.reassessment.sourceVersion,3);
 assert.equal(f.source.version,4);assert.equal(f.source.data.intensity,7);
 const comparison:any=await createRecord(f.req,pathId,'FINDING',{operationId:randomUUID(),title:'Confronto',evaluationId,data:{code:'comparison',source:'PROFESSIONAL',collectionState:'NOT_COLLECTED',comparison:{schemaVersion:1,observationIds:[changed.data.observationId]}}});
 assert.equal(comparison.data.comparison.snapshots[0].status,'INVALID');assert.match(comparison.data.comparison.snapshots[0].reason,/fonte della rivalutazione/);
 assert.equal(comparison.data.comparison.snapshots[0].value,2);
 await assert.rejects(updateRecord(f.req,changed.id,'FINDING',{expectedVersion:2,data:{...changed.data,reassessment:{...changed.data.reassessment,sourceVersion:4}}}),(error:any)=>error.code==='CLINICAL_SCHEMA_CHANGE');
});
test('structured reassessment comparison detects a changed parent without changing either trial result',async t=>{
 const trialId=randomUUID(),nextTrial=randomUUID(),trial={id:trialId,side:'LEFT',value:5,quality:'VALID',position:'SUPINE',source:'MANUAL',reviewedOn:'2026-01-03',stabilization:'Supporto distale',protocol:'Protocollo raccolto',method:'Goniometro'};
 const sourceData={code:'rom',source:'PROFESSIONAL',collectionState:'PRESENT',region:'front_left_knee',assessment:{schemaVersion:1,kind:'rom',answers:{mode:'ACTIVE',movement:'Flessione',trials:[trial]}}};
 const f=reassessmentFixture(t,sourceData),data={...sourceData,assessment:{...sourceData.assessment,answers:{...sourceData.assessment.answers,trials:[{...trial,id:nextTrial,value:0}]}},reassessment:{schemaVersion:1,sourceVersion:3,sourceField:'value',sourceTrialId:trialId,conditionsConfirmed:true}};
 const saved:any=await createRecord(f.req,pathId,'FINDING',{...f.body,data});
 f.source.version++;f.source.data.assessment.answers.trials[0].value=8;
 const edited:any=await updateRecord(f.req,saved.id,'FINDING',{expectedVersion:1,title:'Nota nel titolo'});assert.equal(edited.data.assessment.answers.trials[0].value,0);
 const comparison:any=await createRecord(f.req,pathId,'FINDING',{operationId:randomUUID(),title:'Confronto',evaluationId,data:{code:'comparison',source:'PROFESSIONAL',collectionState:'NOT_COLLECTED',comparison:{schemaVersion:1,observationIds:[],assessmentTrials:[{findingId:edited.id,trialId:nextTrial}]}}});
 assert.equal(comparison.data.comparison.snapshots[0].status,'INVALID');assert.match(comparison.data.comparison.snapshots[0].reason,/fonte della rivalutazione/);assert.equal(comparison.data.comparison.snapshots[0].value,0);
 assert.equal(f.source.data.assessment.answers.trials[0].value,8);
});
