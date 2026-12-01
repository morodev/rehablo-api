import {fail,object,text,uuid,choice,numeric} from './clinical.policy.js';
import catalog from '../clinical.assessment.catalog.js';

export function validateAssessmentAnswers(kind:string,value:unknown,scope:'PROBLEM'|'FINDING'|'HISTORY'){
 const schema=(catalog.schemas as Record<string,any>)[kind];if(!schema||schema.scope!==scope)fail('Scheda non supportata','UNSUPPORTED_ASSESSMENT_KIND');
 const validate=(raw:unknown,fields:any[],record=false):Record<string,any>=>{
  const v=exact(raw,[...(record?['id']:[]),...fields.map(f=>f.key)]);const result:Record<string,any>=record?{id:uuid(v.id)}:{};
  for(const field of fields){const input=v[field.key];if(input===undefined){if(field.required)fail(field.label+' obbligatorio');continue;}let output:any;
   switch(field.type){
    case 'choice':output=input===''?'':choice(input,field.options.map((o:any)=>o.value),field.label);break;
    case 'multi':if(!Array.isArray(input)||input.length>field.options.length||new Set(input).size!==input.length)fail(field.label+' non valido');output=input.map(item=>choice(item,field.options.map((o:any)=>o.value),field.label));break;
    case 'text':case 'textarea':output=text(input,field.label,field.maxLength??4000,field.required);break;
    case 'date':output=input===''?'':clinicalDay(input,field.label);break;
    case 'number':case 'scale':output=numeric(input,field.label,field.min??-Infinity,field.max??Infinity);if((field.integer||field.type==='scale')&&!Number.isInteger(output))fail(field.label+' richiede un intero');break;
    case 'records':{if(!Array.isArray(input)||input.length>(field.maxItems??200))fail(field.label+' non valido');output=input.map(item=>validate(item,field.fields,true));if(new Set(output.map((item:any)=>item.id)).size!==output.length)fail('Identificativo voce duplicato');break;}
    default:fail('Tipo campo non supportato');
   }result[field.key]=output;
  }return result;
 };
 const result=validate(value,schema.groups.flatMap((group:any)=>group.fields));
 if(kind==='strength'&&result.measurementMethod==='MANUAL'&&result.trials?.some((trial:any)=>trial.value!==undefined&&trial.value>5))fail('La forza manuale richiede un valore da 0 a 5');
 return result;
}
export function validateClinicalDetails(value:unknown){
 const v=exact(value,['schemaVersion','sections']);version(v,'Dettagli clinici');const sections=object(v.sections);if(Object.keys(sections).length>100)fail('Troppe sezioni');
 return {schemaVersion:1,sections:Object.fromEntries(Object.entries(sections).map(([kind,answers])=>[kind,validateAssessmentAnswers(kind,answers,'PROBLEM')]))};
}
export function validateAssessment(value:unknown){
 const v=exact(value,['schemaVersion','kind','answers']);version(v,'Esame');const kind=text(v.kind,'Scheda',120,true)!;return {schemaVersion:1,kind,answers:validateAssessmentAnswers(kind,v.answers,'FINDING')};
}

export function exact(value:unknown,keys:readonly string[],label='Raccolta'):Record<string,any>{
 const v=object(value);for(const key of Object.keys(v))if(!keys.includes(key)||v[key]===null)fail(label+': campo non supportato '+key);
 return v;
}
export function clinicalDay(value:unknown,label='Data'):string|undefined {
 if(value===undefined)return undefined;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value+'T00:00:00Z'))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)fail(label+' non valida');return value;
}
const optional=(v:any,key:string,values:readonly string[])=>v[key]===undefined?undefined:choice(v[key],values,key);
const version=(v:any,label:string)=>{if(v.schemaVersion!==1)fail(label+': versione non supportata','UNSUPPORTED_CLINICAL_SCHEMA');};
const clean=(v:Record<string,any>)=>Object.fromEntries(Object.entries(v).filter(([,value])=>value!==undefined));
const sources=['PATIENT','CAREGIVER','PROFESSIONAL','DOCUMENT'];
export const historyCategories=['conditions','surgery','admissions','trauma','medications','allergies','family','life','safety'] as const;
export function validatePatientHistory(value:unknown){
 const v=exact(value,['schemaVersion','categories']);version(v,'Anamnesi');const categories=exact(v.categories,historyCategories,'Categoria');
 return {schemaVersion:1,categories:Object.fromEntries(Object.entries(categories).map(([key,raw])=>[key,validateHistoryCategory(raw)]))};
}
export function validateHistoryCategory(value:unknown){
 return validateAssessmentAnswers('historyCategory',value,'HISTORY');
}

export const locationScopes=['problem','pain','stiffness','swelling','paresthesia','givingWay','locking','weakness','fatigue','scar'] as const;
const anatomyRegions=new Set(['front','back'].flatMap(surface=>[...['head','neck','trunk','lumbar','pelvis'].map(part=>surface+'_'+part),...['left','right'].flatMap(side=>[...['shoulder','arm','elbow','forearm','wrist','hand','thigh','knee','leg','ankle','foot'].map(part=>surface+'_'+side+'_'+part),...(surface==='back'?['back_'+side+'_heel']:[])])]));
function integer(value:unknown,label:string,min=0,max=150000){const n=numeric(value,label,min,max);if(n===undefined||!Number.isInteger(n))fail(label+' non valido');return n;}
function anchor(value:unknown){
 const v=exact(value,['meshId','atlasVersion','faceIndex','barycentric']);const bary=v.barycentric;
 if(!Array.isArray(bary)||bary.length!==3||bary.some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0||n>1)||Math.abs(bary.reduce((a,b)=>a+b,0)-1)>0.0001)fail('Coordinate baricentriche non valide');
 return {meshId:choice(v.meshId,['rehablo-mesh-75041-150000-b6d870d0'],'Identità mesh'),atlasVersion:choice(v.atlasVersion,['rehablo-body-regions-v1'],'Atlante'),faceIndex:integer(v.faceIndex,'Triangolo',0,149999),barycentric:[...bary]};
}
export function validateLocationDetails(value:unknown){
 const v=exact(value,['schemaVersion','locations']);version(v,'Sedi');const locations=exact(v.locations,locationScopes);let totalFaces=0,totalAnchors=0;
 return {schemaVersion:1,locations:Object.fromEntries(Object.entries(locations).map(([scope,raw])=>{
  const l=exact(raw,['regionId','atlasVersion','regionAnchor','marks']);const regionId=l.regionId===undefined?undefined:text(l.regionId,'Regione',160,true);const atlasVersion=optional(l,'atlasVersion',['rehablo-body-regions-v1']);
  if((regionId===undefined)!==(atlasVersion===undefined))fail('Regione e versione atlante devono essere registrati insieme');
  if(regionId&&!anatomyRegions.has(regionId))fail('Regione non supportata');
  if(l.regionAnchor!==undefined&&!regionId)fail('Una sede puntuale richiede una regione confermata');
  if(l.marks!==undefined&&(!Array.isArray(l.marks)||l.marks.length>100))fail('Segni non validi');const ids=new Set<string>();
  const marks=l.marks?.map((rawMark:any)=>{const m=exact(rawMark,['id','kind','anchors','faceIndices','region']);const id=text(m.id,'Segno',200,true)!;if(ids.has(id))fail('Segno duplicato');ids.add(id);const kind=choice(m.kind,['point','area'],'Tipo segno');
   if(!Array.isArray(m.anchors)||m.anchors.length<(kind==='point'?1:3)||m.anchors.length>(kind==='point'?1:2048))fail('Contorno non valido');totalAnchors+=m.anchors.length;if(totalAnchors>8192)fail('Troppi punti nella raccolta');
   const anchors=m.anchors.map(anchor);if(anchors.some((a:any)=>a.meshId!==anchors[0].meshId))fail('Il segno deve riferirsi alla stessa mesh');
   if(m.faceIndices!==undefined&&(!Array.isArray(m.faceIndices)||m.faceIndices.length>150000||kind==='point'))fail('Superficie non valida');
   const faceIndices=m.faceIndices?.map((n:unknown)=>integer(n,'Triangolo',0,149999));totalFaces+=faceIndices?.length??0;if(totalFaces>200000)fail('Superficie troppo estesa');if(faceIndices&&new Set(faceIndices).size!==faceIndices.length)fail('Triangolo duplicato');
   const region=text(m.region,'Regione',160);if(region!==undefined&&!anatomyRegions.has(region))fail('Regione segno non supportata');return clean({id,kind,anchors,faceIndices,region});
  });return [scope,clean({regionId,atlasVersion,regionAnchor:l.regionAnchor===undefined?undefined:anchor(l.regionAnchor),marks})];
 }))};
}

export function validateVideoAnalysis(value:unknown){
 const v=exact(value,['schemaVersion','annotations','comparison','phase','conditions','notes','observedOn']);version(v,'Analisi video');
 const validateAnnotations=(values:any)=>{
 if(values!==undefined&&(!Array.isArray(values)||values.length>300))fail('Annotazioni video non valide');const ids=new Set<string>();
 return values?.map((raw:any)=>{const a=exact(raw,['id','atSeconds','points','kind','label','frameWidth','frameHeight']);const id=uuid(a.id)!;if(ids.has(id))fail('Annotazione duplicata');ids.add(id);const kind=choice(a.kind,['ANGLE','POINT','LINE'],'Annotazione');
  if(!Array.isArray(a.points)||a.points.length!==({ANGLE:3,POINT:1,LINE:2}[kind]))fail('Punti annotazione non validi');
  const points=a.points.map((rawPoint:any)=>{const p=exact(rawPoint,['x','y']);const x=numeric(p.x,'X',0,1),y=numeric(p.y,'Y',0,1);if(x===undefined||y===undefined)fail('Coordinate mancanti');return {x,y};});const atSeconds=numeric(a.atSeconds,'Tempo video',0,86400);if(atSeconds===undefined)fail('Tempo video mancante');
  if((a.frameWidth===undefined)!==(a.frameHeight===undefined))fail('Dimensioni fotogramma incomplete');const frameWidth=a.frameWidth===undefined?undefined:integer(a.frameWidth,'Larghezza fotogramma',1,32768),frameHeight=a.frameHeight===undefined?undefined:integer(a.frameHeight,'Altezza fotogramma',1,32768);
  return clean({id,atSeconds,kind,points,label:text(a.label,'Etichetta',240),frameWidth,frameHeight});
 });};
 const annotations=validateAnnotations(v.annotations);let comparison;if(v.comparison!==undefined){const c=exact(v.comparison,['documentId','syncOffsetSeconds','currentSeconds','comparisonSeconds','annotations']);const syncOffsetSeconds=numeric(c.syncOffsetSeconds,'Offset',-86400,86400);if(syncOffsetSeconds===undefined)fail('Offset mancante');
 const currentSeconds=numeric(c.currentSeconds,'Fotogramma corrente',0,86400),comparisonSeconds=numeric(c.comparisonSeconds,'Fotogramma confronto',0,86400);if((currentSeconds===undefined)!==(comparisonSeconds===undefined))fail('Allineamento incompleto');if(currentSeconds!==undefined&&Math.abs(comparisonSeconds!-currentSeconds-syncOffsetSeconds)>0.001)fail('Offset non coerente con i fotogrammi');
 comparison=clean({documentId:uuid(c.documentId),syncOffsetSeconds,currentSeconds,comparisonSeconds,annotations:validateAnnotations(c.annotations)});}
 return clean({schemaVersion:1,annotations,comparison,phase:text(v.phase,'Fase',240),conditions:text(v.conditions,'Condizioni'),notes:text(v.notes,'Note'),observedOn:clinicalDay(v.observedOn)});
}

export const templateFieldTypes=['text','number','single','multi','date'] as const;
export function validateFieldDefinitions(value:unknown){
 if(!Array.isArray(value)||value.length>100)fail('Campi personalizzati non validi');const ids=new Set<string>();
 return value.map(raw=>{const f=exact(raw,['id','label','type','required','unit','min','max','options','depth']);const id=text(f.id,'Codice campo',120,true)!;if(!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id)||ids.has(id))fail('Codice campo non valido o duplicato');ids.add(id);const type=choice(f.type,templateFieldTypes,'Tipo campo');
  if(f.required!==undefined&&typeof f.required!=='boolean')fail('Obbligatorietà non valida');const min=numeric(f.min,'Minimo'),max=numeric(f.max,'Massimo');if(min!==undefined&&max!==undefined&&min>max)fail('Intervallo invertito');if(type!=='number'&&(min!==undefined||max!==undefined||f.unit!==undefined))fail('Unità e limiti richiedono un campo numerico');
  let options;if(f.options!==undefined){if(!['single','multi'].includes(type)||!Array.isArray(f.options)||f.options.length>100)fail('Opzioni non valide');const values=new Set<string>();options=f.options.map((rawOption:any)=>{const o=exact(rawOption,['value','label']);const value=text(o.value,'Valore opzione',120,true)!;if(values.has(value))fail('Opzione duplicata');values.add(value);return {value,label:text(o.label,'Etichetta opzione',240,true)!};});}
  if(['single','multi'].includes(type)&&!options?.length)fail('Il campo richiede opzioni');return clean({id,label:text(f.label,'Etichetta',240,true),type,required:f.required,unit:text(f.unit,'Unità',80),min,max,options,depth:optional(f,'depth',['PRIMARY','DETAIL'])});
 });
}
export function validateTemplateResponse(value:unknown){
 const v=exact(value,['schemaVersion','templateItemCode','answers']);version(v,'Risposte modello');const answers=object(v.answers);if(Object.keys(answers).length>100)fail('Troppe risposte');
 for(const [key,value]of Object.entries(answers)){if(!/^[a-zA-Z][a-zA-Z0-9_-]{0,119}$/.test(key)||value===null||!(typeof value==='string'&&value.length<=4000||typeof value==='number'&&Number.isFinite(value)||Array.isArray(value)&&value.length<=100&&new Set(value).size===value.length&&value.every(v=>typeof v==='string'&&v.length<=120)))fail('Risposta non valida');}
 return {schemaVersion:1,templateItemCode:text(v.templateItemCode,'Elemento modello',120,true)!,answers:{...answers}};
}
/** Definitions are immutable evaluation snapshots; incomplete required fields remain drafts. */
export function assertTemplateResponseSnapshot(response:any,snapshot:any){
 const item=snapshot?.items?.find((i:any)=>i.code===response.templateItemCode);if(!item?.fieldDefinitions)fail('Elemento assente dal modello della valutazione');const defs=validateFieldDefinitions(item.fieldDefinitions);
 for(const [id,value]of Object.entries(response.answers)){const f=defs.find(d=>d.id===id);if(!f)fail('Campo assente dal modello');switch(f.type){
  case 'text':if(typeof value!=='string'||value.length>4000)fail('Testo non valido');break;
  case 'number':if(typeof value!=='number'||!Number.isFinite(value)||f.min!==undefined&&value<f.min||f.max!==undefined&&value>f.max)fail('Numero fuori intervallo');break;
  case 'date':clinicalDay(value);break;
  case 'single':if(typeof value!=='string'||!f.options?.some((o:any)=>o.value===value))fail('Opzione non valida');break;
  case 'multi':if(!Array.isArray(value)||value.some(v=>!f.options?.some((o:any)=>o.value===v)))fail('Opzioni non valide');break;
 }}
}
export function validateComparison(value:unknown){
 const v=exact(value,['schemaVersion','observationIds','referenceObservationId','assessmentTrials','referenceAssessmentTrial']);version(v,'Confronto');
 const rawIds=v.observationIds===undefined?[]:v.observationIds;
 if(!Array.isArray(rawIds)||rawIds.length>100||new Set(rawIds).size!==rawIds.length)fail('Selezione misure non valida');
 const observationIds=rawIds.map((id:unknown)=>uuid(id)!);const referenceObservationId=uuid(v.referenceObservationId,'Riferimento',false);if(referenceObservationId&&!observationIds.includes(referenceObservationId))fail('Riferimento non selezionato');
 const reference=(raw:any)=>{const r=exact(raw,['findingId','trialId','field']);if(r.field!==undefined&&r.field!=='value')fail('Parametro della prova non supportato');return {findingId:uuid(r.findingId)!,trialId:uuid(r.trialId)!,...(r.field===undefined?{}:{field:'value' as const})};};
 if(v.assessmentTrials!==undefined&&(!Array.isArray(v.assessmentTrials)||v.assessmentTrials.length>100))fail('Selezione prove non valida');
 const assessmentTrials=v.assessmentTrials?.map(reference);const key=(r:any)=>r.findingId+':'+r.trialId;
 if(assessmentTrials&&new Set(assessmentTrials.map(key)).size!==assessmentTrials.length)fail('Prova duplicata');
 if(observationIds.length+(assessmentTrials?.length??0)<1||observationIds.length+(assessmentTrials?.length??0)>100)fail('Seleziona da 1 a 100 misure o prove');
 const referenceAssessmentTrial=v.referenceAssessmentTrial===undefined?undefined:reference(v.referenceAssessmentTrial);
 if(referenceAssessmentTrial&&!assessmentTrials?.some((r:any)=>key(r)===key(referenceAssessmentTrial)))fail('Prova di riferimento non selezionata');
 if(referenceAssessmentTrial&&referenceObservationId)fail('Scegli un solo riferimento');
 return clean({schemaVersion:1,observationIds,referenceObservationId,assessmentTrials,referenceAssessmentTrial});
}

export function validateProgramItemDetails(value:unknown,category:string){
 const v=exact(value,['schemaVersion','region','problemId','goalId','blockType','rounds','dose','exercise','manual','instrumental','education']);version(v,'Dettaglio attività');
 // Typed inactive subgroups are retained when the operator changes category. The active category alone describes the intervention; PT category permissions remain enforced by the parent policy.
 const textBlock=(raw:any,keys:string[])=>Object.fromEntries(Object.entries(exact(raw,keys)).map(([key,value])=>[key,text(value,key)]));
 let instrumental;if(v.instrumental!==undefined){const i=exact(v.instrumental,['device','mode','level','unit','applicator','phases']);if(i.phases!==undefined&&(!Array.isArray(i.phases)||i.phases.length>100))fail('Fasi strumentali non valide');instrumental=clean({device:text(i.device,'Dispositivo',240),mode:text(i.mode,'Modalità',240),level:numeric(i.level,'Livello',0),unit:text(i.unit,'Unità',80),applicator:text(i.applicator,'Applicatore',240),phases:i.phases?.map((raw:any)=>{const p=exact(raw,['durationMinutes','setting']);return clean({durationMinutes:numeric(p.durationMinutes,'Durata',0),setting:text(p.setting,'Impostazione')});})});}
 return clean({schemaVersion:1,region:text(v.region,'Sede',160),problemId:uuid(v.problemId,'Problema',false),goalId:uuid(v.goalId,'Obiettivo',false),blockType:optional(v,'blockType',['CIRCUIT','SUPERSET']),rounds:v.rounds===undefined?undefined:integer(v.rounds,'Giri',0,1000),dose:text(v.dose,'Dose'),exercise:v.exercise===undefined?undefined:textBlock(v.exercise,['mode','tempo','range','assistance','intensity','equipment']),manual:v.manual===undefined?undefined:textBlock(v.manual,['direction','method','position','mode']),instrumental,education:v.education===undefined?undefined:textBlock(v.education,['materials'])});
}
export function validateSessionResultDetails(value:unknown){const v=exact(value,['schemaVersion','actual','delivery','understanding','minutes']);version(v,'Dettaglio esecuzione');return clean({schemaVersion:1,actual:text(v.actual,'Eseguito'),delivery:optional(v,'delivery',['DELIVERED','NOT_DELIVERED']),understanding:optional(v,'understanding',['UNDERSTOOD','PARTIAL','NOT_CHECKED']),minutes:numeric(v.minutes,'Minuti',0)});}
export function validateSessionSetDetails(value:unknown){const v=exact(value,['schemaVersion','loadUnit','loadMode','pain','effort','notes']);version(v,'Dettaglio serie');return clean({schemaVersion:1,loadUnit:text(v.loadUnit,'Unità carico',80),loadMode:optional(v,'loadMode',['TOTAL','PER_SIDE','PER_DUMBBELL','MACHINE','DESCRIPTION']),pain:numeric(v.pain,'Dolore',0,10),effort:numeric(v.effort,'Sforzo',0,10),notes:text(v.notes,'Note')});}
