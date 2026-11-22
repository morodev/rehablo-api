import {Op, literal} from 'sequelize';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** NULL means every current and future site in the patient's tenant. */
export function normalizePatientVisibleStructureIds(value: unknown): string[] | null {
    if (value === null) return null;
    if (!Array.isArray(value) || value.length === 0 || value.some(id => typeof id !== 'string' || !UUID.test(id))) {
        throw Object.assign(new Error('Seleziona almeno una sede valida oppure tutte le sedi'), {statusCode: 422});
    }
    return [...new Set(value.map(id => id.toLowerCase()))].sort();
}

function validStructureId(structureId: string | null | undefined): string | null {
    if (!structureId) return null;
    if (!UUID.test(structureId)) throw new Error('Identificativo sede non valido');
    return structureId.toLowerCase();
}

/** Apply only within a tenant-scoped patient query; origin structureId is not an access rule. */
export function patientVisibilityWhere(structureId: string | null | undefined): Record<string | symbol, unknown> {
    const id = validStructureId(structureId);
    if (!id) return {[Op.and]: literal('1=0')};
    return {[Op.or]: [{visibleStructureIds: null}, {visibleStructureIds: {[Op.contains]: [id]}}]};
}

/** Callers must select visibleStructureIds; a missing column is deliberately not public. */
export function patientVisibleInStructure(record: any, structureId: string | null | undefined): boolean {
    const id = validStructureId(structureId);
    if (!id || !record) return false;
    const ids = typeof record.get === 'function' ? record.get('visibleStructureIds') : record.visibleStructureIds;
    return ids === null || (Array.isArray(ids) && ids.some(value => typeof value === 'string' && value.toLowerCase() === id));
}

/** Validated SQL for patient subqueries in modules whose data inherits patient visibility. */
export function patientVisibilitySql(structureId: string | null | undefined, tableAlias?: string): string {
    const id = validStructureId(structureId);
    if (tableAlias && !/^[a-z_][a-z0-9_]*$/i.test(tableAlias)) throw new Error('Alias paziente non valido');
    if (!id) return '1=0';
    const column = `${tableAlias ? `"${tableAlias}".` : ''}"visibleStructureIds"`;
    return `(${column} IS NULL OR ${column} @> ARRAY['${id}']::uuid[])`;
}
