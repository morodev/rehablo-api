import {validateClinicalDetails,validateLocationDetails,validateAssessment,validateVideoAnalysis,validateTemplateResponse,validateComparison,validateFieldDefinitions,validateProgramItemDetails,validateSessionResultDetails,validateSessionSetDetails,exact} from './clinical.completion.policy.js';
import {CLINICAL_GROUPS, type RecordKind, type TemplateData, type MovementContextV1, type PainContextV1, type ProblemPainDetailsV1, type ProblemNarrativeV1, type ProblemStiffnessDetailsV1} from '../clinical.types.js';
export class ClinicalError extends Error {constructor(public statusCode:number,message:string,public code='CLINICAL_VALIDATION'){super(message);}}
export function fail(message:string,code='CLINICAL_VALIDATION',statusCode=400):never {throw new ClinicalError(statusCode,message,code);}
export function object(value:unknown):Record<string,any> {if(!value||typeof value!=='object'||Array.isArray(value))fail('Oggetto non valido');return value as Record<string,any>;}
export function text(value:unknown,label:string,max=4000,required=false):string|undefined {
 if(value===undefined||value===null){if(required)fail(label+' obbligatorio');return undefined;}
 if(typeof value!=='string'||value.length>max||(required&&!value.trim()))fail(label+' non valido');return value.trim();
}
export function uuid(value:unknown,label='Identificativo',required=true):string|undefined {
 if((value===undefined||value===null||value==='')&&!required)return undefined;
 if(typeof value!=='string'||!/^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(value))fail(label+' non valido');return value;
}
export function choice<T extends string>(value:unknown,values:readonly T[],label:string,fallback?:T):T {
 if(value===undefined&&fallback!==undefined)return fallback;if(typeof value!=='string'||!values.includes(value as T))fail(label+' non valido');return value as T;
}
export function numeric(value:unknown,label:string,min=-Infinity,max=Infinity):number|undefined {
 if(value===undefined||value===null)return undefined;if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)fail(label+' non valido');return value;
}
function strings(value:unknown,label:string):string[]|undefined{if(value===undefined)return undefined;if(!Array.isArray(value)||value.length>100||value.some(x=>typeof x!=='string'||x.length>200))fail(label+' non valido');return value;}
function keep(data:Record<string,any>,keys:string[]):Record<string,any>{
 const unsupported=Object.keys(data).filter(k=>!keys.includes(k));if(unsupported.length)fail('Campi non ammessi: '+unsupported.join(', '));
 const result:Record<string,any>={};for(const k of keys)if(data[k]!==undefined)result[k]=data[k];return result;
}
function date(value:unknown,label:string){if(value===undefined||value===null||value==='')return undefined;if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))fail(label+' non valida');return value;}
export function expectedVersion(value:unknown,current:number){if(!Number.isInteger(value)||value!==current)fail('Il dato è stato modificato. Ricarica prima di salvare.','VERSION_CONFLICT',409);}
export function validateTemplate(value:unknown):TemplateData {
 const data=object(value);if(!Array.isArray(data.items)||data.items.length>300)fail('Elementi del modello non validi');const seen=new Set<string>();
 return {items:data.items.map((raw:any,index:number)=>{
 const item=exact(raw,['code','group','label','visibility','order','fields','method','fieldDefinitions','scale','reference','reassessment']);const code=text(item.code,'Codice',120,true)!;if(seen.has(code))fail('Elemento ripetuto nel modello');seen.add(code);
 return {code,label:text(item.label,'Etichetta',180,true)!,group:choice(item.group,CLINICAL_GROUPS,'Gruppo'),visibility:choice(item.visibility,['PRIMARY','DETAIL','CATALOG'] as const,'Visibilità'),order:numeric(item.order,'Ordine',0,10000)??index,fields:strings(item.fields,'Campi')??[],...(item.method?{method:text(item.method,'Metodo',200)}:{}),...(item.fieldDefinitions===undefined?{}:{fieldDefinitions:validateFieldDefinitions(item.fieldDefinitions) as any}),...(item.scale===undefined?{}:{scale:validateTemplateScale(item.scale)}),...(item.reference===undefined?{}:{reference:validateTemplateReference(item.reference)}),...(item.reassessment===undefined?{}:{reassessment:validateTemplateReassessment(item.reassessment)})};
 })};
}
const sides=['LEFT','RIGHT','BILATERAL','CENTRAL','NA','UNKNOWN'] as const;
// Stable identities from the existing clinical body chart, not 3D surface anchors.
const movementRegions = new Set(["front_head","front_neck","front_trunk","front_lumbar","front_left_shoulder","front_right_shoulder","front_left_arm","front_right_arm","front_left_forearm","front_right_forearm","front_left_elbow","front_right_elbow","front_left_hand","front_left_wrist","front_right_hand","front_right_wrist","front_pelvis","front_left_thigh","front_right_thigh","front_left_knee","front_right_knee","front_left_leg","front_right_leg","front_left_ankle","front_right_ankle","front_left_foot","front_right_foot","back_head","back_neck","back_trunk","back_right_shoulder","back_left_shoulder","back_right_arm","back_left_arm","back_right_forearm","back_left_forearm","back_right_hand","back_left_hand","back_right_wrist","back_left_wrist","back_right_elbow","back_left_elbow","back_lumbar","back_pelvis","back_right_thigh","back_left_thigh","back_right_leg","back_left_leg","back_right_knee","back_left_knee","back_right_ankle","back_left_ankle","back_right_foot","back_right_heel","back_left_heel","back_left_foot"]);
const movementPhases = {
 SQUAT:['DESCENT','BOTTOM','ASCENT'], STEP:['ASCENT','SUPPORT','RETURN'],
 WALK:['START','MIDDLE','END'], REACH:['START','MIDDLE','END'], OTHER:['START','MIDDLE','END']
} as const;
function movementFields(value:unknown,keys:string[]):Record<string,any>{
 const result=keep(object(value),keys);if(Object.values(result).some(item=>item===null))fail('I campi del movimento non raccolti devono essere omessi');return result;
}
function validateMovement(value:unknown, finding:Record<string,any>):MovementContextV1 {
 const v=movementFields(value,['schemaVersion','protocolKind','gesture','phase','segment','category','responseCode','reproduction','conditions']);
 if(v.schemaVersion!==1)fail('Versione del movimento non supportata','UNSUPPORTED_MOVEMENT_VERSION');
 const protocolKind=choice(v.protocolKind,['FREE_OBSERVATION'] as const,'Tipo di osservazione');
 const g=movementFields(v.gesture,['code','catalogVersion','description','variant']);
 const code=choice(g.code,['SQUAT','STEP','WALK','REACH','OTHER'] as const,'Gesto');
 const catalogVersion=choice(g.catalogVersion,['1'] as const,'Versione del catalogo');
 const gesture={code,catalogVersion,description:text(g.description,'Descrizione del gesto',240,code==='OTHER'),variant:text(g.variant,'Variante',240)};
 let phase:MovementContextV1['phase'];
 if(v.phase!==undefined){
  const raw=object(v.phase);const scope=choice(raw.scope,['WHOLE_MOVEMENT','PHASE'] as const,'Ambito della fase');
  const p=movementFields(raw,scope==='PHASE'?['scope','code']:['scope']);
  phase=scope==='WHOLE_MOVEMENT'?{scope}:{scope,code:choice(p.code,movementPhases[code] as readonly string[],'Fase del gesto')};
 }
 let segment:MovementContextV1['segment'];
 if(v.segment!==undefined){
  const raw=object(v.segment);const scope=choice(raw.scope,['WHOLE_MOVEMENT','SEGMENT'] as const,'Ambito anatomico');
  const s=movementFields(raw,scope==='SEGMENT'?['scope','regionId','atlasVersion']:['scope']);
  if(scope==='WHOLE_MOVEMENT')segment={scope};
  else {
   const regionId=text(s.regionId,'Segmento',160,true)!;
   if(!movementRegions.has(regionId))fail('Segmento anatomico non disponibile');
   const atlasVersion=choice(s.atlasVersion,['clinical-body-v1'] as const,'Versione anatomica');
   const requiredSide=regionId.includes('_left_')?'LEFT':regionId.includes('_right_')?'RIGHT':null;
   if(requiredSide&&finding.side!==requiredSide)fail('Lato non coerente con il segmento anatomico');
   segment={scope,regionId,atlasVersion};
  }
 }
 const category=choice(v.category,['PAIN','CONTROL','SUPPORT','OTHER'] as const,'Categoria');
 let responseCode:MovementContextV1['responseCode'];
 if(v.responseCode!==undefined){
  if(category==='CONTROL')responseCode=choice(v.responseCode,['NONE','MEDIAL','LATERAL','COMPENSATION','INTERRUPTED','NOT_ASSESSABLE'] as const,'Risposta di controllo');
  else if(category==='SUPPORT')responseCode=choice(v.responseCode,['SYMMETRIC','ASYMMETRIC','UNSTABLE','NOT_ASSESSABLE'] as const,'Risposta di appoggio');
  else fail('La categoria non prevede una risposta codificata');
  if(['MEDIAL','LATERAL'].includes(responseCode)&&!(segment?.scope==='SEGMENT'&&segment.regionId.endsWith('_knee')))fail('La deviazione richiede un segmento del ginocchio');
  if(responseCode==='NOT_ASSESSABLE'&&finding.collectionState!=='NOT_ASSESSABLE')fail('Lo stato deve indicare non valutabile');
  if(finding.collectionState==='NOT_ASSESSABLE'&&responseCode!=='NOT_ASSESSABLE')fail('Una rilevazione non valutabile non può contenere una risposta osservata');
  if(['NOT_COLLECTED','DECLINED'].includes(finding.collectionState))fail('Una rilevazione non raccolta non può contenere una risposta');
 }
 let reproduction:MovementContextV1['reproduction'];
 if(v.reproduction!==undefined){
  if(category!=='PAIN')fail('La riproduzione del sintomo riguarda il dolore');
  if(['NOT_COLLECTED','NOT_ASSESSABLE','DECLINED'].includes(finding.collectionState))fail('Una rilevazione non raccolta non può contenere la riproduzione del sintomo');
  reproduction=choice(v.reproduction,['YES','NO','UNKNOWN'] as const,'Riproduzione del sintomo');
 }
 let conditions:MovementContextV1['conditions'];
 if(v.conditions!==undefined){
  const c=movementFields(v.conditions,['execution','repetitions','stepHeightCm','supportingSide','externalSupport','personAssistance','notes']);
  const execution=c.execution===undefined?undefined:choice(c.execution,['COMPLETED','PARTIAL','NOT_EXECUTABLE'] as const,'Esecuzione');
  const repetitions=numeric(c.repetitions,'Ripetizioni',0);
  if(repetitions!==undefined&&!Number.isSafeInteger(repetitions))fail('Le ripetizioni devono essere un numero intero');
  if(execution==='NOT_EXECUTABLE'&&repetitions!==undefined&&repetitions>0)fail('Un gesto non eseguibile non può avere ripetizioni completate');
  const stepHeightCm=numeric(c.stepHeightCm,'Altezza del gradino',0);
  if(stepHeightCm!==undefined&&code!=='STEP')fail('L’altezza del gradino richiede il gesto Gradino');
  if(c.supportingSide!==undefined&&code!=='STEP')fail('Il lato di appoggio richiede il gesto Gradino');
  conditions={execution,repetitions,stepHeightCm,supportingSide:c.supportingSide===undefined?undefined:choice(c.supportingSide,['LEFT','RIGHT','BILATERAL'] as const,'Lato di appoggio'),externalSupport:text(c.externalSupport,'Appoggio esterno',240),personAssistance:text(c.personAssistance,'Assistenza della persona',240),notes:text(c.notes,'Condizioni')};
 }
 if(finding.intensity!==undefined&&finding.intensity!==null||finding.observationId!==undefined&&finding.observationId!==null||finding.bodyPoint!==undefined)fail('Il movimento descrittivo non accetta intensità, misure o punti 2D');
 return {schemaVersion:1,protocolKind,gesture,...(phase?{phase}:{}),...(segment?{segment}:{}),category,...(responseCode?{responseCode}:{}),...(reproduction?{reproduction}:{}),...(conditions?{conditions}:{})};
}
/** Validate the complete persisted format before allowing a v1 writer to replace it. */
export function supportsMovementFinding(data:Record<string,any>):boolean {
 if(data.movement===undefined)return true;
 try{validateRecordData('FINDING',data);return true;}catch{return false;}
}
export function assertMovementFindingUpdate(previous:Record<string,any>,next:Record<string,any>):void {
 object(next);
 const hadMovement=previous.movement!==undefined;const hasMovement=next.movement!==undefined;
 if(hadMovement&&!supportsMovementFinding(previous))fail('Questo formato del movimento è consultabile ma non modificabile','UNSUPPORTED_MOVEMENT_VERSION',409);
 if(hadMovement!==hasMovement)fail('Il tipo di rilevazione non può essere convertito. Crea una nuova rilevazione distinta.','MOVEMENT_SCHEMA_CHANGE',409);
}
function painFields(value:unknown,keys:string[]):Record<string,any>{
 const result=keep(object(value),keys);if(Object.values(result).some(item=>item===null))fail('I campi del dolore non raccolti devono essere omessi');return result;
}
function validatePain(value:unknown,finding:Record<string,any>):PainContextV1 {
 const v=painFields(value,['schemaVersion','contextType','activity','timeframe','periodText','observedOn','missingReason','location']);
 if(v.schemaVersion!==1)fail('Versione del dolore non supportata','UNSUPPORTED_PAIN_VERSION');
 if(finding.movement!==undefined)fail('Dolore e movimento richiedono rilevazioni distinte');
 if(finding.code!=='pain_nrs'||(finding.scale!==undefined&&finding.scale!=='0_10'))fail('Il dolore richiede il codice pain_nrs e la scala NRS 0-10');
 if(finding.observationId!=null)fail('La misura del dolore viene collegata dal server');
 for(const key of ['bodyPoint','region','method','unit'])if(finding[key]!=null)fail('Il dolore usa sede e protocollo dedicati: '+key+' non ammesso');
 const contextType=v.contextType===undefined?undefined:choice(v.contextType,['NOW','REST','ACTIVITY','WORST'] as const,'Contesto del dolore');
 const timeframe=v.timeframe===undefined?undefined:choice(v.timeframe,['NOW','LAST_24_HOURS','LAST_7_DAYS','OTHER'] as const,'Periodo del dolore');
 const missingReason=v.missingReason===undefined?undefined:choice(v.missingReason,['UNKNOWN','NOT_PERFORMED'] as const,'Motivo del dato mancante');
 const intensity=numeric(finding.intensity,'Intensità',0,10);
 if(intensity!==undefined&&(!Number.isInteger(intensity)||!['PRESENT','ABSENT'].includes(finding.collectionState)||(finding.collectionState==='ABSENT'&&intensity!==0)))fail('Intensità NRS e stato del dolore non coerenti');
 if(missingReason&&intensity!==undefined)fail('Numero e motivo del dato mancante sono alternativi');
 if(missingReason==='UNKNOWN'&&!['PRESENT','UNCERTAIN','NOT_ASSESSABLE'].includes(finding.collectionState))fail('Intensità sconosciuta e stato del dolore non coerenti');
 if(missingReason==='NOT_PERFORMED'&&(contextType!=='ACTIVITY'||!['NOT_COLLECTED','NOT_ASSESSABLE'].includes(finding.collectionState)))fail('Attività non svolta richiede contesto attività e stato non raccolto o non valutabile');
 let observedOn:string|undefined;
 if(v.observedOn!==undefined){
  if(typeof v.observedOn!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.observedOn)||!Number.isFinite(Date.parse(v.observedOn+'T00:00:00.000Z'))||new Date(v.observedOn+'T00:00:00.000Z').toISOString().slice(0,10)!==v.observedOn)fail('Data clinica non valida');
  observedOn=v.observedOn;
 }
 let location:PainContextV1['location'];
 if(v.location!==undefined){
  const l=painFields(v.location,['regionId','atlasVersion']);const regionId=text(l.regionId,'Sede del dolore',160,true)!;
  if(!movementRegions.has(regionId))fail('Sede anatomica non disponibile');
  const atlasVersion=choice(l.atlasVersion,['clinical-body-v1'] as const,'Versione anatomica');
  const requiredSide=regionId.includes('_left_')?'LEFT':regionId.includes('_right_')?'RIGHT':null;
  if(requiredSide&&finding.side!==requiredSide)fail('Lato non coerente con la sede anatomica');
  location={regionId,atlasVersion};
 }
 return {schemaVersion:1,...(contextType?{contextType}:{}),activity:text(v.activity,'Attività',240),...(timeframe?{timeframe}:{}),periodText:text(v.periodText,'Descrizione del periodo',240),...(observedOn?{observedOn}:{}),...(missingReason?{missingReason}:{}),...(location?{location}:{})};
}
/** The server-derived link is the only field excluded from complete persisted-format validation. */
export function supportsPainFinding(data:Record<string,any>):boolean {
 if(data.pain===undefined)return true;
 try{if(data.observationId!=null)uuid(data.observationId,'Rilevazione');validateRecordData('FINDING',{...data,observationId:undefined});return true;}catch{return false;}
}
export function assertPainFindingUpdate(previous:Record<string,any>,next:Record<string,any>):void {
 object(next);const hadPain=previous.pain!==undefined;const hasPain=next.pain!==undefined;
 if(hadPain&&!supportsPainFinding(previous))fail('Questo formato del dolore è consultabile ma non modificabile','UNSUPPORTED_PAIN_VERSION',409);
 if(hadPain!==hasPain)fail('Il tipo di rilevazione non può essere convertito. Crea una nuova rilevazione distinta.','PAIN_SCHEMA_CHANGE',409);
}
/** Explicit clinical context only: the date is separate so different days may form a trend. */
export function painObservationContext(data:Record<string,any>){
 const p=data.pain;
 return {schemaVersion:1,problemId:data.problemId??null,location:p.location?{regionId:p.location.regionId,atlasVersion:p.location.atlasVersion}:null,side:data.side??null,source:data.source,contextType:p.contextType??null,activity:p.activity??null,timeframe:p.timeframe??null,periodText:p.periodText??null};
}
export function painMeasurementComplete(data:Record<string,any>):boolean {
 const p=data.pain;return data.intensity!=null&&!!p.observedOn&&!!p.contextType&&(p.contextType!=='ACTIVITY'||!!p.activity)&&(p.contextType!=='WORST'||!!p.timeframe)&&(p.timeframe!=='OTHER'||!!p.periodText);
}
function validateProblemPainDetails(value:unknown):ProblemPainDetailsV1 {
 const v=keep(object(value),['schemaVersion','collectionState','source','reviewedOn','onsetRecall','onset','quality','qualityOther','aggravating','aggravatingOther','relief','reliefOther','trend','frequency','episodeDuration','radiation','radiationDescription','behavior','trauma','notes']);
 if(Object.values(v).some(item=>item===null))fail('I campi degli approfondimenti non raccolti devono essere omessi');
 if(v.schemaVersion!==1)fail('Versione degli approfondimenti del dolore non supportata','UNSUPPORTED_PAIN_DETAILS_VERSION');
 const optionalChoice=<T extends string>(key:string,options:readonly T[],label:string):T|undefined=>v[key]===undefined?undefined:choice(v[key],options,label);
 const multiple=<T extends string>(key:string,options:readonly T[]):T[]|undefined=>{
  if(v[key]===undefined)return undefined;
  if(!Array.isArray(v[key])||v[key].length>options.length||new Set(v[key]).size!==v[key].length)fail('Scelte degli approfondimenti non valide: '+key);
  return v[key].map((item:unknown)=>choice(item,options,key));
 };
 let reviewedOn:string|undefined;
 if(v.reviewedOn!==undefined){
  if(typeof v.reviewedOn!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.reviewedOn)||!Number.isFinite(Date.parse(v.reviewedOn+'T00:00:00.000Z'))||new Date(v.reviewedOn+'T00:00:00.000Z').toISOString().slice(0,10)!==v.reviewedOn)fail('Data della raccolta non valida');
  reviewedOn=v.reviewedOn;
 }
 const relief=multiple('relief',['REST','POSITION','MOVEMENT','OTHER','UNKNOWN'] as const);
 if(relief?.includes('UNKNOWN')&&relief.length!==1)fail('Sollievo non noto non può coesistere con fattori allevianti indicati');
 // Conditional text remains stored when its current choice changes. Readers distinguish it from the current answer.
 return {schemaVersion:1,collectionState:optionalChoice('collectionState',['NOT_COLLECTED','PRESENT','ABSENT','UNCERTAIN'] as const,'Stato del dolore'),source:optionalChoice('source',['PATIENT','CAREGIVER','PROFESSIONAL','DOCUMENT'] as const,'Fonte del racconto'),reviewedOn,
  onsetRecall:optionalChoice('onsetRecall',['KNOWN','UNKNOWN'] as const,'Ricordo dell’esordio'),onset:text(v.onset,'Esordio del dolore',240),
  quality:multiple('quality',['STABBING','DULL','BURNING','OTHER'] as const),qualityOther:text(v.qualityOther,'Altra caratteristica',240),
  aggravating:multiple('aggravating',['ACTIVITY','REST','POSITION','OTHER'] as const),aggravatingOther:text(v.aggravatingOther,'Altre condizioni aggravanti',240),
  relief,reliefOther:text(v.reliefOther,'Altro sollievo',240),trend:optionalChoice('trend',['IMPROVING','STABLE','WORSENING','VARIABLE'] as const,'Andamento'),frequency:optionalChoice('frequency',['INTERMITTENT','CONTINUOUS','UNKNOWN'] as const,'Frequenza'),episodeDuration:text(v.episodeDuration,'Durata degli episodi',240),
  radiation:optionalChoice('radiation',['YES','NO','UNKNOWN'] as const,'Irradiazione'),radiationDescription:text(v.radiationDescription,'Distribuzione riferita'),behavior:text(v.behavior,'Comportamento nelle 24 ore'),trauma:optionalChoice('trauma',['YES','NO','UNKNOWN'] as const,'Trauma riferito'),notes:text(v.notes,'Note sul dolore')};
}
/** A known extension can only be rewritten when the entire persisted problem format is understood. */
export function supportsProblemPainDetails(data:Record<string,any>):boolean {
 if(data.painDetails===undefined)return true;
 try{validateRecordData('PROBLEM',data);return true;}catch{return false;}
}
export function assertProblemPainDetailsUpdate(previous:Record<string,any>,next:Record<string,any>):void {
 object(next);
 if(previous.painDetails!==undefined&&!supportsProblemPainDetails(previous))fail('Questo formato degli approfondimenti è consultabile ma non modificabile','UNSUPPORTED_PAIN_DETAILS_VERSION',409);
 if(previous.painDetails!==undefined&&next.painDetails===undefined)fail('Gli approfondimenti del dolore devono essere conservati nella modifica del problema','PAIN_DETAILS_SCHEMA_CHANGE',409);
}
function validateProblemNarrative(value:unknown):ProblemNarrativeV1 {
 const v=keep(object(value),['schemaVersion','activity','patientGoal']);
 if(Object.values(v).some(item=>item===null))fail('I campi narrativi non raccolti devono essere omessi');
 if(v.schemaVersion!==1)fail('Versione della narrativa del problema non supportata','UNSUPPORTED_PROBLEM_NARRATIVE_VERSION');
 return {schemaVersion:1,activity:text(v.activity,'Attività del problema',240),patientGoal:text(v.patientGoal,'Attività da recuperare')};
}
/** Narrative and pain details share one persisted problem and must both survive replacement updates. */
export function supportsProblemNarrative(data:Record<string,any>):boolean {
 if(data.narrative===undefined)return true;
 try{validateRecordData('PROBLEM',data);return true;}catch{return false;}
}
export function assertProblemNarrativeUpdate(previous:Record<string,any>,next:Record<string,any>):void {
 object(next);
 if(previous.narrative!==undefined&&!supportsProblemNarrative(previous))fail('Questo formato della narrativa è consultabile ma non modificabile','UNSUPPORTED_PROBLEM_NARRATIVE_VERSION',409);
 if(previous.narrative!==undefined&&next.narrative===undefined)fail('La narrativa deve essere conservata nella modifica del problema','PROBLEM_NARRATIVE_SCHEMA_CHANGE',409);
}
function validateProblemStiffnessDetails(value:unknown):ProblemStiffnessDetailsV1 {
 const v=keep(object(value),['schemaVersion','collectionState','source','reviewedOn','intensity','intensityReason','duration','durationUnit','durationState','timing','timingOther','frequency','movement','onsetRecall','onset','onsetPrecision','trend','limitedMovements','impact','notes']);
 if(Object.values(v).some(item=>item===null))fail('I campi della rigidità non raccolti devono essere omessi');
 if(v.schemaVersion!==1)fail('Versione della raccolta di rigidità non supportata','UNSUPPORTED_STIFFNESS_DETAILS_VERSION');
 const optionalChoice=<T extends string>(key:string,options:readonly T[],label:string):T|undefined=>v[key]===undefined?undefined:choice(v[key],options,label);
 const intensity=numeric(v.intensity,'Rigidità percepita',0,10);
 if(intensity!==undefined&&!Number.isInteger(intensity))fail('La rigidità percepita richiede un valore intero da 0 a 10');
 const intensityReason=optionalChoice('intensityReason',['UNKNOWN'] as const,'Motivo dell’intensità mancante');
 if(intensity!==undefined&&intensityReason!==undefined)fail('Numero e motivo dell’intensità mancante sono alternativi');
 let reviewedOn:string|undefined;
 if(v.reviewedOn!==undefined){
  if(typeof v.reviewedOn!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.reviewedOn)||!Number.isFinite(Date.parse(v.reviewedOn+'T00:00:00.000Z'))||new Date(v.reviewedOn+'T00:00:00.000Z').toISOString().slice(0,10)!==v.reviewedOn)fail('Data della raccolta non valida');
  reviewedOn=v.reviewedOn;
 }
 let timing:ProblemStiffnessDetailsV1['timing'];
 if(v.timing!==undefined){
  if(!Array.isArray(v.timing)||v.timing.length>5||new Set(v.timing).size!==v.timing.length)fail('Momenti della rigidità non validi');
  timing=v.timing.map((item:unknown)=>choice(item,['MORNING','AFTER_REST','AFTER_ACTIVITY','ALWAYS','OTHER'] as const,'Momento della rigidità'));
 }
 // State and perceived intensity remain independent reported answers. Inactive duration and conditional text are retained.
 return {schemaVersion:1,collectionState:optionalChoice('collectionState',['NOT_COLLECTED','PRESENT','ABSENT','UNCERTAIN'] as const,'Stato della rigidità'),source:optionalChoice('source',['PATIENT','CAREGIVER','PROFESSIONAL','DOCUMENT'] as const,'Fonte della raccolta'),reviewedOn,intensity,intensityReason,
  duration:numeric(v.duration,'Durata della rigidità',0),durationUnit:optionalChoice('durationUnit',['MINUTES','HOURS'] as const,'Unità della durata'),durationState:optionalChoice('durationState',['ENDED','ONGOING','UNKNOWN'] as const,'Stato della durata'),timing,timingOther:text(v.timingOther,'Altro momento',240),
  frequency:optionalChoice('frequency',['INTERMITTENT','CONTINUOUS','UNKNOWN'] as const,'Frequenza'),movement:optionalChoice('movement',['REDUCES','SAME','INCREASES','UNKNOWN'] as const,'Risposta al movimento'),onsetRecall:optionalChoice('onsetRecall',['KNOWN','WITH_PAIN','UNKNOWN'] as const,'Ricordo dell’esordio'),onset:text(v.onset,'Esordio della rigidità',240),onsetPrecision:text(v.onsetPrecision,'Precisione del periodo',240),trend:optionalChoice('trend',['IMPROVING','STABLE','WORSENING','VARIABLE'] as const,'Andamento'),limitedMovements:text(v.limitedMovements,'Movimenti percepiti come limitati',240),impact:text(v.impact,'Impatto sulle attività'),notes:text(v.notes,'Note sulla rigidità')};
}
/** An extension is editable only when the entire persisted problem, including the other extensions, is understood. */
export function supportsProblemStiffnessDetails(data:Record<string,any>):boolean {
 if(data.stiffnessDetails===undefined)return true;
 try{validateRecordData('PROBLEM',data);return true;}catch{return false;}
}
export function assertProblemStiffnessDetailsUpdate(previous:Record<string,any>,next:Record<string,any>):void {
 object(next);
 if(previous.stiffnessDetails!==undefined&&!supportsProblemStiffnessDetails(previous))fail('Questo formato della rigidità è consultabile ma non modificabile','UNSUPPORTED_STIFFNESS_DETAILS_VERSION',409);
 if(previous.stiffnessDetails!==undefined&&next.stiffnessDetails===undefined)fail('La raccolta della rigidità deve essere conservata nella modifica del problema','STIFFNESS_DETAILS_SCHEMA_CHANGE',409);
}
export function validateRecordData(kind:RecordKind,value:unknown):Record<string,any>{
 const data=object(value);
 switch(kind){
 case 'PROBLEM':{
 const v=keep(data,['region','side','onset','description','domains','priority','painDetails','narrative','stiffnessDetails','clinicalDetails','locationDetails']);
 return {...v,region:text(v.region,'Sede',160),side:v.side===undefined?undefined:choice(v.side,sides,'Lato'),onset:text(v.onset,'Esordio',200),description:text(v.description,'Descrizione'),domains:strings(v.domains,'Ambiti'),priority:numeric(v.priority,'Priorità',0,100),...(v.painDetails===undefined?{}:{painDetails:validateProblemPainDetails(v.painDetails)}),...(v.narrative===undefined?{}:{narrative:validateProblemNarrative(v.narrative)}),...(v.stiffnessDetails===undefined?{}:{stiffnessDetails:validateProblemStiffnessDetails(v.stiffnessDetails)}),...(v.clinicalDetails===undefined?{}:{clinicalDetails:validateClinicalDetails(v.clinicalDetails)}),...(v.locationDetails===undefined?{}:{locationDetails:validateLocationDetails(v.locationDetails)})};
 }
 case 'GOAL':{
 const v=keep(data,['description','metricCode','baselineObservationId','target','unit','dueDate','state']);
 return {...v,description:text(v.description,'Descrizione'),metricCode:text(v.metricCode,'Parametro',160),baselineObservationId:uuid(v.baselineObservationId,'Misura iniziale',false),target:numeric(v.target,'Obiettivo'),unit:text(v.unit,'Unità',80),dueDate:date(v.dueDate,'Scadenza'),state:choice(v.state,['NOT_STARTED','IN_PROGRESS','ACHIEVED','SUSPENDED','ARCHIVED'],'Stato obiettivo','NOT_STARTED')};
 }
 case 'FINDING':{
 const v=keep(data,['problemId','code','label','source','collectionState','intensity','scale','unit','side','region','method','notes','observationId','bodyPoint','movement','pain','assessment','templateResponse','comparison','reassessment']);
 const scale=choice(v.scale,['0_10','0_100'] as const,'Scala','0_10');const intensity=numeric(v.intensity,'Intensità',0,scale==='0_10'?10:100);
 const state=choice(v.collectionState,['NOT_COLLECTED','PRESENT','ABSENT','UNCERTAIN','NOT_ASSESSABLE','DECLINED'],'Stato');
 if(['NOT_COLLECTED','NOT_ASSESSABLE','DECLINED'].includes(state)&&(intensity!==undefined||v.observationId))fail('Una rilevazione non raccolta non può avere un risultato');
 const movement=v.movement===undefined?undefined:validateMovement(v.movement,v);
 const pain=v.pain===undefined?undefined:validatePain(v.pain,v);
 const reassessment=v.reassessment===undefined?undefined:validateReassessment(v.reassessment);
 const typed=['assessment','templateResponse','comparison'].filter(key=>v[key]!==undefined);
 if(typed.length>1||typed.length&&(v.movement!==undefined||v.pain!==undefined||v.intensity!=null||v.observationId!=null||v.bodyPoint!=null))fail('Una scheda strutturata non può essere combinata con altre rilevazioni');
 const assessment=v.assessment===undefined?undefined:validateAssessment(v.assessment);const templateResponse=v.templateResponse===undefined?undefined:validateTemplateResponse(v.templateResponse);const comparison=v.comparison===undefined?undefined:validateComparison(v.comparison);
 if(assessment&&v.code!==assessment.kind)fail('Codice scheda non coerente');
 let point;if(v.bodyPoint){const p=object(v.bodyPoint);point={x:numeric(p.x,'Posizione X',0,1),y:numeric(p.y,'Posizione Y',0,1),view:choice(p.view,['front','back'],'Vista')};if(point.x===undefined||point.y===undefined)fail('Coordinate mancanti');}
 return {problemId:uuid(v.problemId,'Problema',false),code:text(v.code,'Codice',160,true),label:text(v.label,'Etichetta',180),source:choice(v.source,['PATIENT','CAREGIVER','PROFESSIONAL','DOCUMENT','DEVICE'],'Fonte'),collectionState:state,intensity:intensity??null,scale,unit:text(v.unit,'Unità',80),side:v.side===undefined?undefined:choice(v.side,sides,'Lato'),region:text(v.region,'Sede',160),method:text(v.method,'Metodo',200),notes:text(v.notes,'Note'),observationId:uuid(v.observationId,'Rilevazione',false),bodyPoint:point,...(movement?{movement}:{}),...(pain?{pain}:{}),...(assessment?{assessment}:{}),...(templateResponse?{templateResponse}:{}),...(comparison?{comparison}:{}),...(reassessment?{reassessment}:{})};
 }
 case 'PROGRAM':{
 const v=keep(data,['discipline','items','objectiveIds','instructions','frequency']);const discipline=choice(v.discipline,['PHYSIO','PT'],'Professione');
 if(!Array.isArray(v.items)||v.items.length>300)fail('Attività non valide');const ids=new Set<string>();
 const items=v.items.map((raw:any)=>{const item=keep(object(raw),['id','category','title','exerciseId','day','block','side','sets','reps','durationSeconds','distance','load','loadUnit','loadMode','loadDescription','restSeconds','instructions','details']);
 const id=uuid(item.id,'Attività')!;if(ids.has(id))fail('Attività ripetuta');ids.add(id);
 const category=choice(item.category,['MANUAL_THERAPY','INSTRUMENTAL_THERAPY','EXERCISE','EDUCATION'],'Categoria');
 if(discipline==='PT'&&['MANUAL_THERAPY','INSTRUMENTAL_THERAPY'].includes(category))fail('Categoria non disponibile al personal trainer');
 const result:any={id,category,title:text(item.title,'Nome attività',240,true),exerciseId:uuid(item.exerciseId,'Esercizio',false)};
 for(const k of ['day','block','side','loadUnit','loadDescription','instructions'])result[k]=text(item[k],k,k==='instructions'?4000:240);
 for(const k of ['sets','reps','durationSeconds','distance','load','restSeconds'])result[k]=numeric(item[k],k,0);
 if(item.details!==undefined)result.details=validateProgramItemDetails(item.details,category);
 if(item.loadMode!==undefined)result.loadMode=choice(item.loadMode,['TOTAL','PER_SIDE','PER_DUMBBELL','MACHINE','DESCRIPTION'],'Tipo di carico');
 if(result.load!==undefined&&(!result.loadUnit||!result.loadMode))fail('Il carico richiede unità e modalità');return result;
 });
 return {discipline,items,objectiveIds:strings(v.objectiveIds,'Obiettivi'),instructions:text(v.instructions,'Istruzioni'),frequency:text(v.frequency,'Frequenza',200)};
 }
 case 'SESSION':{
 const v=keep(data,['programId','programSnapshot','results','notes','startedAt','endedAt','state']);
 if(!Array.isArray(v.results)||v.results.length>300)fail('Risultati non validi');const ids=new Set<string>();
 const results=v.results.map((raw:any)=>{const r=keep(object(raw),['itemId','status','replacement','sets','pain','effort','notes','details']);
 const itemId=uuid(r.itemId,'Attività')!;if(ids.has(itemId))fail('Attività ripetuta');ids.add(itemId);
 const status=choice(r.status,['NOT_RECORDED','IN_PROGRESS','PERFORMED','PARTIAL','INTERRUPTED','NOT_PERFORMED'],'Esecuzione');
 if(r.sets!==undefined&&(!Array.isArray(r.sets)||r.sets.length>200))fail('Serie non valide');
 const sets=r.sets?.map((s:any)=>{s=keep(object(s),['reps','load','durationSeconds','distance','details']);return Object.fromEntries(Object.entries(s).map(([k,val])=>[k,k==='details'?validateSessionSetDetails(val):numeric(val,k,0)]));});
 if(['NOT_RECORDED','NOT_PERFORMED'].includes(status)&&sets?.length)fail('Serie registrate richiedono uno stato di esecuzione');
 return {itemId,status,sets,...(r.details===undefined?{}:{details:validateSessionResultDetails(r.details)}),replacement:text(r.replacement,'Sostituzione',240),pain:numeric(r.pain,'Dolore',0,10),effort:numeric(r.effort,'Sforzo',0,10),notes:text(r.notes,'Note')};});
 return {programId:uuid(v.programId,'Programma'),results,notes:text(v.notes,'Note'),startedAt:date(v.startedAt,'Inizio'),endedAt:date(v.endedAt,'Fine'),state:choice(v.state,['IN_PROGRESS','PAUSED','TO_CONFIRM'],'Stato seduta','IN_PROGRESS')};
 }
 case 'VISIT':{const v=keep(data,['reason','history','examination','conclusion','followUpDate']);return {reason:text(v.reason,'Motivo',4000,true),history:text(v.history,'Anamnesi',12000),examination:text(v.examination,'Esame',12000),conclusion:text(v.conclusion,'Conclusione',12000),followUpDate:date(v.followUpDate,'Controllo')};}
 case 'DIAGNOSIS':{const v=keep(data,['visitId','problemId','description','certainty','code','codingSystem','codingVersion','side']);return {...v,visitId:uuid(v.visitId,'Visita',false),problemId:uuid(v.problemId,'Problema',false),description:text(v.description,'Diagnosi',12000,true),certainty:choice(v.certainty,['SUSPECTED','CONFIRMED','TO_CLARIFY'],'Certezza'),code:text(v.code,'Codice',160),codingSystem:text(v.codingSystem,'Sistema',160),codingVersion:text(v.codingVersion,'Versione',80),side:v.side===undefined?undefined:choice(v.side,sides,'Lato')};}
 case 'PRESCRIPTION':{const v=keep(data,['visitId','type','description','instructions']);return {visitId:uuid(v.visitId,'Visita',false),type:choice(v.type,['MEDICATION','REHABILITATION','EXAMINATION','CONSULTATION','AID'],'Prescrizione'),description:text(v.description,'Descrizione',12000,true),instructions:text(v.instructions,'Istruzioni',12000)};}
 case 'REPORT':{const v=keep(data,['visitId','text']);return {visitId:uuid(v.visitId,'Visita',false),text:text(v.text,'Referto',60000,true)};}
 case 'DOCUMENT':{const v=keep(data,['rawFileId','documentType','source','reviewStatus','problemId','videoAnalysis']);return {rawFileId:uuid(v.rawFileId,'File'),documentType:choice(v.documentType,['DOCUMENT','PHOTO','VIDEO'],'Tipo documento'),source:text(v.source,'Fonte',240),reviewStatus:choice(v.reviewStatus,['UNREAD','READ','VERIFIED'],'Verifica','UNREAD'),problemId:uuid(v.problemId,'Problema',false),...(v.videoAnalysis===undefined?{}:{videoAnalysis:validateVideoAnalysis(v.videoAnalysis)})};}
 }
}
export function mayReadRecord(record:{authorUserId:string;visibility:string;status:string},userId:string,level:string):boolean{
 if(record.visibility==='CLINICAL'&&level!=='CLINICAL')return false;
 if(record.authorUserId===userId)return true;return record.status==='CONFIRMED'&&(record.visibility==='OPERATIONAL'||level==='CLINICAL');
}
export function assertPathTransition(current:string,next:string){if(current===next)return;if(!({ACTIVE:['SUSPENDED','COMPLETED'],SUSPENDED:['ACTIVE','COMPLETED'],COMPLETED:[]} as Record<string,string[]>)[current]?.includes(next))fail('Transizione del percorso non consentita','INVALID_STATE',409);}
export function comparableKey(observation:any):string{const key:any[]=[observation.metricCode,observation.unit,observation.side,observation.metadata?.protocol??null,observation.metadata?.protocolVersion??null,observation.calculationMethod??null,observation.metadata?.method??null,observation.aggregation??null,observation.provenance,observation.sourceId??null,observation.metadata?.source??null,observation.metadata?.clinicalSide??null];
 if(observation.metadata?.clinicalReassessmentSourceCurrent===false)key.push(['REASSESSMENT_SOURCE_CHANGED',observation.id]);
 if(observation.metadata?.clinicalReassessment?.conditionsConfirmed===false)key.push(['REASSESSMENT_CONDITIONS_UNCONFIRMED',observation.id]);
 const p=observation.metadata?.painContext;
 if(p){key.push(['PAIN_NRS_V1',p.schemaVersion,p.problemId??null,p.location?.atlasVersion??null,p.location?.regionId??null,p.side??null,p.source??null,p.contextType??null,p.activity??null,p.timeframe??null,p.periodText??null]);if(!p.problemId||!p.location)key.push(observation.id);}
 return JSON.stringify(key);
}

function validateTemplateScale(value:unknown){const v=exact(value,['min','max','unit']);const min=numeric(v.min,'Minimo'),max=numeric(v.max,'Massimo');if(min===undefined||max===undefined||min>=max)fail('Intervallo scala non valido');return {min,max,unit:text(v.unit,'Unità',80)};}
function validateTemplateReference(value:unknown){const v=exact(value,['type','description']);return {type:choice(v.type,['NONE','PREVIOUS','FIRST','EXPLICIT'] as const,'Riferimento'),description:text(v.description,'Descrizione',4000)};}
const completionKeys:Partial<Record<RecordKind,string[]>>={PROBLEM:['clinicalDetails','locationDetails'],FINDING:['assessment','templateResponse','comparison','reassessment'],DOCUMENT:['videoAnalysis']};
export function supportsCompletionData(kind:RecordKind,data:any):boolean {
 const keys=completionKeys[kind]??[];const nested=kind==='PROGRAM'?Array.isArray(data?.items)&&data.items.some((item:any)=>item.details!==undefined):kind==='SESSION'?Array.isArray(data?.results)&&data.results.some((result:any)=>result.details!==undefined||Array.isArray(result.sets)&&result.sets.some((set:any)=>set.details!==undefined)):false;if(!nested&&!keys.some(key=>data?.[key]!==undefined))return true;
 try{const copy={...data};if(kind==='FINDING'&&copy.pain)delete copy.observationId;if(copy.comparison){copy.comparison={...copy.comparison};delete copy.comparison.snapshots;}if(kind==='DOCUMENT')for(const key of ['fileName','mimeType','sizeBytes','checksumSha256'])delete copy[key];validateRecordData(kind,copy);return true;}catch{return false;}
}
export function assertCompletionUpdate(kind:RecordKind,previous:any,next:any){
 if(!supportsCompletionData(kind,previous))fail('Formato clinico consultabile ma non modificabile','UNSUPPORTED_CLINICAL_SCHEMA',409);
 if(kind==='PROGRAM')for(const item of previous.items??[]){const replacement=next?.items?.find((n:any)=>n.id===item.id);if(item.details!==undefined&&replacement&&replacement.details===undefined)fail('Conserva i dettagli dell’attività','CLINICAL_SCHEMA_CHANGE',409);}
 if(kind==='SESSION')for(const result of previous.results??[]){const replacement=next?.results?.find((n:any)=>n.itemId===result.itemId);if(result.details!==undefined&&replacement&&replacement.details===undefined)fail('Conserva i dettagli dell’esecuzione','CLINICAL_SCHEMA_CHANGE',409);}
 for(const key of completionKeys[kind]??[])if(previous[key]!==undefined&&next?.[key]===undefined)fail('La raccolta deve essere conservata nella modifica','CLINICAL_SCHEMA_CHANGE',409);
 if(kind==='FINDING')for(const key of completionKeys.FINDING!)if((previous[key]!==undefined)!==(next?.[key]!==undefined))fail('Il tipo di rilevazione non può essere convertito','CLINICAL_SCHEMA_CHANGE',409);
 if(kind==='FINDING'&&previous.comparison?.assessmentTrials!==undefined&&next.comparison?.assessmentTrials===undefined)fail('Conserva la selezione delle prove nella modifica del confronto','CLINICAL_SCHEMA_CHANGE',409);
 if(kind==='FINDING'&&previous.reassessment&&(previous.reassessment.sourceVersion!==next.reassessment?.sourceVersion||previous.reassessment.sourceTrialId!==next.reassessment?.sourceTrialId||previous.reassessment.sourceField!==next.reassessment?.sourceField))fail('La fonte della rivalutazione non può essere sostituita','CLINICAL_SCHEMA_CHANGE',409);
 if(kind==='FINDING'&&previous.assessment&&next.assessment?.kind!==previous.assessment.kind)fail('Il tipo di esame non può essere sostituito','CLINICAL_SCHEMA_CHANGE',409);
}

function validateTemplateReassessment(value:unknown){
 const v=exact(value,['repropose','showDifference','showPercentage']);
 for(const field of Object.keys(v))if(typeof v[field]!=='boolean')fail('Opzione rivalutazione non valida');
 return {...v} as {repropose?:boolean;showDifference?:boolean;showPercentage?:boolean};
}
function validateReassessment(value:unknown){
 const v=exact(value,['schemaVersion','sourceVersion','sourceTrialId','sourceField','conditionsConfirmed']);
 if(v.schemaVersion!==1)fail('Versione della rivalutazione non supportata','UNSUPPORTED_CLINICAL_SCHEMA');
 if(!Number.isInteger(v.sourceVersion)||v.sourceVersion<1)fail('Versione della fonte non valida');
 if(typeof v.conditionsConfirmed!=='boolean')fail('Conferma delle condizioni obbligatoria');
 const sourceField=text(v.sourceField,'Parametro della fonte',120,true)!;
 if(!/^[a-zA-Z][a-zA-Z0-9]*$/.test(sourceField))fail('Parametro della fonte non valido');
 return {schemaVersion:1 as const,sourceVersion:v.sourceVersion,...(v.sourceTrialId===undefined?{}:{sourceTrialId:uuid(v.sourceTrialId)!}),sourceField,conditionsConfirmed:v.conditionsConfirmed};
}
