import { Request, Response } from 'express';
import type { Transaction } from 'sequelize';
import { sequelize } from '../../../config/database.js';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import { sendErrorResponse, sendSuccessResponse } from '../../../utils/response.js';
import { patientResourceScopeWhere } from '../../../middleware/rbac.js';
import { ProtocolInstance, ProtocolPhaseInstance } from '../models/index.js';
import { ProtocolPhaseTemplate } from '../models/catalog/index.js';

/**
 * Le fasi non hanno un legame diretto con il paziente: l'unico riferimento è
 * `protocolInstanceId`. La verifica di accesso passa quindi dal protocollo padre,
 * che eredita l'ampiezza dai pazienti visibili.
 */
async function findAccessiblePhase(req: Request, phaseInstanceId: string, transaction?: Transaction): Promise<ProtocolPhaseInstance | null> {
    const schema = req.tenantSchema!;

    const phase = await ProtocolPhaseInstance.schema(schema).findByPk(phaseInstanceId, { transaction });
    if (!phase) return null;

    const parent = await ProtocolInstance.schema(schema).findOne({
        where: {
            id: phase.get('protocolInstanceId') as string,
            ...patientResourceScopeWhere(req, schema)
        }, transaction,
        ...(transaction ? { lock: transaction.LOCK.UPDATE } : {})
    });

    return parent ? phase : null;
}

/** Manual update of a phase instance (e.g. adding progression notes, forcing a status). */
export const updateProtocolPhaseInstance = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const id = req.params.protocolPhaseInstanceId;

    const phase = await findAccessiblePhase(req, id);
    if (!phase) {
        return sendErrorResponse(res, 404, 'Impossibile aggiornare la fase del protocollo');
    }

    const protectedFields = ['id', 'protocolInstanceId', 'protocolPhaseTemplateId'];
    if (protectedFields.some(field => Object.prototype.hasOwnProperty.call(req.body ?? {}, field)
        && String(req.body[field] ?? '') !== String(phase.get(field) ?? ''))) {
        return sendErrorResponse(res, 400, 'I collegamenti della fase del protocollo non sono modificabili');
    }
    const payload = Object.fromEntries(Object.entries(req.body ?? {}).filter(([field]) => !protectedFields.includes(field)));
    const [rowsUpdated] = await ProtocolPhaseInstance.schema(schema).update(payload, { where: { id } });
    if (rowsUpdated === 0) {
        return sendErrorResponse(res, 404, 'Impossibile aggiornare la fase del protocollo');
    }

    const updated = await ProtocolPhaseInstance.schema(schema).findByPk(id);
    return sendSuccessResponse(res, 200, updated, 'Fase del protocollo aggiornata correttamente');
});

/**
 * Marks the current phase as COMPLETED and starts the next one (by `order`), i.e. the "progression"
 * action the therapist performs once the patient meets the phase's `progressionCriteria`.
 */
export const advanceProtocolPhase = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const id = req.params.protocolPhaseInstanceId;

    const result = await sequelize.transaction(async transaction => {
        if (!(await findAccessiblePhase(req, id, transaction))) return null;

        const currentPhase = await ProtocolPhaseInstance.schema(schema).findByPk(id, {
            include: [{ model: ProtocolPhaseTemplate }], transaction
        });

        if (!currentPhase) {
            return null;
        }

        await currentPhase.update({ status: 'COMPLETED', endDate: new Date(), progressionNotes: req.body.progressionNotes }, { transaction });

        const currentTemplate = (currentPhase as any).protocolPhaseTemplate;

        const nextPhase = await ProtocolPhaseInstance.schema(schema).findOne({
            where: { protocolInstanceId: currentPhase.get('protocolInstanceId') as string, status: 'PENDING' },
            include: [{ model: ProtocolPhaseTemplate, where: { order: (currentTemplate?.order ?? 0) + 1 } }], transaction
        });

        if (nextPhase) {
            await nextPhase.update({ status: 'IN_PROGRESS', startDate: new Date() }, { transaction });
        }

        return { completedPhase: currentPhase, nextPhase };
    });
    if (!result) return sendErrorResponse(res, 404, 'Fase del protocollo non trovata');
    return sendSuccessResponse(res, 200, result, 'Fase completata');
});

export default {
    updateProtocolPhaseInstance,
    advanceProtocolPhase
};

