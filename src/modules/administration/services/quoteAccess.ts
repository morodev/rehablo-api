import {randomUUID} from 'node:crypto';
import Tenant from '../../auth/models/tenant.model.js';
import {contributionPolicy} from '../../invoice/utils/socialSecurity.js';
import { Request } from 'express';
import { literal, Model, Op, Transaction } from 'sequelize';
import { getCurrentTenantId } from '../../../middleware/auth.js';
import { getSelectedStructureId, scopeWhere } from '../../../middleware/rbac.js';
import Patient from '../../patients/models/patient.model.js';
import {patientVisibilitySql} from '../../patients/utils/patientVisibility.js';
import { Structure } from '../../auth/models/index.js';
import { quoteDateError } from './quoteDocument.js';

export class QuoteFlowError extends Error {
    constructor(readonly statusCode: number, message: string, readonly details?: unknown) { super(message); }
}

export function validQuoteUuid(value: unknown): value is string {
    return typeof value === 'string' && /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
}

/** Patient identity may be shared; the quote's own record scope remains independent. */
function quotePatientScopeWhere(req: Request, field: string) {
    const schema = req.tenantSchema!;
    if (!/^[a-z0-9_]+$/i.test(schema)) throw new QuoteFlowError(403, 'Contesto non valido');
    const selected = getSelectedStructureId(req) ?? req.access?.structureId;
    const own = req.access?.scope === 'own';
    if (own && !validQuoteUuid(req.access?.userId)) throw new QuoteFlowError(403, 'Operatore non valido');
    const predicate = patientVisibilitySql(selected) + (own ? ` AND "userId" = '${req.access!.userId}'` : '');
    return {[field]: {[Op.in]: literal(`(SELECT "id" FROM "${schema}"."patients" WHERE ${predicate})`)}};
}

export function quoteScopeWhere(req: Request): Record<PropertyKey, unknown> {
    // Tenant isolation is provided by the selected schema. An empty patient scope inside
    // Op.or would be discarded by Sequelize, incorrectly leaving only patientId IS NULL.
    if (req.access?.scope === 'tenant') return {};
    return { [Op.and]: [
        scopeWhere(req, { structureField: 'structureId', ownerField: 'createdByUserId' }),
        // Legacy drafts may have no patient yet. Keep their existing ownership/sede boundary
        // so operators can repair them; sharing still requires an accessible selected patient.
        { [Op.or]: [{ patientId: null }, quotePatientScopeWhere(req, 'patientId')] }
    ] };
}

export async function accessibleQuotePatient(req: Request, patientId: unknown, transaction?: Transaction): Promise<Patient> {
    if (!validQuoteUuid(patientId)) throw new QuoteFlowError(422, 'Seleziona un paziente valido');
    const patient = await Patient.schema(req.tenantSchema!).findOne({
        where: { [Op.and]: [{ id: patientId }, quotePatientScopeWhere(req, 'id')] }, transaction
    });
    if (!patient) throw new QuoteFlowError(404, 'Paziente non disponibile');
    return patient;
}

export async function validateQuoteDraft(req: Request, payload: Record<string, unknown>, existing?: Model, transaction?: Transaction): Promise<void> {
    const previous = existing?.get({ plain: true }) as Record<string, unknown> | undefined;
    const merged = { ...previous, ...payload };
    if (!previous) {
        const selected = getSelectedStructureId(req) ?? req.access?.structureId;
        if (!validQuoteUuid(selected)) throw new QuoteFlowError(422, 'Seleziona una sede valida');
        if (merged.structureId && merged.structureId !== selected) throw new QuoteFlowError(403, 'Il nuovo preventivo deve appartenere alla sede selezionata');
        payload.structureId = merged.structureId = selected;
    }
    const dates = quoteDateError(merged.issuedAt, merged.expiresAt);
    if (dates) throw new QuoteFlowError(422, dates);
    const today = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Rome'}).format(new Date());
    if (String(merged.issuedAt) < today && merged.issuedAt !== previous?.issuedAt) {
        throw new QuoteFlowError(422, 'La data del preventivo non può essere antecedente a oggi');
    }
    await accessibleQuotePatient(req, merged.patientId, transaction);
    if (!validQuoteUuid(merged.structureId)) throw new QuoteFlowError(422, 'Seleziona una sede valida');
    const structure = await Structure.findOne({ where: { id: merged.structureId, tenantId: getCurrentTenantId(req) }, transaction });
    if (!structure) throw new QuoteFlowError(404, 'Sede non disponibile');
    if (payload.status !== undefined && payload.status !== (previous?.status ?? 'DRAFT')) {
        throw new QuoteFlowError(409, 'Lo stato cambia tramite le azioni del preventivo, non durante il salvataggio');
    }
    if (payload.acceptedAt !== undefined || payload.rejectedAt !== undefined) {
        throw new QuoteFlowError(409, 'Usa le azioni di accettazione o rifiuto del preventivo');
    }
    if (Array.isArray(payload.lines)) {
        const tenant = await Tenant.findByPk(getCurrentTenantId(req), {transaction});
        const policy = contributionPolicy(tenant?.socialSecurityFund, tenant?.socialSecurityPricingMode ?? 'EXCLUDED', tenant?.socialSecurityRate ?? 4);
        const oldLines = Array.isArray(previous?.lines) ? [...previous!.lines as any[]] : [];
        payload.lines = (payload.lines as any[]).map(line => {
            const oldIndex = oldLines.findIndex(saved => line.id ? saved.id === line.id
                : saved.itemType === line.itemType && saved.itemId === line.itemId);
            const old = oldIndex < 0 ? null : oldLines.splice(oldIndex, 1)[0];
            // Existing quotes keep the recorded agreement; legacy rows are never reinterpreted.
            const socialSecurity = old ? old.socialSecurity : line.itemType === 'SERVICE' ? policy : contributionPolicy('NONE');
            const {socialSecurity: _ignored, ...fields} = line;
            return {...fields, id: old?.id ?? randomUUID(), ...(socialSecurity ? {socialSecurity, appliesVat: old?.appliesVat ?? !['RF02', 'RF19'].includes(tenant?.taxRegime ?? '')} : {})};
        });
    }
    payload.status = previous?.status ?? 'DRAFT';
    if (previous) {
        payload.number = previous.number;
        payload.year = previous.year;
        payload.createdByUserId = previous.createdByUserId;
    }
}
