import type {Request} from 'express';
import {patientScopeWhere, scopeWhere} from '../../../middleware/rbac.js';
import {patientVisibilityWhere} from '../../patients/utils/patientVisibility.js';

/** An issued document belongs to its frozen site, independently of current patient sharing. */
export function invoiceAccessWhere(req: Request, schema: string): Record<string | symbol, unknown> {
    if (!req.access) throw new Error('invoiceAccessWhere() richiede requirePermission()');
    if (req.access.scope === 'tenant') return {};
    if (req.access.scope === 'own') return patientScopeWhere(req, schema, 'patientID');
    return scopeWhere(req, {structureField: 'structureId'});
}

/** New documents and links require a patient currently visible in the operational site. */
export function invoicePatientWhere(req: Request): Record<string | symbol, unknown> {
    if (!req.access) throw new Error('invoicePatientWhere() richiede requirePermission()');
    return {...patientVisibilityWhere(req.access.structureId),
        ...(req.access.scope === 'own' ? {userId: req.access.userId} : {})};
}
