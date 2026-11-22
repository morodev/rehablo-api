import {Request} from 'express';
import {literal, Op} from 'sequelize';
import {scopeWhere} from '../../../middleware/rbac.js';

/** Permissions define what an operator can do; the selected site defines where. */
export function agendaOperationalScope(req: Request, ownerField = 'calendarId'): Record<string | symbol, any> {
    const granted = scopeWhere(req, {ownerField, structureField: 'structureId', includeUnassigned: false});
    const structureId = req.access?.structureId;
    if (!structureId) return {[Op.and]: literal('1=0')};
    return {...granted, structureId};
}
