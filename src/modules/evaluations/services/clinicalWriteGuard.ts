import type { Request } from 'express';
import type { Transaction } from 'sequelize';
import Patient from '../../patients/models/patient.model.js';
import Evaluation from '../models/evaluation.model.js';
import HumanBodyPoint from '../../human-body/models/humanBodyPoint.model.js';
import { assertEvaluationEditable } from './evaluationGuard.js';
import {patientVisibilityWhere} from '../../patients/utils/patientVisibility.js';
import {getSelectedStructureId} from '../../../middleware/rbac.js';

export function clinicalInputError(message: string, statusCode = 400): Error & {statusCode:number} {
    return Object.assign(new Error(message), {statusCode});
}

/** Validate every ancestor, including a persisted point when the client omits its evaluation. */
export async function assertClinicalWriteContext(
    req: Request,
    body: Record<string, unknown>,
    transaction: Transaction
): Promise<void> {
    const schema = req.tenantSchema!;
    let patientId = body.patientId as string | undefined;
    let evaluationId = body.evaluationId as string | undefined;
    if (body.humanBodyPointId) {
        const point = await HumanBodyPoint.schema(schema).findOne({
            where: {id:body.humanBodyPointId as string, ...(req.access?.scope==='own'?{userId:req.access.userId}:{})},
            transaction, lock:transaction.LOCK.SHARE
        });
        if (!point) throw clinicalInputError('Punto clinico non trovato',404);
        const pointPatient = point.get('patientId') as string;
        const pointEvaluation = point.get('evaluationId') as string | null;
        if (patientId && patientId!==pointPatient) throw clinicalInputError('Il punto non appartiene al paziente');
        if (body.evaluationId != null && body.evaluationId!==pointEvaluation) throw clinicalInputError('Il punto non appartiene alla valutazione');
        patientId=pointPatient;
        evaluationId=pointEvaluation ?? undefined;
        body.patientId=patientId;
        body.evaluationId=evaluationId ?? null;
    }
    await assertEvaluationEditable(schema,evaluationId,req.access?.scope==='own'?req.access.userId:undefined,transaction);
    if (evaluationId) {
        const evaluation=await Evaluation.schema(schema).findByPk(evaluationId,{transaction});
        if (!evaluation || (patientId && evaluation.get('patientId')!==patientId)) throw clinicalInputError('Valutazione e paziente non corrispondono');
        if(evaluation.get('carePathId')){
            const {loadClinicalPath,assertClinicalWrite}=await import('../../clinical/services/clinical.service.js');
            const access=await loadClinicalPath(req,evaluation.get('carePathId') as string,transaction);
            if(access.level!=='CLINICAL'&&evaluation.get('clinicalVisibility')!=='OPERATIONAL')throw clinicalInputError('Valutazione clinica non disponibile',404);
            await assertClinicalWrite(req,access,transaction,access.path.kind==='TRAINING'?'training':undefined);
            if(evaluation.get('userId')!==access.userId)throw clinicalInputError('Puoi modificare soltanto le tue valutazioni',403);
        }
        patientId=evaluation.get('patientId') as string;
        body.patientId=patientId;
    }
    if (!patientId) throw clinicalInputError('patientId obbligatorio');
    const patient=await Patient.schema(schema).findOne({
        where:{id:patientId,...patientVisibilityWhere(req.access?.structureId??getSelectedStructureId(req)),archivedAt:null},
        transaction,lock:transaction.LOCK.SHARE
    });
    if (!patient) throw clinicalInputError('Paziente non trovato',404);
}
