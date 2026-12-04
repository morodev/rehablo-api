import type {Request} from 'express';
import {isDeepStrictEqual} from 'node:util';
import {sequelize} from '../../../config/database.js';
import {FirstVisitDraft} from '../models/firstVisitDraft.model.js';
import {VisitWorkspace} from '../models/visitWorkspace.model.js';
import {audit} from './clinical.service.js';
import {expectedVersion, fail, object} from './clinical.policy.js';
import {visitAccess} from './firstVisit.service.js';
import type {VisitData} from './firstVisit.policy.js';
import {validateVisitWorkspace, type VisitWorkspaceData} from './visitWorkspace.policy.js';

interface WorkspaceResponse {
    patientId:string; pathId:string; canEdit:boolean; version:number; data:VisitWorkspaceData|null;
    firstVisit?:VisitData; firstVisitCreatedAt?:string; firstVisitVersion?:number;
}

export async function getVisitWorkspace(req: Request, pathId: string, patientId: string): Promise<WorkspaceResponse> {
    const {scope,canEdit} = await visitAccess(req,pathId,patientId);
    const header = {pathId,patientId,canEdit};
    const row = await VisitWorkspace.schema(req.tenantSchema!).findOne({where:scope});
    if (row) return {...header,version:row.version,data:row.data};
    const first = await FirstVisitDraft.schema(req.tenantSchema!).findOne({where:scope});
    return {...header,version:0,data:null,firstVisitVersion:first?.version ?? 0,
        ...(first ? {firstVisit:first.data,firstVisitCreatedAt:first.createdAt.toISOString()} : {})};
}

export async function saveVisitWorkspace(req: Request, pathId: string, patientId: string, input: unknown) {
    return sequelize.transaction(async transaction => {
        // Lock the care path even on first save, before a workspace row exists.
        const {scope,canEdit} = await visitAccess(req,pathId,patientId,transaction);
        if (!canEdit) fail('La valutazione è in sola lettura','VISIT_READ_ONLY',403);
        const body = object(input);
        if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0 ||
            body.expectedFirstVisitVersion!==undefined && (!Number.isSafeInteger(body.expectedFirstVisitVersion) ||
                body.expectedFirstVisitVersion<0 || body.expectedVersion!==0) ||
            Object.keys(body).some(key => !['expectedVersion','expectedFirstVisitVersion','data'].includes(key))) fail('Richiesta di salvataggio non valida');
        const workspaces = VisitWorkspace.schema(req.tenantSchema!);
        const row = await workspaces.findOne({where:scope,transaction,lock:transaction.LOCK.UPDATE});
        const version = row?.version ?? 0;
        if (!row) {
            const first=await FirstVisitDraft.schema(req.tenantSchema!).findOne({where:scope,attributes:['version'],transaction});
            if ((body.expectedFirstVisitVersion ?? 0)!==(first?.version ?? 0)) {
                fail('La prima visita è cambiata. Riapri la valutazione per recuperare gli ultimi dati', 'VERSION_CONFLICT', 409);
            }
        }
        const retry = row && body.expectedVersion === version - 1;
        if (!retry) expectedVersion(body.expectedVersion,version);
        const data = validateVisitWorkspace(body.data,row?.data ?? null);
        if (row && isDeepStrictEqual(data,row.data)) return {patientId,pathId,canEdit,version,data};
        expectedVersion(body.expectedVersion,version);
        const update = {version:version+1,data};
        if (row) await row.update(update,{transaction});
        else await workspaces.create({...scope,...update},{transaction});
        await audit(req,'VISIT_WORKSPACE_SAVED',transaction,pathId,undefined,update.version);
        return {patientId,pathId,canEdit,...update};
    });
}
