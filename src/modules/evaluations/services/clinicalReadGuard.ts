import type {Request} from 'express';
import type {Transaction} from 'sequelize';
import {Op} from 'sequelize';
import Evaluation from '../models/evaluation.model.js';
import {evaluationCapabilities} from './evaluationGuard.js';
import {clinicalInputError} from './clinicalWriteGuard.js';
import Patient from '../../patients/models/patient.model.js';
import {patientVisibilityWhere} from '../../patients/utils/patientVisibility.js';
import {getSelectedStructureId} from '../../../middleware/rbac.js';

const value=(row:any,key:string)=>typeof row?.get==='function'?row.get(key):row?.[key];
/** Site visibility also protects legacy evaluations; path membership remains an additional condition. */
export async function assertClinicalEvaluationRead(req:Request,evaluation:any,transaction?:Transaction,patientVisibilityChecked=false) {
    const pathId=value(evaluation,'carePathId');
    if(!pathId){
        if(!patientVisibilityChecked){
            const patient=await Patient.schema(req.tenantSchema!).findOne({where:{id:value(evaluation,'patientId'),
                ...patientVisibilityWhere(req.access?.structureId??getSelectedStructureId(req)),archivedAt:null},transaction,attributes:['id']});
            if(!patient)throw clinicalInputError('Valutazione non disponibile',404);
        }
        return;
    }
    const {loadClinicalPath}=await import('../../clinical/services/clinical.service.js');
    const access=await loadClinicalPath(req,pathId,transaction);
    if(access.level!=='CLINICAL'&&value(evaluation,'clinicalVisibility')!=='OPERATIONAL')throw clinicalInputError('Valutazione clinica non disponibile',404);
    if(value(evaluation,'userId')!==access.userId&&(access.level!=='CLINICAL'||value(evaluation,'status')!=='COMPLETED'))
        throw clinicalInputError('Valutazione non disponibile',404);
}
export async function visibleClinicalEvaluations<T>(req:Request,rows:T[],patientVisibilityChecked=false):Promise<T[]>{
    const legacyPatientIds=[...new Set(rows.filter(row=>!value(row,'carePathId')).map(row=>value(row,'patientId')))];
    const visiblePatientIds=!patientVisibilityChecked&&legacyPatientIds.length
        ?new Set((await Patient.schema(req.tenantSchema!).findAll({where:{id:{[Op.in]:legacyPatientIds},
            ...patientVisibilityWhere(req.access?.structureId??getSelectedStructureId(req)),archivedAt:null},attributes:['id']})).map(patient=>patient.id))
        :null;
    const visible:T[]=[];
    for(const row of rows){
        if(visiblePatientIds&&!value(row,'carePathId')&&!visiblePatientIds.has(value(row,'patientId')))continue;
        try{await assertClinicalEvaluationRead(req,row,undefined,true);visible.push(row);}
        catch(error){if(![403,404].includes(Number((error as any).statusCode)))throw error;}
    }
    return visible;
}
/** Applied after the legacy scope, so this can only narrow existing permissions. */
export async function visibleClinicalRows<T>(req:Request,rows:T[]):Promise<T[]>{
    const evaluations:Evaluation[]=[];
    for(const id of new Set(rows.map(row=>value(row,'evaluationId')).filter(Boolean))){
        const evaluation=await Evaluation.schema(req.tenantSchema!).findByPk(id);
        if(evaluation)evaluations.push(evaluation);
    }
    const visibleIds=new Set((await visibleClinicalEvaluations(req,evaluations)).map(evaluation=>evaluation.id));
    return rows.filter(row=>!value(row,'evaluationId')||visibleIds.has(value(row,'evaluationId')));
}
export async function assertClinicalRowRead(req:Request,row:any){
    if(row&&!(await visibleClinicalRows(req,[row])).length)throw clinicalInputError('Dato clinico non disponibile',404);
}

export async function clinicalEvaluationCapabilities(req:Request,evaluation:Evaluation){
    const base=evaluationCapabilities(evaluation,req);
    if(!evaluation.carePathId)return base;
    const {loadClinicalPath,getClinicalCapabilities}=await import('../../clinical/services/clinical.service.js');
    const access=await loadClinicalPath(req,evaluation.carePathId);
    const flags=await getClinicalCapabilities(req);
    const enabled=flags.enabled&&(access.path.kind!=='TRAINING'||flags.trainingEnabled);
    const writable=enabled&&access.path.status==='ACTIVE'&&access.canContribute;
    return {canEdit:base.canEdit&&writable&&evaluation.userId===access.userId,canReassess:base.canReassess&&writable,
        lockReason:!enabled?'FEATURE_DISABLED':access.path.status!=='ACTIVE'?'PATH_NOT_ACTIVE':evaluation.userId!==access.userId?'NOT_OWNER':base.lockReason};
}
