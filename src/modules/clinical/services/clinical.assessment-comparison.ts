import {validateAssessment} from './clinical.completion.policy.js';

export interface AssessmentTrialReference {findingId:string;trialId:string;field?:'value';}
export function assessmentTrialRowId(ref:AssessmentTrialReference):string{return 'assessment:'+ref.findingId+':'+ref.trialId+':value';}
/** A selected trial remains a row even if it is incomplete. No Observation or clinical inference is created. */
export function assessmentTrialSnapshot(record:any,ref:AssessmentTrialReference,sourceCurrent=true):Record<string,any>{
 const data=record.data??{},assessment=data.assessment;
 const base:Record<string,any>={rowId:assessmentTrialRowId(ref),sourceKind:'ASSESSMENT_TRIAL',findingId:ref.findingId,trialId:ref.trialId,field:'value',sourceVersion:record.version,sourceVisibility:record.visibility,status:'INVALID',label:record.title,authorUserId:record.authorUserId};
 try{validateAssessment(assessment);}catch{return {...base,reason:'Formato della prova non supportato.'};}
 if(!['rom','strength'].includes(assessment.kind))return {...base,reason:'Questa raccolta non espone prove numeriche confrontabili.'};
 const answers=assessment.answers,trial=answers.trials?.find((row:any)=>row.id===ref.trialId);
 if(!trial)return {...base,status:'UNAVAILABLE',reason:'La prova selezionata non è più presente nella fonte.'};
 const method=assessment.kind==='strength'?answers.measurementMethod:trial.method;
 const unit=assessment.kind==='rom'?'°':({DYNAMOMETER_N:'N',DYNAMOMETER_KGF:'kgf',MANUAL:'score/5'} as Record<string,string>)[method];
 const value=typeof trial.value==='number'&&Number.isFinite(trial.value)?trial.value:undefined;
 const result={...base,metricCode:'assessment.'+assessment.kind,value,unit,side:trial.side,effectiveDateTime:trial.reviewedOn,method,protocol:trial.protocol,quality:trial.quality,provenance:trial.source,assessmentKind:assessment.kind};
 if(data.reassessment&&!sourceCurrent)return {...result,reason:'La fonte della rivalutazione è cambiata o non è più disponibile.'};
 if(data.reassessment?.conditionsConfirmed===false)return {...result,reason:'Le condizioni della rivalutazione non sono state confermate.'};
 if(['CANCELLED','ARCHIVED'].includes(record.status))return {...result,reason:'La raccolta di origine è stata annullata o archiviata.'};
 const essentials:Record<string,unknown>={valore:value,lato:trial.side,sede:data.region,fonte:trial.source,data:trial.reviewedOn,posizione:trial.position,stabilizzazione:trial.stabilization,protocollo:trial.protocol,metodo:method,...(assessment.kind==='rom'?{movimento:answers.movement,modalità:answers.mode}:{gruppo:answers.muscleGroup,contrazione:trial.contraction})};
 const missing=Object.entries(essentials).filter(([,value])=>value===undefined||value===null||value==='').map(([label])=>label);
 if(missing.length)return {...result,reason:'Dati necessari al confronto mancanti: '+missing.join(', ')+'.'};
 if(data.collectionState!=='PRESENT'||trial.quality!=='VALID')return {...result,reason:'La raccolta deve essere presente e la qualità della prova valida.'};
 const conditions={schemaVersion:assessment.schemaVersion,kind:assessment.kind,problemId:data.problemId??null,region:data.region,side:trial.side,unit,mode:answers.mode??null,movement:answers.movement??null,muscleGroup:answers.muscleGroup??null,measurementMethod:answers.measurementMethod??null,source:trial.source,sourceName:trial.sourceName??null,method:trial.method??null,protocol:trial.protocol,position:trial.position,stabilization:trial.stabilization,contraction:trial.contraction??null,acquisitionDuration:trial.acquisitionDuration??null,compensation:trial.compensation??null};
 return {...result,status:'AVAILABLE',comparisonKey:JSON.stringify(conditions),conditions,...(method==='MANUAL'?{reason:'Scala manuale 0–5: differenza descrittiva, senza percentuali.'}:{})};
}
