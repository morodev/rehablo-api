export const CLINICAL_GROUPS = ['SYMPTOMS','MOVEMENT','STRENGTH','CONTROL','FUNCTION','TESTS'] as const;
export type ClinicalGroup = typeof CLINICAL_GROUPS[number];
export type ClinicalVisibility = 'CLINICAL' | 'OPERATIONAL';
export type RecordKind = 'PROBLEM' | 'GOAL' | 'FINDING' | 'PROGRAM' | 'SESSION' | 'VISIT' | 'DIAGNOSIS' | 'PRESCRIPTION' | 'REPORT' | 'DOCUMENT';
export type RecordStatus = 'DRAFT' | 'CONFIRMED' | 'ARCHIVED' | 'CANCELLED';
export interface TemplateItem {code:string;group:ClinicalGroup;label:string;visibility:'PRIMARY'|'DETAIL'|'CATALOG';order:number;fields:string[];method?:string;fieldDefinitions?:TemplateFieldDefinition[];scale?:{min:number;max:number;unit?:string};reference?:{type:"NONE"|"PREVIOUS"|"FIRST"|"EXPLICIT";description?:string};reassessment?:{repropose?:boolean;showDifference?:boolean;showPercentage?:boolean};}
export interface TemplateData {items:TemplateItem[];}
export interface ProgramItem {id:string;category:'MANUAL_THERAPY'|'INSTRUMENTAL_THERAPY'|'EXERCISE'|'EDUCATION';title:string;exerciseId?:string;day?:string;block?:string;side?:string;sets?:number;reps?:number;durationSeconds?:number;distance?:number;load?:number;loadUnit?:string;loadMode?:'TOTAL'|'PER_SIDE'|'PER_DUMBBELL'|'MACHINE'|'DESCRIPTION';loadDescription?:string;restSeconds?:number;instructions?:string;details?:{schemaVersion:1;region?:string;problemId?:string;goalId?:string;blockType?:"CIRCUIT"|"SUPERSET";rounds?:number;dose?:string;exercise?:Record<string,string>;manual?:Record<string,string>;instrumental?:{device?:string;mode?:string;level?:number;unit?:string;applicator?:string;phases?:Array<{durationMinutes?:number;setting?:string}>};education?:{materials?:string}};}
export interface SessionResult {itemId:string;status:'NOT_RECORDED'|'IN_PROGRESS'|'PERFORMED'|'PARTIAL'|'INTERRUPTED'|'NOT_PERFORMED';replacement?:string;sets?:Array<{reps?:number;load?:number;durationSeconds?:number;distance?:number;details?:{schemaVersion:1;loadUnit?:string;loadMode?:string;pain?:number;effort?:number;notes?:string}}>;details?:{schemaVersion:1;actual?:string;delivery?:"DELIVERED"|"NOT_DELIVERED";understanding?:"UNDERSTOOD"|"PARTIAL"|"NOT_CHECKED";minutes?:number};pain?:number;effort?:number;notes?:string;}
export interface ClinicalCapabilities {enabled:boolean;medicalEnabled:boolean;trainingEnabled:boolean;canManage:boolean;canRead:boolean;canWrite:boolean;integrations:{ai:false;dictation:false;directDevices:false};findingSchemas?:{movement:1;pain?:1;assessment?:1;templateResponse?:1;comparison?:1;reassessment?:1};problemSchemas?:{painDetails:1;narrative?:1;stiffnessDetails?:1;clinicalDetails?:1;locationDetails?:1};documentSchemas?:{videoAnalysis:1};patientHistorySchema?:1;programItemSchemas?:{details:1};sessionResultSchemas?:{details:1;setDetails:1};}
export interface MovementContextV1 {
 schemaVersion:1;
 protocolKind:'FREE_OBSERVATION';
 gesture:{code:'SQUAT'|'STEP'|'WALK'|'REACH'|'OTHER';catalogVersion:'1';description?:string;variant?:string};
 phase?:{scope:'WHOLE_MOVEMENT'}|{scope:'PHASE';code:string};
 segment?:{scope:'WHOLE_MOVEMENT'}|{scope:'SEGMENT';regionId:string;atlasVersion:'clinical-body-v1'};
 category:'PAIN'|'CONTROL'|'SUPPORT'|'OTHER';
 responseCode?:'NONE'|'MEDIAL'|'LATERAL'|'COMPENSATION'|'INTERRUPTED'|'SYMMETRIC'|'ASYMMETRIC'|'UNSTABLE'|'NOT_ASSESSABLE';
 reproduction?:'YES'|'NO'|'UNKNOWN';
 conditions?:{execution?:'COMPLETED'|'PARTIAL'|'NOT_EXECUTABLE';repetitions?:number;stepHeightCm?:number;supportingSide?:'LEFT'|'RIGHT'|'BILATERAL';externalSupport?:string;personAssistance?:string;notes?:string};
}
export interface PainContextV1 {
 schemaVersion:1;
 contextType?:'NOW'|'REST'|'ACTIVITY'|'WORST';
 activity?:string;
 timeframe?:'NOW'|'LAST_24_HOURS'|'LAST_7_DAYS'|'OTHER';
 periodText?:string;
 observedOn?:string;
 missingReason?:'UNKNOWN'|'NOT_PERFORMED';
 location?:{regionId:string;atlasVersion:'clinical-body-v1'};
}
export interface ProblemPainDetailsV1 {
 schemaVersion:1;
 collectionState?:'NOT_COLLECTED'|'PRESENT'|'ABSENT'|'UNCERTAIN';
 source?:'PATIENT'|'CAREGIVER'|'PROFESSIONAL'|'DOCUMENT';
 reviewedOn?:string;
 onsetRecall?:'KNOWN'|'UNKNOWN';
 onset?:string;
 quality?:Array<'STABBING'|'DULL'|'BURNING'|'OTHER'>;
 qualityOther?:string;
 aggravating?:Array<'ACTIVITY'|'REST'|'POSITION'|'OTHER'>;
 aggravatingOther?:string;
 relief?:Array<'REST'|'POSITION'|'MOVEMENT'|'OTHER'|'UNKNOWN'>;
 reliefOther?:string;
 trend?:'IMPROVING'|'STABLE'|'WORSENING'|'VARIABLE';
 frequency?:'INTERMITTENT'|'CONTINUOUS'|'UNKNOWN';
 episodeDuration?:string;
 radiation?:'YES'|'NO'|'UNKNOWN';
 radiationDescription?:string;
 behavior?:string;
 trauma?:'YES'|'NO'|'UNKNOWN';
 notes?:string;
}
export interface ProblemNarrativeV1 {
 schemaVersion:1;
 activity?:string;
 patientGoal?:string;
}
export interface ProblemStiffnessDetailsV1 {
 schemaVersion:1;
 collectionState?:'NOT_COLLECTED'|'PRESENT'|'ABSENT'|'UNCERTAIN';
 source?:'PATIENT'|'CAREGIVER'|'PROFESSIONAL'|'DOCUMENT';
 reviewedOn?:string;
 intensity?:number;
 intensityReason?:'UNKNOWN';
 duration?:number;
 durationUnit?:'MINUTES'|'HOURS';
 durationState?:'ENDED'|'ONGOING'|'UNKNOWN';
 timing?:Array<'MORNING'|'AFTER_REST'|'AFTER_ACTIVITY'|'ALWAYS'|'OTHER'>;
 timingOther?:string;
 frequency?:'INTERMITTENT'|'CONTINUOUS'|'UNKNOWN';
 movement?:'REDUCES'|'SAME'|'INCREASES'|'UNKNOWN';
 onsetRecall?:'KNOWN'|'WITH_PAIN'|'UNKNOWN';
 onset?:string;
 onsetPrecision?:string;
 trend?:'IMPROVING'|'STABLE'|'WORSENING'|'VARIABLE';
 limitedMovements?:string;
 impact?:string;
 notes?:string;
}
export interface ClinicalRecordData {
 PROBLEM:{region?:string;side?:string;onset?:string;description?:string;domains?:string[];priority?:number;painDetails?:ProblemPainDetailsV1;narrative?:ProblemNarrativeV1;stiffnessDetails?:ProblemStiffnessDetailsV1;clinicalDetails?:{schemaVersion:1;sections:Record<string,Record<string,unknown>>};locationDetails?:{schemaVersion:1;locations:Record<string,unknown>}};
 GOAL:{description?:string;metricCode?:string;baselineObservationId?:string;target?:number;unit?:string;dueDate?:string;state?:'NOT_STARTED'|'IN_PROGRESS'|'ACHIEVED'|'SUSPENDED'|'ARCHIVED'};
 FINDING:{reassessment?:{schemaVersion:1;sourceVersion:number;sourceTrialId?:string;sourceField:string;conditionsConfirmed:boolean};problemId?:string;code:string;label?:string;source:'PATIENT'|'CAREGIVER'|'PROFESSIONAL'|'DOCUMENT'|'DEVICE';collectionState:'NOT_COLLECTED'|'PRESENT'|'ABSENT'|'UNCERTAIN'|'NOT_ASSESSABLE'|'DECLINED';intensity?:number|null;scale?:'0_10'|'0_100';unit?:string;side?:string;region?:string;method?:string;notes?:string;observationId?:string;bodyPoint?:{x:number;y:number;view:'front'|'back'};movement?:MovementContextV1;pain?:PainContextV1;assessment?:{schemaVersion:1;kind:string;answers:Record<string,unknown>};templateResponse?:{schemaVersion:1;templateItemCode:string;answers:Record<string,string|number|string[]>};comparison?:{schemaVersion:1;observationIds:string[];referenceObservationId?:string;assessmentTrials?:Array<{findingId:string;trialId:string;field?:'value'}>;referenceAssessmentTrial?:{findingId:string;trialId:string;field?:'value'};snapshots?:Record<string,unknown>[]}};
 PROGRAM:{discipline:'PHYSIO'|'PT';items:ProgramItem[];objectiveIds?:string[];instructions?:string;frequency?:string};
 SESSION:{programId:string;programSnapshot?:unknown;results:SessionResult[];notes?:string;startedAt?:string;endedAt?:string;state?:'IN_PROGRESS'|'PAUSED'|'TO_CONFIRM'};
 VISIT:{reason:string;history?:string;examination?:string;conclusion?:string;followUpDate?:string};
 DIAGNOSIS:{visitId?:string;problemId?:string;description:string;certainty:'SUSPECTED'|'CONFIRMED'|'TO_CLARIFY';code?:string;codingSystem?:string;codingVersion?:string;side?:string};
 PRESCRIPTION:{visitId?:string;type:'MEDICATION'|'REHABILITATION'|'EXAMINATION'|'CONSULTATION'|'AID';description:string;instructions?:string};
 REPORT:{visitId?:string;text:string};
 DOCUMENT:{rawFileId:string;documentType:'DOCUMENT'|'PHOTO'|'VIDEO';source?:string;reviewStatus:'UNREAD'|'READ'|'VERIFIED';problemId?:string;videoAnalysis?:{schemaVersion:1;annotations?:Array<{id:string;kind:'ANGLE'|'POINT'|'LINE';atSeconds:number;points:Array<{x:number;y:number}>;label?:string;frameWidth?:number;frameHeight?:number}>;comparison?:{documentId:string;syncOffsetSeconds:number;currentSeconds?:number;comparisonSeconds?:number;annotations?:Array<{id:string;kind:'ANGLE'|'POINT'|'LINE';atSeconds:number;points:Array<{x:number;y:number}>;label?:string;frameWidth?:number;frameHeight?:number}>};phase?:string;conditions?:string;notes?:string;observedOn?:string}};
}
export interface ClinicalIntegrationProposal {id:string;sourceId:string;sourceText:string;status:'PENDING'|'ACCEPTED'|'REJECTED';fields:Record<string,unknown>;}
export interface ClinicalExtractionAdapter {extract(input:{text:string;documentId?:string}):Promise<ClinicalIntegrationProposal[]>;}
export interface ClinicalDeviceAdapter {acquire(input:{patientId:string;evaluationId:string;protocol:string}):Promise<unknown[]>;}

export interface TemplateFieldDefinition {id:string;label:string;type:"text"|"number"|"single"|"multi"|"date";required?:boolean;unit?:string;min?:number;max?:number;options?:Array<{value:string;label:string}>;depth?:"PRIMARY"|"DETAIL";}
