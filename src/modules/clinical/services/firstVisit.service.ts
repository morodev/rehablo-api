import type {Request} from 'express';
import type {Transaction} from 'sequelize';
import {isDeepStrictEqual} from 'node:util';
import {sequelize} from '../../../config/database.js';
import {resolveGrantedScope} from '../../auth/rbac/permissions.js';
import {getRolePermissions} from '../../auth/rbac/roles.js';
import {FirstVisitDraft} from '../models/firstVisitDraft.model.js';
import {VisitWorkspace} from '../models/visitWorkspace.model.js';
import {audit, getClinicalCapabilities, loadClinicalPath} from './clinical.service.js';
import {expectedVersion, fail, object, uuid} from './clinical.policy.js';
import {validateFirstVisit} from './firstVisit.policy.js';

export async function visitAccess(req: Request, pathId: string, patientId: string, transaction?: Transaction) {
    const access = await loadClinicalPath(req, pathId, transaction);
    const permissions = getRolePermissions(access.role);
    if (access.path.patientId !== uuid(patientId) || access.path.kind !== 'REHAB' || access.level !== 'CLINICAL' ||
        !resolveGrantedScope(permissions, 'evaluation', 'read')) {
        fail('Prima visita non disponibile', 'NOT_FOUND', 404);
    }
    const capabilities = await getClinicalCapabilities(req, transaction);
    const canEdit = capabilities.enabled && access.path.status === 'ACTIVE' && access.canContribute &&
        !!resolveGrantedScope(permissions, 'evaluation', 'create');
    return {scope: {carePathId: pathId, authorUserId: access.userId}, canEdit};
}

export async function getFirstVisit(req: Request, pathId: string, patientId: string) {
    const {scope, canEdit} = await visitAccess(req, pathId, patientId);
    const row = await FirstVisitDraft.schema(req.tenantSchema!).findOne({where: scope});
    const migrated = canEdit && await VisitWorkspace.schema(req.tenantSchema!).findOne({where:scope,attributes:['version']});
    return {pathId, patientId, version: row?.version ?? 0, data: row?.data ?? null, canEdit:canEdit && !migrated};
}

export async function saveFirstVisit(req: Request, pathId: string, patientId: string, input: unknown) {
    return sequelize.transaction(async transaction => {
        // loadClinicalPath locks the parent even before the first draft exists.
        const {scope, canEdit} = await visitAccess(req, pathId, patientId, transaction);
        if (!canEdit) fail('La prima visita è in sola lettura', 'VISIT_READ_ONLY', 403);
        const migrated = await VisitWorkspace.schema(req.tenantSchema!).findOne({where:scope,attributes:['version'],transaction});
        if (migrated) fail('Riapri la valutazione per proseguire nella visita completa', 'VISIT_WORKSPACE_ACTIVE', 409);
        const body = object(input);
        if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0 ||
            Object.keys(body).some(key => !['expectedVersion','data'].includes(key))) fail('Richiesta di salvataggio non valida');
        const drafts = FirstVisitDraft.schema(req.tenantSchema!);
        const row = await drafts.findOne({where: scope, transaction, lock: transaction.LOCK.UPDATE});
        const version = row?.version ?? 0;
        // The reply to a successful PUT can be lost. Replay only the same resulting document.
        const possibleReplay = row && body.expectedVersion === version - 1;
        if (!possibleReplay) expectedVersion(body.expectedVersion, version);
        const data = validateFirstVisit(body.data, row?.data ?? null);
        if (row && isDeepStrictEqual(data, row.data)) return {pathId, patientId, version, data, canEdit};
        expectedVersion(body.expectedVersion, version);
        const update = {version: version + 1, data};
        if (row) await row.update(update, {transaction});
        else await drafts.create({...scope, ...update}, {transaction});
        await audit(req, 'FIRST_VISIT_DRAFT_SAVED', transaction, pathId, undefined, update.version);
        return {pathId, patientId, ...update, canEdit};
    });
}
