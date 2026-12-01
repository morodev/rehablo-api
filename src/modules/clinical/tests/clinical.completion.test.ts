import assert from 'node:assert/strict';
import test from 'node:test';
import catalog from '../clinical.assessment.catalog.js';
import {validateClinicalDetails,validateAssessment,validateLocationDetails,validatePatientHistory,validateVideoAnalysis,validateFieldDefinitions,assertTemplateResponseSnapshot} from '../services/clinical.completion.policy.js';
import {validateRecordData,validateTemplate,comparableKey,assertCompletionUpdate,supportsCompletionData} from '../services/clinical.policy.js';
import {migratePatientHistoryTenant} from '../services/clinical.history.migration.js';
import {assessmentTrialSnapshot,assessmentTrialRowId} from '../services/clinical.assessment-comparison.js';
import {validateComparison} from '../services/clinical.completion.policy.js';
const id='11111111-1111-4111-8111-111111111111';
test('all catalog schemas accept partial input and reject unsupported keys without inferring answers',()=>{
 for(const [kind,schema]of Object.entries(catalog.schemas)){
  if(schema.scope==='PROBLEM'){assert.deepEqual(validateClinicalDetails({schemaVersion:1,sections:{[kind]:{}}}),{schemaVersion:1,sections:{[kind]:{}}});assert.throws(()=>validateClinicalDetails({schemaVersion:1,sections:{[kind]:{unknown:true}}}));}
  if(schema.scope==='FINDING'){assert.deepEqual(validateAssessment({schemaVersion:1,kind,answers:{}}),{schemaVersion:1,kind,answers:{}});assert.throws(()=>validateAssessment({schemaVersion:1,kind,answers:{unknown:true}}));}
 }
 assert.throws(()=>validateClinicalDetails({schemaVersion:2,sections:{}}));assert.throws(()=>validateClinicalDetails({schemaVersion:1,sections:{rom:{}}}));assert.throws(()=>validateAssessment({schemaVersion:1,kind:'swelling',answers:{}}));
});
test('assessment validators preserve zero, negative ROM, retained answers and typed records',()=>{
 const answers={mode:'ACTIVE',trials:[{id,side:'LEFT',value:-4}]};assert.deepEqual(validateAssessment({schemaVersion:1,kind:'rom',answers}).answers,answers);
 assert.throws(()=>validateAssessment({schemaVersion:1,kind:'rom',answers:{trials:[{id,value:0},{id,value:1}]}}));
 assert.throws(()=>validateAssessment({schemaVersion:1,kind:'strength',answers:{measurementMethod:'MANUAL',trials:[{id,value:6}]}}));
 for(const input of [null,NaN,Infinity,'2'])assert.throws(()=>validateClinicalDetails({schemaVersion:1,sections:{swelling:{intensity:input}}}));
 assert.equal(validateClinicalDetails({schemaVersion:1,sections:{swelling:{intensity:0,intensityReason:'UNKNOWN'}}}).sections.swelling.intensity,0);
});
test('versioned location scopes retain independent marks and reject malformed mesh references',()=>{
 const anchor={meshId:'rehablo-mesh-75041-150000-b6d870d0',atlasVersion:'rehablo-body-regions-v1',faceIndex:0,barycentric:[0,0.5,0.5]};const mark={id:'mark-1',kind:'point',anchors:[anchor]};
 const data={schemaVersion:1,locations:{pain:{regionId:'front_left_knee',atlasVersion:'rehablo-body-regions-v1',regionAnchor:anchor,marks:[mark]},scar:{marks:[]}}};assert.deepEqual(validateLocationDetails(data),data);
 for(const bad of [{...anchor,barycentric:[1,1,1]},{...anchor,faceIndex:-1},{...anchor,faceIndex:150000},{...anchor,atlasVersion:'future'}])assert.throws(()=>validateLocationDetails({schemaVersion:1,locations:{pain:{marks:[{...mark,anchors:[bad]}]}}}));
 assert.throws(()=>validateLocationDetails({schemaVersion:1,locations:{pain:{regionId:'unknown',atlasVersion:'rehablo-body-regions-v1'}}}));assert.throws(()=>validateLocationDetails({schemaVersion:1,locations:{pain:{marks:[mark,mark]}}}));
});
test('history states and record identities are distinct and never infer absence or move legacy text',()=>{
 const record={id,title:'Voce',periodRecall:'UNKNOWN',period:'Periodo conservato',source:'CAREGIVER',reviewedOn:'2024-02-29'};
 const data={schemaVersion:1,categories:{surgery:{state:'NONE_REPORTED',records:[record]},admissions:{state:'UNKNOWN'}}};assert.deepEqual(validatePatientHistory(data),data);
 for(const reviewedOn of ['2025-02-29','01/12/2026'])assert.throws(()=>validatePatientHistory({schemaVersion:1,categories:{conditions:{reviewedOn}}}));
 assert.throws(()=>validatePatientHistory({schemaVersion:1,categories:{conditions:{records:[{id,title:''}]}}}));assert.throws(()=>validatePatientHistory({schemaVersion:1,categories:{invented:{}}}));
});
test('typed findings cannot create implicit scalar observations or erase understood extensions',()=>{
 const assessment={schemaVersion:1,kind:'rom',answers:{}};const finding={code:'rom',source:'PROFESSIONAL',collectionState:'NOT_COLLECTED',assessment};
 assert.equal(validateRecordData('FINDING',finding).intensity,null);
 for(const extra of [{intensity:0},{observationId:id},{pain:{schemaVersion:1}},{templateResponse:{schemaVersion:1,templateItemCode:'x',answers:{}}}])assert.throws(()=>validateRecordData('FINDING',{...finding,...extra}));
 assert.throws(()=>assertCompletionUpdate('FINDING',finding,{code:'plain'}));assert.equal(supportsCompletionData('FINDING',{...finding,assessment:{schemaVersion:2,kind:'rom',answers:{}}}),false);
});
test('template definitions and snapshot answers reject changed options, bounds and invalid dates',()=>{
 const definitions=[{id:'choice',label:'Scelta',type:'multi',options:[{value:'A',label:'Prima'}]},{id:'number',label:'Numero',type:'number',min:0,max:10},{id:'day',label:'Data',type:'date'}];assert.deepEqual(validateFieldDefinitions(definitions),definitions);
 const snapshot={items:[{code:'custom',fieldDefinitions:definitions}]};assert.doesNotThrow(()=>assertTemplateResponseSnapshot({templateItemCode:'custom',answers:{number:0,choice:[],day:'2024-02-29'}},snapshot));
 for(const answers of [{choice:['B']},{number:-1},{day:'2025-02-29'},{unknown:'x'}])assert.throws(()=>assertTemplateResponseSnapshot({templateItemCode:'custom',answers},snapshot));
 assert.throws(()=>validateFieldDefinitions([{id:'field',label:'Testo',type:'text',min:0}]));assert.throws(()=>validateFieldDefinitions([{id:'field',label:'Numero',type:'number',min:10,max:0}]));
});
test('video annotations are normalized original-frame coordinates without derived clinical measures',()=>{
 const a={id,kind:'ANGLE',atSeconds:0,points:[{x:0,y:0},{x:0.5,y:1},{x:1,y:0}]};assert.deepEqual(validateVideoAnalysis({schemaVersion:1,annotations:[a]}),{schemaVersion:1,annotations:[a]});
 assert.throws(()=>validateVideoAnalysis({schemaVersion:1,annotations:[{...a,angle:30}]}));assert.throws(()=>validateVideoAnalysis({schemaVersion:1,annotations:[{...a,points:[{x:2,y:0}]}]}));assert.throws(()=>validateVideoAnalysis({schemaVersion:1,annotations:[{...a,atSeconds:-1}]}));
});
test('patient history migration is additive, tenant scoped and transaction bound',async()=>{
 const calls:string[]=[];const transaction={} as any;const database={query:async(sql:string,options:any)=>{assert.equal(options.transaction,transaction);calls.push(sql);}} as any;
 await migratePatientHistoryTenant(database,'rehablo_11111111111141118111111111111111',transaction);assert.equal(calls.length,1);assert.match(calls[0],/CREATE TABLE IF NOT EXISTS/);assert.match(calls[0],/"patientId" UUID PRIMARY KEY REFERENCES/);assert.doesNotMatch(calls[0],/UPDATE |DELETE |DROP |care_paths|clinical_records/);
});
test('program category details and performed series remain typed and do not infer a treatment dose',()=>{
 const program={discipline:'PHYSIO',items:[{id,category:'INSTRUMENTAL_THERAPY',title:'Raccolta esplicita',details:{schemaVersion:1,instrumental:{level:0,phases:[{durationMinutes:0,setting:'Da verificare'}]}}}]};
 assert.deepEqual(validateRecordData('PROGRAM',program).items[0].details,program.items[0].details);
 assert.throws(()=>validateRecordData('PROGRAM',{...program,discipline:'PT'}));assert.deepEqual(validateRecordData('PROGRAM',{discipline:'PT',items:[{id,category:'EXERCISE',title:'Esercizio',details:{schemaVersion:1,manual:{method:'Dato precedente conservato'}}}]}).items[0].details,{schemaVersion:1,manual:{method:'Dato precedente conservato'}});
 const result={itemId:id,status:'PARTIAL',details:{schemaVersion:1,actual:'Ridotta durata',minutes:0},sets:[{load:0,details:{schemaVersion:1,loadUnit:'kg',loadMode:'TOTAL',pain:0,effort:0}}]};assert.deepEqual(validateRecordData('SESSION',{programId:id,results:[result]}).results[0].details,result.details);assert.equal(validateRecordData('SESSION',{programId:id,results:[result]}).results[0].sets[0].details.pain,0);
 assert.equal(supportsCompletionData('PROGRAM',{...program,items:[{...program.items[0],details:{schemaVersion:2}}]}),false);assert.throws(()=>assertCompletionUpdate('PROGRAM',program,{...program,items:[{id,category:'INSTRUMENTAL_THERAPY',title:'Modifica incompleta'}]}));
});

test('category changes retain every typed subgroup while PT active categories and unknown keys remain restricted',()=>{
 const details={schemaVersion:1,exercise:{tempo:'3:1:3'},manual:{method:'Dato raccolto'},instrumental:{level:0,phases:[{durationMinutes:0,setting:'Da verificare'}]},education:{materials:'Foglio consegnato'}};
 for(const category of ['EXERCISE','MANUAL_THERAPY','INSTRUMENTAL_THERAPY','EDUCATION'])assert.deepEqual(validateRecordData('PROGRAM',{discipline:'PHYSIO',items:[{id,category,title:'Attività',details}]}).items[0].details,details);
 for(const category of ['EXERCISE','EDUCATION'])assert.deepEqual(validateRecordData('PROGRAM',{discipline:'PT',items:[{id,category,title:'Attività',details}]}).items[0].details,details);
 for(const category of ['MANUAL_THERAPY','INSTRUMENTAL_THERAPY'])assert.throws(()=>validateRecordData('PROGRAM',{discipline:'PT',items:[{id,category,title:'Attività',details}]}));
 for(const invalid of [{...details,manual:{unknown:'x'}},{...details,instrumental:{level:-1}},{...details,education:{materials:null}}])assert.throws(()=>validateRecordData('PROGRAM',{discipline:'PT',items:[{id,category:'EXERCISE',title:'Attività',details:invalid}]}));
});

test('catalog evolution preserves collected legacy swelling choices and keeps visit context separate',()=>{
 for(const durationState of ['KNOWN','VARIABLE','ENDED','ONGOING','UNKNOWN']){const answers={timing:['AFTER_REST','AFTER_ACTIVITY'],relief:['POSITION','MOVEMENT'],durationState,durationValue:0};assert.deepEqual(validateClinicalDetails({schemaVersion:1,sections:{swelling:answers}}).sections.swelling,answers);}
 const assessment={schemaVersion:1,kind:'evaluationContext',answers:{domains:['NEUROLOGICAL','MUSCULOSKELETAL'],reason:'FOLLOWUP'}};assert.deepEqual(validateAssessment(assessment),assessment);
 assert.throws(()=>validateClinicalDetails({schemaVersion:1,sections:{evaluationContext:assessment.answers}}));
});

test('trial comparison selection preserves explicit identity and rejects invented fields, duplicate aliases and ambiguous references',()=>{
 const reference={findingId:id,trialId:id};assert.deepEqual(validateComparison({schemaVersion:1,assessmentTrials:[reference]}),{schemaVersion:1,observationIds:[],assessmentTrials:[reference]});
 for(const comparison of [{schemaVersion:1},{schemaVersion:1,assessmentTrials:[reference,{...reference,field:'value'}]},{schemaVersion:1,assessmentTrials:[{...reference,field:'pain'}]},{schemaVersion:1,observationIds:[id],assessmentTrials:[reference],referenceObservationId:id,referenceAssessmentTrial:reference},{schemaVersion:1,assessmentTrials:[reference],snapshots:[]}])assert.throws(()=>validateComparison(comparison));
});

test('trial snapshots use explicit conditions, preserve actual provenance and make manual strength descriptive only',()=>{
 const trial={id,side:'LEFT',value:0,quality:'VALID',position:'SUPINE',source:'DOCUMENT',reviewedOn:'2026-01-03',stabilization:'Supporto distale',protocol:'Protocollo raccolto',contraction:'ISOMETRIC'};
 const ref={findingId:id,trialId:id},record={version:3,visibility:'CLINICAL',authorUserId:id,title:'Forza',status:'DRAFT',data:{region:'front_left_knee',collectionState:'PRESENT',assessment:{schemaVersion:1,kind:'strength',answers:{muscleGroup:'Estensori',measurementMethod:'MANUAL',trials:[trial]}}}};
 const snapshot=assessmentTrialSnapshot(record,ref);assert.equal(snapshot.rowId,assessmentTrialRowId(ref));assert.equal(snapshot.value,0);assert.equal(snapshot.method,'MANUAL');assert.equal(snapshot.unit,'score/5');assert.equal(snapshot.status,'AVAILABLE');assert.match(snapshot.reason,/senza percentuali/);assert.equal(snapshot.provenance,'DOCUMENT');assert.equal(snapshot.percentage,undefined);
 const incomplete=structuredClone(record);delete (incomplete.data.assessment.answers.trials[0] as any).protocol;const invalid=assessmentTrialSnapshot(incomplete,ref);assert.equal(invalid.status,'INVALID');assert.match(invalid.reason,/protocollo/);assert.equal(invalid.comparisonKey,undefined);
 const changed=structuredClone(record);changed.data.assessment.answers.trials[0].position='SITTING';assert.notEqual(assessmentTrialSnapshot(changed,ref).comparisonKey,snapshot.comparisonKey);
 const unavailable=structuredClone(record);unavailable.data.assessment.answers.trials=[];assert.equal(assessmentTrialSnapshot(unavailable,ref).status,'UNAVAILABLE');
 const future=structuredClone(record);future.data.assessment.schemaVersion=2;assert.equal(assessmentTrialSnapshot(future,ref).status,'INVALID');
});


test('reassessment settings preserve missing legacy rules and explicit false without changing old snapshots',()=>{
 const item={code:'pain',label:'Dolore',group:'SYMPTOMS',visibility:'PRIMARY',order:0,fields:[]};
 const legacy=validateTemplate({items:[item]}).items[0];assert.equal(Object.hasOwn(legacy,'reassessment'),false);assert.equal(Object.hasOwn(legacy,'reference'),false);
 const first={...item,reference:{type:'FIRST'},reassessment:{repropose:false,showDifference:false,showPercentage:false}};
 const saved=validateTemplate({items:[first]}).items[0];assert.deepEqual(saved.reassessment,first.reassessment);assert.equal(saved.reference?.type,'FIRST');
 assert.deepEqual(validateTemplate({items:[{...item,reassessment:{showPercentage:true}}]}).items[0].reassessment,{showPercentage:true});
 for(const reassessment of [null,{repropose:'false'},{showPercentage:0},{future:true}])assert.throws(()=>validateTemplate({items:[{...item,reassessment}]}));
});
test('reassessment metadata is partial-collection safe but rejects future schemas and lost or substituted origins',()=>{
 const reassessment={schemaVersion:1,sourceVersion:2,sourceField:'intensity',conditionsConfirmed:false};
 const value={code:'stiffness',source:'PATIENT',collectionState:'NOT_COLLECTED',reassessment};
 assert.deepEqual(validateRecordData('FINDING',value).reassessment,reassessment);
 for(const override of [{schemaVersion:2},{sourceVersion:0},{sourceVersion:1.5},{conditionsConfirmed:'true'},{sourceTrialId:'bad'},{extra:true}])assert.throws(()=>validateRecordData('FINDING',{...value,reassessment:{...reassessment,...override}}));
 assert.equal(supportsCompletionData('FINDING',{...value,reassessment:{...reassessment,schemaVersion:2}}),false);
 const without={...value} as any;delete without.reassessment;assert.throws(()=>assertCompletionUpdate('FINDING',value,without));
 assert.throws(()=>assertCompletionUpdate('FINDING',value,{...value,reassessment:{...reassessment,sourceField:'collectionState'}}));
});
test('unconfirmed reassessment conditions never merge with an otherwise identical measured history',()=>{
 const base={id:'prior',metricCode:'clinical.stiffness',value:0,unit:'score/10',side:'LEFT',provenance:'MANUAL',metadata:{method:'same'}};
 const current={...base,id:'today',metadata:{...base.metadata,clinicalReassessment:{schemaVersion:1,sourceVersion:1,sourceField:'intensity',conditionsConfirmed:false}}};
 assert.notEqual(comparableKey(current),comparableKey(base));assert.notEqual(comparableKey(current),comparableKey({...current,id:'another'}));
 assert.equal(comparableKey({...current,metadata:{...current.metadata,clinicalReassessment:{...current.metadata.clinicalReassessment,conditionsConfirmed:true}}}),comparableKey(base));
});
