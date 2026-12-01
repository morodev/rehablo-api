import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRecordData,validateTemplate,expectedVersion,mayReadRecord,assertPathTransition,comparableKey,supportsPainFinding,painMeasurementComplete,painObservationContext,supportsProblemPainDetails,assertProblemPainDetailsUpdate,supportsProblemNarrative,assertProblemNarrativeUpdate,supportsProblemStiffnessDetails,assertProblemStiffnessDetailsUpdate} from '../services/clinical.policy.js';
const id='11111111-1111-4111-8111-111111111111';
test('missing severity remains absent while explicit zero remains a measurement',()=>{
 const data={code:'pain',source:'PATIENT',collectionState:'PRESENT'};
 assert.equal(validateRecordData('FINDING',data).intensity,null);
 assert.equal(validateRecordData('FINDING',{...data,intensity:0}).intensity,0);
 assert.throws(()=>validateRecordData('FINDING',{...data,collectionState:'NOT_COLLECTED',intensity:0}));
});
test('numeric string and non-finite intensity are not silently converted',()=>{
 for(const intensity of ['0',NaN,Infinity,-1,11])assert.throws(()=>validateRecordData('FINDING',{code:'pain',source:'PATIENT',collectionState:'PRESENT',intensity}));
 assert.equal(validateRecordData('FINDING',{code:'pain',source:'PATIENT',collectionState:'PRESENT',intensity:80,scale:'0_100'}).intensity,80);
});
test('reported and observed source remain separate and uncertain does not become absent',()=>{
 const data=validateRecordData('FINDING',{code:'swelling',source:'PROFESSIONAL',collectionState:'UNCERTAIN'});
 assert.equal(data.source,'PROFESSIONAL');assert.equal(data.collectionState,'UNCERTAIN');
});
test('caller cannot inject ownership, evaluation or publication into clinical data',()=>{
 for(const key of ['authorUserId','patientId','evaluationId','publishedToPatient'])assert.throws(()=>validateRecordData('PROBLEM',{description:'Test',[key]:id}));
});
test('body points require normalized coordinates and an explicit view',()=>{
 assert.throws(()=>validateRecordData('FINDING',{code:'pain',source:'PATIENT',collectionState:'PRESENT',bodyPoint:{x:3,y:0.5,view:'front'}}));
 assert.deepEqual(validateRecordData('FINDING',{code:'pain',source:'PATIENT',collectionState:'PRESENT',bodyPoint:{x:0.4,y:0.7,view:'back'}}).bodyPoint,{x:0.4,y:0.7,view:'back'});
});
test('programs preserve unambiguous load semantics and do not add medical therapies to PT',()=>{
 assert.throws(()=>validateRecordData('PROGRAM',{discipline:'PT',items:[{id,title:'Esercizio',category:'EXERCISE',load:12}]}));
 assert.throws(()=>validateRecordData('PROGRAM',{discipline:'PT',items:[{id,title:'Terapia',category:'MANUAL_THERAPY'}]}));
 const item=validateRecordData('PROGRAM',{discipline:'PT',items:[{id,title:'Esercizio',category:'EXERCISE',load:12,loadUnit:'kg',loadMode:'PER_DUMBBELL'}]}).items[0];
 assert.equal(item.load,12);assert.equal(item.loadMode,'PER_DUMBBELL');
});
test('a planned activity is not recorded as performed and missing effort is not zero',()=>{
 const result=validateRecordData('SESSION',{programId:id,results:[{itemId:id,status:'NOT_RECORDED'}]}).results[0];
 assert.equal(result.status,'NOT_RECORDED');assert.equal(result.effort,undefined);assert.equal(result.pain,undefined);
 assert.throws(()=>validateRecordData('SESSION',{programId:id,results:[{itemId:id,status:'NOT_PERFORMED',sets:[{reps:10}]}]}));
});
test('session does not trust a caller-supplied program snapshot',()=>{
 const data=validateRecordData('SESSION',{programId:id,programSnapshot:{items:[{malicious:true}]},results:[]});assert.equal(data.programSnapshot,undefined);
});
test('repeated activity identifiers cannot overwrite separate results',()=>{
 assert.throws(()=>validateRecordData('SESSION',{programId:id,results:[{itemId:id,status:'PERFORMED'},{itemId:id,status:'PARTIAL'}]}));
});
test('template visibility is independent from actual responses and duplicates are rejected',()=>{
 const item={code:'pain',label:'Dolore',group:'SYMPTOMS',visibility:'PRIMARY',order:0,fields:['intensity']};
 assert.equal(validateTemplate({items:[item]}).items[0].visibility,'PRIMARY');
 assert.throws(()=>validateTemplate({items:[item,item]}));
 assert.throws(()=>validateTemplate({items:[{...item,visibility:'MANDATORY'}]}));
});
test('version conflicts and completed path transitions are explicit',()=>{
 assert.throws(()=>expectedVersion(2,3),(e:any)=>e.statusCode===409);
 assert.throws(()=>expectedVersion(undefined,1));assert.doesNotThrow(()=>expectedVersion(3,3));
 assert.doesNotThrow(()=>assertPathTransition('SUSPENDED','ACTIVE'));assert.throws(()=>assertPathTransition('COMPLETED','ACTIVE'));
});
test('a team member cannot read another professional draft or PT clinical content',()=>{
 const record={authorUserId:id,visibility:'CLINICAL',status:'DRAFT'};
 assert.equal(mayReadRecord(record,'other','CLINICAL'),false);
 assert.equal(mayReadRecord({...record,status:'CONFIRMED'},'other','CLINICAL'),true);
 assert.equal(mayReadRecord({...record,status:'CONFIRMED'},'other','OPERATIONAL'),false);
 assert.equal(mayReadRecord({...record,status:'CONFIRMED',visibility:'OPERATIONAL'},'other','OPERATIONAL'),true);
});
test('progress never merges different sides, units, sources or protocols',()=>{
 const base={metricCode:'force',unit:'N',side:'LEFT',provenance:'MANUAL',metadata:{protocol:'p',protocolVersion:'1'}};
 for(const other of [{...base,side:'RIGHT'},{...base,unit:'kg'},{...base,provenance:'DEVICE_API'},{...base,metadata:{protocol:'p',protocolVersion:'2'}}])assert.notEqual(comparableKey(base),comparableKey(other));
});
test('diagnosis uncertainty and internal prescription type are required',()=>{
 assert.throws(()=>validateRecordData('DIAGNOSIS',{description:'Da approfondire'}));
 assert.equal(validateRecordData('DIAGNOSIS',{description:'Da approfondire',certainty:'TO_CLARIFY'}).certainty,'TO_CLARIFY');
 assert.throws(()=>validateRecordData('PRESCRIPTION',{type:'ELECTRONIC_SIGNED',description:'Test'}));
});

test('progress separates manual collection methods and aggregation protocols',()=>{
 const first={metricCode:'strength',unit:'N',side:'LEFT',provenance:'MANUAL',aggregation:'BEST',metadata:{method:'seated'}};
 assert.notEqual(comparableKey(first),comparableKey({...first,metadata:{method:'standing'}}));
 assert.notEqual(comparableKey(first),comparableKey({...first,aggregation:'MEAN'}));
});

test('not-collected finding cannot pretend to contain an existing quantitative result',()=>{
 assert.throws(()=>validateRecordData('FINDING',{code:'pain',source:'DEVICE',collectionState:'NOT_COLLECTED',observationId:'11111111-1111-4111-8111-111111111111'}),/non raccolta/);
});

const movementBase={schemaVersion:1,protocolKind:'FREE_OBSERVATION',gesture:{code:'SQUAT',catalogVersion:'1'},category:'CONTROL'};
const movementFinding=(movement:any=movementBase,extra:any={})=>({code:'movement',source:'PROFESSIONAL',collectionState:'PRESENT',movement,...extra});
test('movement preserves partial context without inventing phase, segment or a quantitative result',()=>{
 const partial=validateRecordData('FINDING',movementFinding({...movementBase,conditions:{notes:'Condizioni ancora da approfondire'}}));
 assert.equal(partial.intensity,null);assert.equal(partial.movement.phase,undefined);assert.equal(partial.movement.segment,undefined);
 assert.equal(partial.movement.conditions.execution,undefined);assert.equal(partial.movement.conditions.notes,'Condizioni ancora da approfondire');
 const whole=validateRecordData('FINDING',movementFinding({...movementBase,phase:{scope:'WHOLE_MOVEMENT'},segment:{scope:'WHOLE_MOVEMENT'}}));
 assert.deepEqual(whole.movement.phase,{scope:'WHOLE_MOVEMENT'});assert.deepEqual(whole.movement.segment,{scope:'WHOLE_MOVEMENT'});
});
test('movement preserves independent gesture, phase, anatomical context and conditions on JSON round trip',()=>{
 const movement={...movementBase,gesture:{code:'STEP',catalogVersion:'1',variant:'Discesa'},phase:{scope:'PHASE',code:'RETURN'},segment:{scope:'SEGMENT',regionId:'back_left_knee',atlasVersion:'clinical-body-v1'},responseCode:'MEDIAL',conditions:{execution:'PARTIAL',repetitions:0,stepHeightCm:15,supportingSide:'LEFT',externalSupport:'Corrimano',personAssistance:'Indicazioni verbali',notes:'Una pausa'}};
 const saved=validateRecordData('FINDING',movementFinding(movement,{side:'LEFT',notes:'Osservazione parziale'}));
 const reloaded=JSON.parse(JSON.stringify(saved));
 assert.deepEqual(reloaded.movement,movement);assert.equal(reloaded.notes,'Osservazione parziale');
 assert.deepEqual(JSON.parse(JSON.stringify(validateRecordData('FINDING',reloaded))),reloaded);
});
test('movement rejects unsupported versions and nested fields rather than losing data',()=>{
 for(const movement of [
  {...movementBase,schemaVersion:2}, {...movementBase,gesture:{...movementBase.gesture,catalogVersion:'2'}},
  {...movementBase,gesture:{...movementBase.gesture,authorUserId:id}}, {...movementBase,patientId:id},
  {...movementBase,phase:{scope:'WHOLE_MOVEMENT',position:0.5}},
  {...movementBase,segment:{scope:'WHOLE_MOVEMENT',regionId:'front_left_knee'}},
  {...movementBase,conditions:{recordedBy:id}}, {...movementBase,phase:null},
  {...movementBase,conditions:{repetitions:null}}, {...movementBase,gesture:{...movementBase.gesture,variant:null}}
 ])assert.throws(()=>validateRecordData('FINDING',movementFinding(movement)));
});
test('movement validates the gesture phase and custom description instead of accepting unrelated phases',()=>{
 assert.throws(()=>validateRecordData('FINDING',movementFinding({...movementBase,phase:{scope:'PHASE',code:'RETURN'}})));
 assert.throws(()=>validateRecordData('FINDING',movementFinding({...movementBase,gesture:{code:'OTHER',catalogVersion:'1'}})));
 const custom=validateRecordData('FINDING',movementFinding({...movementBase,gesture:{code:'OTHER',catalogVersion:'1',description:'Trasferimento dalla sedia'},phase:{scope:'PHASE',code:'START'}}));
 assert.equal(custom.movement.gesture.description,'Trasferimento dalla sedia');
});
test('movement enforces actual anatomical identity and explicit side, without a selected-side fallback',()=>{
 const knee={scope:'SEGMENT',regionId:'front_right_knee',atlasVersion:'clinical-body-v1'};
 for(const side of [undefined,'UNKNOWN','LEFT','BILATERAL'])assert.throws(()=>validateRecordData('FINDING',movementFinding({...movementBase,segment:knee},{side})));
 assert.equal(validateRecordData('FINDING',movementFinding({...movementBase,segment:knee},{side:'RIGHT'})).side,'RIGHT');
 for(const segment of [{...knee,regionId:'camera_right_knee'},{...knee,atlasVersion:'3d-model'}])assert.throws(()=>validateRecordData('FINDING',movementFinding({...movementBase,segment},{side:'RIGHT'})));
 assert.throws(()=>validateRecordData('FINDING',movementFinding({...movementBase,responseCode:'MEDIAL'})));
 assert.throws(()=>validateRecordData('FINDING',movementFinding({...movementBase,segment:{...knee,regionId:'front_right_shoulder'},responseCode:'LATERAL'},{side:'RIGHT'})));
});
test('movement distinguishes non assessable, uncollected, absent and observed responses',()=>{
 assert.equal(validateRecordData('FINDING',movementFinding({...movementBase,responseCode:'NOT_ASSESSABLE'},{collectionState:'NOT_ASSESSABLE'})).collectionState,'NOT_ASSESSABLE');
 assert.throws(()=>validateRecordData('FINDING',movementFinding({...movementBase,responseCode:'NOT_ASSESSABLE'})));
 for(const collectionState of ['NOT_COLLECTED','DECLINED','NOT_ASSESSABLE'])assert.throws(()=>validateRecordData('FINDING',movementFinding({...movementBase,responseCode:'NONE'},{collectionState})));
 assert.equal(validateRecordData('FINDING',movementFinding({...movementBase,responseCode:'NONE'},{collectionState:'ABSENT'})).movement.responseCode,'NONE');
 assert.throws(()=>validateRecordData('FINDING',movementFinding({...movementBase,category:'SUPPORT',responseCode:'COMPENSATION'})));
});
test('descriptive pain preserves reproduction without converting it into intensity or measurement',()=>{
 const pain={...movementBase,category:'PAIN',reproduction:'UNKNOWN'};
 assert.equal(validateRecordData('FINDING',movementFinding(pain,{collectionState:'UNCERTAIN',source:'PATIENT'})).movement.reproduction,'UNKNOWN');
 assert.throws(()=>validateRecordData('FINDING',movementFinding({...pain,responseCode:'NONE'})));
 assert.throws(()=>validateRecordData('FINDING',movementFinding({...movementBase,reproduction:'YES'})));
 for(const extra of [{intensity:0},{observationId:id},{bodyPoint:{x:0.5,y:0.3,view:'front'}},{bodyPoint:null}])assert.throws(()=>validateRecordData('FINDING',movementFinding(pain,extra)));
 assert.equal(validateRecordData('FINDING',movementFinding(pain,{intensity:null,observationId:null})).intensity,null);
 for(const collectionState of ['NOT_COLLECTED','DECLINED','NOT_ASSESSABLE'])assert.throws(()=>validateRecordData('FINDING',movementFinding(pain,{collectionState})));
});
test('movement conditions preserve zero and partial details and reject impossible completed repetitions',()=>{
 const step={...movementBase,gesture:{code:'STEP',catalogVersion:'1'}};
 assert.equal(validateRecordData('FINDING',movementFinding({...step,conditions:{repetitions:0,stepHeightCm:0}})).movement.conditions.repetitions,0);
 for(const repetitions of [-1,0.5,'1',Infinity,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>validateRecordData('FINDING',movementFinding({...step,conditions:{repetitions}})));
 assert.throws(()=>validateRecordData('FINDING',movementFinding({...step,conditions:{execution:'NOT_EXECUTABLE',repetitions:1}})));
 assert.throws(()=>validateRecordData('FINDING',movementFinding({...movementBase,conditions:{stepHeightCm:20}})));
 assert.throws(()=>validateRecordData('FINDING',movementFinding({...movementBase,conditions:{supportingSide:'LEFT'}})));
 assert.doesNotThrow(()=>validateRecordData('FINDING',movementFinding({...step,conditions:{execution:'NOT_EXECUTABLE',repetitions:0}})));
});

const painFinding=(pain:any={schemaVersion:1},extra:any={})=>({code:'pain_nrs',source:'PATIENT',collectionState:'PRESENT',scale:'0_10',pain,...extra});
test('pain retains explicit zero and incomplete contexts without manufacturing a date or intensity',()=>{
 const zero=validateRecordData('FINDING',painFinding({schemaVersion:1,contextType:'REST'},{collectionState:'ABSENT',intensity:0}));
 assert.equal(zero.intensity,0);assert.equal(zero.pain.observedOn,undefined);assert.equal(painMeasurementComplete(zero),false);
 const partial=validateRecordData('FINDING',painFinding({schemaVersion:1},{notes:'Da approfondire',collectionState:'NOT_COLLECTED'}));
 assert.equal(partial.intensity,null);assert.equal(partial.pain.contextType,undefined);assert.equal(partial.pain.location,undefined);assert.equal(partial.pain.observedOn,undefined);
 assert.throws(()=>validateRecordData('FINDING',{...painFinding(),source:undefined}));
});
test('pain requires integer NRS 0-10 and an explicit coherent state',()=>{
 for(const intensity of [-1,11,0.1,'0',Infinity])assert.throws(()=>validateRecordData('FINDING',painFinding(undefined,{intensity})));
 for(const collectionState of ['UNCERTAIN','NOT_ASSESSABLE','NOT_COLLECTED','DECLINED'])assert.throws(()=>validateRecordData('FINDING',painFinding(undefined,{intensity:0,collectionState})));
 assert.throws(()=>validateRecordData('FINDING',painFinding(undefined,{intensity:1,collectionState:'ABSENT'})));
 assert.throws(()=>validateRecordData('FINDING',painFinding(undefined,{code:'pain'})));
 assert.throws(()=>validateRecordData('FINDING',painFinding(undefined,{scale:'0_100'})));
 for(const intensity of [0,10])assert.equal(validateRecordData('FINDING',painFinding(undefined,{intensity})).intensity,intensity);
});
test('unknown intensity preserves symptom state and activity not performed is a separate reason',()=>{
 for(const collectionState of ['PRESENT','UNCERTAIN','NOT_ASSESSABLE'])assert.equal(validateRecordData('FINDING',painFinding({schemaVersion:1,missingReason:'UNKNOWN'},{collectionState})).collectionState,collectionState);
 for(const collectionState of ['ABSENT','NOT_COLLECTED','DECLINED'])assert.throws(()=>validateRecordData('FINDING',painFinding({schemaVersion:1,missingReason:'UNKNOWN'},{collectionState})));
 for(const collectionState of ['NOT_COLLECTED','NOT_ASSESSABLE'])assert.equal(validateRecordData('FINDING',painFinding({schemaVersion:1,contextType:'ACTIVITY',missingReason:'NOT_PERFORMED'},{collectionState})).pain.missingReason,'NOT_PERFORMED');
 assert.throws(()=>validateRecordData('FINDING',painFinding({schemaVersion:1,contextType:'REST',missingReason:'NOT_PERFORMED'},{collectionState:'NOT_COLLECTED'})));
 assert.throws(()=>validateRecordData('FINDING',painFinding({schemaVersion:1,missingReason:'UNKNOWN'},{intensity:0})));
});
test('pain accepts only real explicit calendar days and bounded context descriptions',()=>{
 for(const observedOn of ['2026-02-29','2026-11-31','2026-1-01','2026-11-29T12:00:00Z','',null])assert.throws(()=>validateRecordData('FINDING',painFinding({schemaVersion:1,observedOn})));
 assert.equal(validateRecordData('FINDING',painFinding({schemaVersion:1,observedOn:'2024-02-29'})).pain.observedOn,'2024-02-29');
 for(const field of ['activity','periodText'])assert.throws(()=>validateRecordData('FINDING',painFinding({schemaVersion:1,[field]:'x'.repeat(241)})));
 assert.equal(validateRecordData('FINDING',painFinding({schemaVersion:1,activity:'  Cammino  '})).pain.activity,'Cammino');
});
test('pain observation readiness requires date and actual context details but no inferred problem or location',()=>{
 const data=painFinding({schemaVersion:1,observedOn:'2026-11-29',contextType:'REST'},{intensity:0});
 assert.equal(painMeasurementComplete(data),true);
 for(const pain of [{schemaVersion:1},{...data.pain,contextType:'ACTIVITY'},{...data.pain,contextType:'WORST'},{...data.pain,contextType:'WORST',timeframe:'OTHER'}])assert.equal(painMeasurementComplete({...data,pain}),false);
 assert.equal(painMeasurementComplete({...data,pain:{...data.pain,contextType:'ACTIVITY',activity:'Cammino'}}),true);
 assert.equal(painMeasurementComplete({...data,pain:{...data.pain,contextType:'WORST',timeframe:'OTHER',periodText:'La notte precedente'}}),true);
});
test('pain location is independent, uses known anatomy and requires the explicit matching side',()=>{
 const location={regionId:'front_left_knee',atlasVersion:'clinical-body-v1'};
 for(const side of [undefined,'RIGHT','UNKNOWN'])assert.throws(()=>validateRecordData('FINDING',painFinding({schemaVersion:1,location},{side})));
 assert.deepEqual(validateRecordData('FINDING',painFinding({schemaVersion:1,location},{side:'LEFT'})).pain.location,location);
 for(const changed of [{...location,regionId:'future_knee'},{...location,atlasVersion:'clinical-body-v2'}])assert.throws(()=>validateRecordData('FINDING',painFinding({schemaVersion:1,location:changed},{side:'LEFT'})));
 for(const extra of [{bodyPoint:{x:0.5,y:0.3,view:'front'}},{region:'Ginocchio'},{method:'VAS'},{unit:'percent'},{movement:movementBase},{observationId:id}])assert.throws(()=>validateRecordData('FINDING',painFinding(undefined,extra)));
});
test('pain future formats are readonly while valid server-derived observation links remain readable',()=>{
 const data=validateRecordData('FINDING',painFinding({schemaVersion:1,contextType:'REST',observedOn:'2026-11-29'},{intensity:0}));
 assert.equal(supportsPainFinding({...data,observationId:id}),true);assert.equal(supportsPainFinding({...data,observationId:null}),true);
 for(const pain of [{schemaVersion:2},{schemaVersion:1,future:'preserve'},{schemaVersion:1,location:{regionId:'front_neck',atlasVersion:'clinical-body-v2'}},{schemaVersion:1,activity:null}])assert.equal(supportsPainFinding({...data,pain}),false);
 assert.equal(supportsPainFinding({...data,futureProvenance:'preserve'}),false);assert.equal(supportsPainFinding({...data,observationId:'invalid'}),false);
});
test('pain comparisons separate every descriptor dimension and leave ordinary keys byte-for-byte unchanged',()=>{
 const data=painFinding({schemaVersion:1,contextType:'REST',observedOn:'2026-11-29',location:{regionId:'front_left_knee',atlasVersion:'clinical-body-v1'}},{problemId:id,side:'LEFT'});
 const painContext=painObservationContext(data);const base={id:'a',metricCode:'clinical.pain_nrs',unit:'score/10',side:'LEFT',provenance:'MANUAL',aggregation:'SINGLE',metadata:{protocol:'PAIN_NRS_V1',protocolVersion:'1',source:'PATIENT',clinicalSide:'LEFT',painContext}};
 const key=comparableKey(base);
 for(const change of [{problemId:'other'},{location:{regionId:'back_left_knee',atlasVersion:'clinical-body-v1'}},{side:'RIGHT'},{source:'CAREGIVER'},{contextType:'ACTIVITY'},{activity:'Scale'},{timeframe:'LAST_24_HOURS'},{periodText:'Ieri'},{schemaVersion:2}])assert.notEqual(comparableKey({...base,metadata:{...base.metadata,painContext:{...painContext,...change}}}),key);
 assert.equal(comparableKey({...base,id:'b',effectiveDateTime:'2026-11-30',metadata:{...base.metadata,observedOn:'2026-11-30'}}),key);
 for(const change of [{problemId:null},{location:null}]){const noContext={...base,metadata:{...base.metadata,painContext:{...painContext,...change}}};assert.notEqual(comparableKey(noContext),comparableKey({...noContext,id:'b'}));}
 const legacy={metricCode:'force',unit:'N',side:'LEFT',provenance:'MANUAL',aggregation:'SINGLE',metadata:{protocol:'p',protocolVersion:'1',source:'PATIENT',clinicalSide:'LEFT'}};
 assert.equal(comparableKey(legacy),JSON.stringify(['force','N','LEFT','p','1',null,null,'SINGLE','MANUAL',null,'PATIENT','LEFT']));
});

const problemDetails=(painDetails:any={schemaVersion:1},extra:any={})=>({description:'Racconto del problema',onset:'Esordio generale distinto',domains:['SYMPTOMS'],priority:0,painDetails,...extra});
test('problem pain details are optional and partial without inferred state, source, clinical date or severity',()=>{
 const saved=validateRecordData('PROBLEM',problemDetails());
 for(const field of ['collectionState','source','reviewedOn','onsetRecall','onset','quality','trauma'])assert.equal(saved.painDetails[field],undefined);
 assert.deepEqual(JSON.parse(JSON.stringify(saved.painDetails)),{schemaVersion:1});assert.equal(saved.onset,'Esordio generale distinto');assert.equal(saved.priority,0);
 assert.equal(validateRecordData('PROBLEM',problemDetails({schemaVersion:1,notes:'Da approfondire'})).painDetails.notes,'Da approfondire');
 assert.deepEqual(validateRecordData('PROBLEM',{description:'Ordinario'}).painDetails,undefined);
});
test('pain detail arrays retain explicit multiple choices and reject duplicates, unknown options and conflicting unknown relief',()=>{
 const valid={schemaVersion:1,quality:['STABBING','BURNING'],aggravating:['ACTIVITY','POSITION'],relief:['REST','MOVEMENT']};
 assert.deepEqual(JSON.parse(JSON.stringify(validateRecordData('PROBLEM',problemDetails(valid)).painDetails)),valid);
 for(const details of [{quality:['STABBING','STABBING']},{quality:'DULL'},{quality:['future']},{aggravating:['REST','REST']},{relief:['UNKNOWN','REST']},{relief:[null]},{quality:['STABBING','DULL','BURNING','OTHER','EXTRA']}])assert.throws(()=>validateRecordData('PROBLEM',problemDetails({schemaVersion:1,...details})));
 for(const field of ['quality','aggravating','relief'])assert.deepEqual(validateRecordData('PROBLEM',problemDetails({schemaVersion:1,[field]:[]})).painDetails[field],[]);
 assert.deepEqual(validateRecordData('PROBLEM',problemDetails({schemaVersion:1,relief:['UNKNOWN']})).painDetails.relief,['UNKNOWN']);
});
test('pain details retain previous onset and conditional texts when current answers change',()=>{
 const prior={schemaVersion:1,onsetRecall:'UNKNOWN',onset:'Circa due settimane fa',quality:[],qualityOther:'Precedente caratteristica',aggravating:[],aggravatingOther:'Precedente fattore',relief:['UNKNOWN'],reliefOther:'Precedente sollievo',radiation:'NO',radiationDescription:'Descrizione precedente'};
 const result=validateRecordData('PROBLEM',problemDetails(prior));assert.deepEqual(JSON.parse(JSON.stringify(result.painDetails)),prior);
 assert.equal(result.onset,'Esordio generale distinto');
 assert.equal(validateRecordData('PROBLEM',problemDetails({schemaVersion:1,onsetRecall:'KNOWN'})).painDetails.onset,undefined);
 assert.equal(validateRecordData('PROBLEM',problemDetails({schemaVersion:1,quality:['OTHER']})).painDetails.qualityOther,undefined);
});
test('pain details validate only real clinical days and do not accept technical timestamps',()=>{
 for(const reviewedOn of ['2026-02-29','2026-11-31','2026-1-01','2026-12-01T10:00:00Z','',null])assert.throws(()=>validateRecordData('PROBLEM',problemDetails({schemaVersion:1,reviewedOn})));
 assert.equal(validateRecordData('PROBLEM',problemDetails({schemaVersion:1,reviewedOn:'2024-02-29'})).painDetails.reviewedOn,'2024-02-29');
});
test('pain details enforce bounded text and retain explicit empty strings',()=>{
 for(const field of ['onset','qualityOther','aggravatingOther','reliefOther','episodeDuration']){
  assert.equal(validateRecordData('PROBLEM',problemDetails({schemaVersion:1,[field]:'x'.repeat(240)})).painDetails[field].length,240);
  assert.throws(()=>validateRecordData('PROBLEM',problemDetails({schemaVersion:1,[field]:'x'.repeat(241)})));
  assert.equal(validateRecordData('PROBLEM',problemDetails({schemaVersion:1,[field]:''})).painDetails[field],'');
 }
 for(const field of ['radiationDescription','behavior','notes']){
  assert.equal(validateRecordData('PROBLEM',problemDetails({schemaVersion:1,[field]:'x'.repeat(4000)})).painDetails[field].length,4000);
  assert.throws(()=>validateRecordData('PROBLEM',problemDetails({schemaVersion:1,[field]:'x'.repeat(4001)})));
 }
});
test('pain details reject unsupported states, schema fields, nulls and result injection',()=>{
 for(const details of [{schemaVersion:2},{source:'DEVICE'},{collectionState:'NOT_ASSESSABLE'},{onsetRecall:'WITH_PAIN'},{trend:'UNKNOWN'},{frequency:'DAILY'},{radiation:'MAYBE'},{trauma:'NEGATIVE'},{location:{regionId:'front_neck'}},{intensity:0},{observationId:id},{evaluationId:id},{future:'retain'}])assert.throws(()=>validateRecordData('PROBLEM',problemDetails({schemaVersion:1,...details})));
 for(const field of ['schemaVersion','collectionState','source','reviewedOn','onsetRecall','onset','quality','qualityOther','aggravating','aggravatingOther','relief','reliefOther','trend','frequency','episodeDuration','radiation','radiationDescription','behavior','trauma','notes'])assert.throws(()=>validateRecordData('PROBLEM',problemDetails({schemaVersion:1,[field]:null})));
 assert.throws(()=>validateRecordData('PROBLEM',problemDetails(null)));
 assert.throws(()=>validateRecordData('FINDING',{code:'pain_nrs',source:'PATIENT',collectionState:'PRESENT',painDetails:{schemaVersion:1}}));
});
test('pain details protect the whole persisted format and permit extension of a legacy problem without conversion',()=>{
 const legacy={description:'Racconto'};const known={...legacy,painDetails:{schemaVersion:1}};
 assert.equal(supportsProblemPainDetails(legacy),true);assert.equal(supportsProblemPainDetails(known),true);
 assert.doesNotThrow(()=>assertProblemPainDetailsUpdate(legacy,known));assert.doesNotThrow(()=>assertProblemPainDetailsUpdate(known,known));
 assert.throws(()=>assertProblemPainDetailsUpdate(known,legacy),(e:any)=>e.code==='PAIN_DETAILS_SCHEMA_CHANGE');
 for(const data of [{...known,painDetails:{schemaVersion:2}},{...known,painDetails:{schemaVersion:1,future:{value:1}}},{...known,painDetails:null},{...known,futureMetadata:'preserve'}]){
  assert.equal(supportsProblemPainDetails(data),false);assert.throws(()=>assertProblemPainDetailsUpdate(data,known),(e:any)=>e.code==='UNSUPPORTED_PAIN_DETAILS_VERSION');
 }
});


test('problem narrative is optional and partial without duplicating story or general onset',()=>{
 const legacy={description:'Racconto',onset:'Da alcune settimane',domains:['SYMPTOMS'],priority:0};
 assert.equal(validateRecordData('PROBLEM',legacy).narrative,undefined);
 const partial=validateRecordData('PROBLEM',{...legacy,narrative:{schemaVersion:1}});
 assert.deepEqual(JSON.parse(JSON.stringify(partial)),{...legacy,narrative:{schemaVersion:1}});
 const complete={...legacy,narrative:{schemaVersion:1,activity:'Scendere le scale',patientGoal:'Tornare a camminare con mio figlio'},painDetails:{schemaVersion:1,onset:'Dolore da ieri',quality:[],notes:''}};
 assert.deepEqual(JSON.parse(JSON.stringify(validateRecordData('PROBLEM',complete))),complete);
 assert.equal(validateRecordData('PROBLEM',{onset:'Da ieri'}).narrative,undefined);
});
test('problem narrative validates bounded text while preserving explicit empty answers',()=>{
 for(const [key,max] of [['activity',240],['patientGoal',4000]] as const){
  assert.equal(validateRecordData('PROBLEM',{narrative:{schemaVersion:1,[key]:'x'.repeat(max)}}).narrative[key].length,max);
  assert.throws(()=>validateRecordData('PROBLEM',{narrative:{schemaVersion:1,[key]:'x'.repeat(max+1)}}));
  assert.equal(validateRecordData('PROBLEM',{narrative:{schemaVersion:1,[key]:''}}).narrative[key],'');
  assert.equal(validateRecordData('PROBLEM',{narrative:{schemaVersion:1,[key]:'  Testo  '}}).narrative[key],'Testo');
 }
 assert.equal(validateRecordData('PROBLEM',{onset:'x'.repeat(200),narrative:{schemaVersion:1}}).onset.length,200);
 assert.throws(()=>validateRecordData('PROBLEM',{onset:'x'.repeat(201),narrative:{schemaVersion:1}}));
});
test('problem narrative rejects unknown formats, nulls and metadata or measurement injection',()=>{
 for(const narrative of [null,[],0,'text',{}, {schemaVersion:'1'},{schemaVersion:2},{schemaVersion:1,activity:null},{schemaVersion:1,patientGoal:null},{schemaVersion:1,activity:0},{schemaVersion:1,patientGoal:[]},{schemaVersion:1,since:'Ieri'},{schemaVersion:1,source:'PATIENT'},{schemaVersion:1,reviewedOn:'2026-12-01'},{schemaVersion:1,intensity:0},{schemaVersion:1,goalId:id},{schemaVersion:1,future:'Preservare'}])assert.throws(()=>validateRecordData('PROBLEM',{narrative}));
 for(const kind of ['GOAL','FINDING'] as const)assert.throws(()=>validateRecordData(kind,{narrative:{schemaVersion:1}}));
});
test('narrative and pain details can each enrich a legacy problem but cannot strip either extension',()=>{
 const legacy={description:'Racconto'},narrative={schemaVersion:1},painDetails={schemaVersion:1};
 for(const previous of [legacy,{...legacy,narrative},{...legacy,painDetails}]){
  assert.doesNotThrow(()=>assertProblemPainDetailsUpdate(previous,{...previous,narrative,painDetails}));
  assert.doesNotThrow(()=>assertProblemNarrativeUpdate(previous,{...previous,narrative,painDetails}));
 }
 const both={...legacy,narrative,painDetails};
 assert.equal(supportsProblemPainDetails(both),true);assert.equal(supportsProblemNarrative(both),true);
 assert.throws(()=>assertProblemNarrativeUpdate(both,{...legacy,painDetails}),(e:any)=>e.code==='PROBLEM_NARRATIVE_SCHEMA_CHANGE');
 assert.throws(()=>assertProblemPainDetailsUpdate(both,{...legacy,narrative}),(e:any)=>e.code==='PAIN_DETAILS_SCHEMA_CHANGE');
});
test('narrative guards validate the entire stored problem including any coexisting pain details',()=>{
 for(const data of [{narrative:{schemaVersion:2}},{narrative:{schemaVersion:1,future:'Preservare'}},{narrative:null},{narrative:{schemaVersion:1,activity:null}},{narrative:{schemaVersion:1},futureMetadata:'Preservare'},{narrative:{schemaVersion:1},painDetails:{schemaVersion:2}},{narrative:{schemaVersion:1},painDetails:{schemaVersion:1},futureMetadata:'Preservare'}]){
  assert.equal(supportsProblemNarrative(data),false);
  assert.throws(()=>assertProblemNarrativeUpdate(data,{narrative:{schemaVersion:1}}),(e:any)=>e.code==='UNSUPPORTED_PROBLEM_NARRATIVE_VERSION');
  if(data.painDetails!==undefined)assert.equal(supportsProblemPainDetails(data),false);
 }
 assert.equal(supportsProblemNarrative({description:'Legacy'}),true);
});


const stiffnessProblem=(stiffnessDetails:any={schemaVersion:1},extra:any={})=>({description:'Racconto',onset:'Esordio generale',domains:['SYMPTOMS'],priority:0,stiffnessDetails,...extra});
test('stiffness details are partial and do not infer state, source, date, duration unit or other symptoms',()=>{
 const partial=validateRecordData('PROBLEM',stiffnessProblem());
 assert.deepEqual(JSON.parse(JSON.stringify(partial)),stiffnessProblem());
 for(const field of ['collectionState','source','reviewedOn','intensity','duration','durationUnit','onset'])assert.equal(partial.stiffnessDetails[field],undefined);
 assert.equal(partial.narrative,undefined);assert.equal(partial.painDetails,undefined);
 assert.equal(validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,duration:1.5})).stiffnessDetails.durationUnit,undefined);
 const full={schemaVersion:1,collectionState:'UNCERTAIN',source:'CAREGIVER',reviewedOn:'2024-02-29',intensity:0,duration:1.5,durationUnit:'HOURS',durationState:'ONGOING',timing:['MORNING','AFTER_REST','AFTER_ACTIVITY','ALWAYS','OTHER'],timingOther:'Al lavoro',frequency:'CONTINUOUS',movement:'REDUCES',onsetRecall:'WITH_PAIN',onset:'Da ieri',onsetPrecision:'Periodo approssimativo',trend:'VARIABLE',limitedMovements:'Piegare il ginocchio',impact:'Scale',notes:''};
 assert.deepEqual(JSON.parse(JSON.stringify(validateRecordData('PROBLEM',stiffnessProblem(full)).stiffnessDetails)),full);
});
test('stiffness intensity is an integer 0-10 independent of state and alternative to unknown',()=>{
 for(const collectionState of [undefined,'NOT_COLLECTED','PRESENT','ABSENT','UNCERTAIN']){
  for(const intensity of [0,10])assert.equal(validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,collectionState,intensity})).stiffnessDetails.intensity,intensity);
  assert.equal(validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,collectionState,intensityReason:'UNKNOWN'})).stiffnessDetails.intensity,undefined);
 }
 for(const intensity of [-1,11,0.5,'0',Infinity,NaN])assert.throws(()=>validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,intensity})));
 for(const intensity of [0,5])assert.throws(()=>validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,intensity,intensityReason:'UNKNOWN'})));
});
test('stiffness duration retains zero and decimals and inactive values without unit defaults or conversion',()=>{
 for(const duration of [0,0.25,1.5,120])assert.equal(validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,duration})).stiffnessDetails.duration,duration);
 for(const duration of [-1,'0',Infinity,NaN])assert.throws(()=>validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,duration})));
 for(const mode of [{frequency:'CONTINUOUS'},{timing:['ALWAYS','MORNING']},{durationState:'UNKNOWN'},{durationState:'ONGOING'},{durationState:'ENDED'}]){
  const details={schemaVersion:1,duration:1.5,durationUnit:'HOURS',...mode};
  assert.deepEqual(JSON.parse(JSON.stringify(validateRecordData('PROBLEM',stiffnessProblem(details)).stiffnessDetails)),details);
 }
 assert.equal(validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,durationUnit:'MINUTES'})).stiffnessDetails.duration,undefined);
});
test('stiffness timing is multiple and unique and conditional onset or other texts remain stored',()=>{
 for(const timing of [[],['ALWAYS','MORNING'],['AFTER_ACTIVITY','OTHER']])assert.deepEqual(validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,timing})).stiffnessDetails.timing,timing);
 for(const timing of ['MORNING',['MORNING','MORNING'],['FUTURE'],[null],['MORNING','AFTER_REST','AFTER_ACTIVITY','ALWAYS','OTHER','EXTRA']])assert.throws(()=>validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,timing})));
 for(const onsetRecall of ['UNKNOWN','WITH_PAIN']){
  const details={schemaVersion:1,onsetRecall,onset:'Periodo precedente',onsetPrecision:'Circa',timing:[],timingOther:'Descrizione precedente'};
  assert.deepEqual(JSON.parse(JSON.stringify(validateRecordData('PROBLEM',stiffnessProblem(details)).stiffnessDetails)),details);
 }
 const noCopy=validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,onsetRecall:'WITH_PAIN'},{painDetails:{schemaVersion:1,onset:'Da ieri'}}));assert.equal(noCopy.stiffnessDetails.onset,undefined);
});
test('stiffness validates real clinical days and raw bounded text while preserving empty strings',()=>{
 for(const reviewedOn of ['2026-02-29','2026-11-31','2026-1-01','2026-12-01T10:00:00Z','',null])assert.throws(()=>validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,reviewedOn})));
 assert.equal(validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,reviewedOn:'2024-02-29'})).stiffnessDetails.reviewedOn,'2024-02-29');
 for(const [field,max] of [['timingOther',240],['onset',240],['onsetPrecision',240],['limitedMovements',240],['impact',4000],['notes',4000]] as const){
  assert.equal(validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,[field]:'x'.repeat(max)})).stiffnessDetails[field].length,max);
  assert.throws(()=>validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,[field]:'x'.repeat(max+1)})));
  assert.equal(validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,[field]:''})).stiffnessDetails[field],'');
 }
});
test('stiffness rejects unsupported schema, enum, null fields and injected measurement links',()=>{
 const fields=['schemaVersion','collectionState','source','reviewedOn','intensity','intensityReason','duration','durationUnit','durationState','timing','timingOther','frequency','movement','onsetRecall','onset','onsetPrecision','trend','limitedMovements','impact','notes'];
 for(const field of fields)assert.throws(()=>validateRecordData('PROBLEM',stiffnessProblem({schemaVersion:1,[field]:null})));
 for(const stiffnessDetails of [null,[],0,'text',{}, {schemaVersion:'1'},{schemaVersion:2},{schemaVersion:1,collectionState:'NOT_ASSESSABLE'},{schemaVersion:1,source:'DEVICE'},{schemaVersion:1,intensityReason:'NOT_PERFORMED'},{schemaVersion:1,durationUnit:'min'},{schemaVersion:1,durationState:'CONTINUOUS'},{schemaVersion:1,frequency:'DAILY'},{schemaVersion:1,movement:'VARIABLE'},{schemaVersion:1,onsetRecall:'TOGETHER'},{schemaVersion:1,trend:'UNKNOWN'},{schemaVersion:1,observationId:id},{schemaVersion:1,evaluationId:id},{schemaVersion:1,region:'Ginocchio'},{schemaVersion:1,future:'Preservare'}])assert.throws(()=>validateRecordData('PROBLEM',stiffnessProblem(stiffnessDetails)));
 assert.throws(()=>validateRecordData('FINDING',{code:'stiffness',source:'PATIENT',collectionState:'PRESENT',stiffnessDetails:{schemaVersion:1}}));
});
test('all three problem extensions coexist, enrich legacy data and are protected independently from stripping',()=>{
 const base={description:'Racconto'},stiffnessDetails={schemaVersion:1},painDetails={schemaVersion:1},narrative={schemaVersion:1};const all={...base,stiffnessDetails,painDetails,narrative};
 for(const previous of [base,{...base,painDetails},{...base,narrative},{...base,painDetails,narrative},{...base,stiffnessDetails}]){
  assert.doesNotThrow(()=>assertProblemStiffnessDetailsUpdate(previous,all));assert.doesNotThrow(()=>assertProblemPainDetailsUpdate(previous,all));assert.doesNotThrow(()=>assertProblemNarrativeUpdate(previous,all));
 }
 assert.equal(supportsProblemStiffnessDetails(all),true);assert.equal(supportsProblemPainDetails(all),true);assert.equal(supportsProblemNarrative(all),true);
 assert.throws(()=>assertProblemStiffnessDetailsUpdate(all,{...base,painDetails,narrative}),(e:any)=>e.code==='STIFFNESS_DETAILS_SCHEMA_CHANGE');
 assert.throws(()=>assertProblemPainDetailsUpdate(all,{...base,stiffnessDetails,narrative}),(e:any)=>e.code==='PAIN_DETAILS_SCHEMA_CHANGE');
 assert.throws(()=>assertProblemNarrativeUpdate(all,{...base,painDetails,stiffnessDetails}),(e:any)=>e.code==='PROBLEM_NARRATIVE_SCHEMA_CHANGE');
});
test('stiffness support checks the complete persisted format including other extensions and unknown top-level fields',()=>{
 for(const data of [{stiffnessDetails:{schemaVersion:2}},{stiffnessDetails:null},{stiffnessDetails:{schemaVersion:1,extra:'Preservare'}},{stiffnessDetails:{schemaVersion:1,intensity:null}},{stiffnessDetails:{schemaVersion:1},futureMetadata:'Preservare'},{stiffnessDetails:{schemaVersion:1},painDetails:{schemaVersion:2}},{stiffnessDetails:{schemaVersion:1},narrative:{schemaVersion:2}},{stiffnessDetails:{schemaVersion:1},painDetails:{schemaVersion:1},narrative:{schemaVersion:1},futureMetadata:'Preservare'}]){
  assert.equal(supportsProblemStiffnessDetails(data),false);
  assert.throws(()=>assertProblemStiffnessDetailsUpdate(data,{stiffnessDetails:{schemaVersion:1}}),(e:any)=>e.code==='UNSUPPORTED_STIFFNESS_DETAILS_VERSION');
  if(data.painDetails!==undefined)assert.equal(supportsProblemPainDetails(data),false);
  if(data.narrative!==undefined)assert.equal(supportsProblemNarrative(data),false);
 }
 assert.equal(supportsProblemStiffnessDetails({description:'Legacy'}),true);
});
