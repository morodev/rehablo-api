import { Request, Response } from 'express';
import { sequelize } from '../../../config/database.js';
import multer from 'multer';
import { Op, fn, col, cast, where as sequelizeWhere } from 'sequelize';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import { sendErrorResponse, sendSuccessResponse } from '../../../utils/response.js';
import { scopeWhere } from '../../../middleware/rbac.js';
import { PatientPortalAccess, Structure, StructureUser } from '../../auth/models/index.js';
import { localStorageAdapter } from '../../measurements/storage/localStorageAdapter.js';
import Patient, { PATIENT_COLORS } from '../models/patient.model.js';
import EventType from '../../agenda/models/eventType.model.js';
import EventTypeStructure from '../../agenda/models/eventTypeStructure.model.js';
import { itemAvailableInStructure } from '../../products-services/services/structureAvailability.service.js';
import { boundedInteger, normalizeSearchQuery, searchTokens } from '../../../utils/search.js';
import { normalizePatientVisibleStructureIds, patientVisibilityWhere } from '../utils/patientVisibility.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALLOWED_PRIVACY_DOCUMENT_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

export const privacyDocumentUploadMiddleware = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }
}).single('file');

function detectPrivacyDocumentMime(buffer: Buffer): string | null {
    if (buffer.length >= 5 && buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
        return 'application/pdf';
    }
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return 'image/jpeg';
    }
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
        return 'image/png';
    }
    return null;
}

function hasExpectedPrivacyDocumentExtension(fileName: string, mimeType: string): boolean {
    const normalized = fileName.trim().toLowerCase();
    if (mimeType === 'application/pdf') return normalized.endsWith('.pdf');
    if (mimeType === 'image/jpeg') return normalized.endsWith('.jpg') || normalized.endsWith('.jpeg');
    if (mimeType === 'image/png') return normalized.endsWith('.png');
    return false;
}

/**
 * Campi usati per il filtro row-level RBAC.
 * `userId` resta esclusivamente l'autore dell'anagrafica; la visibilità è determinata
 * dalle sedi autorizzate. structureId conserva la sede di origine.
 */
const PATIENT_SCOPE_FIELDS = {
    ownerField: 'userId',
};

const MUTABLE_PATIENT_FIELDS = [
    'name',
    'surname',
    'placeBirth',
    'birthday',
    'fiscalCode',
    'gender',
    'work',
    'hobby',
    'sport',
    'title',
    'address',
    'emails',
    'tags',
    'phoneNumbers',
    'color',
    'background',
    'notes',
    'privacyConsent',
    'privacyConsentDate',
    'privacyPolicyVersion',
    'stsOppositionToDataSending',
    'fseConsentFeeding',
    'fseConsentViewing',
    'fseConsentDate',
    'emailNotificationsConsent',
    'whatsappNotificationsConsent'
] as const;

/**
 * I consensi di contatto sono a tre stati: `null` = mai chiesto, `true`/`false` = scelta espressa.
 * Qualunque scelta esplicita aggiorna la data, così resta tracciabile *quando* il paziente
 * ha deciso. `communicationConsentDate` non è modificabile dal client di proposito.
 */
function stampCommunicationConsentDate(
    payload: Record<string, unknown>,
    current?: { emailNotificationsConsent?: boolean | null; whatsappNotificationsConsent?: boolean | null }
): void {
    const changed = (['emailNotificationsConsent', 'whatsappNotificationsConsent'] as const).some(
        (field) => typeof payload[field] === 'boolean' && (!current || payload[field] !== current[field])
    );
    if (changed) payload.communicationConsentDate = new Date();
}

function normalizeFiscalCode(value: unknown): string | null {
    if (typeof value !== 'string') return value == null ? null : `${value}`.trim().toUpperCase() || null;
    return value.trim().toUpperCase() || null;
}

function sanitizePatientPayload(raw: Record<string, unknown> | null | undefined): Record<string, unknown> {
    const source = raw ?? {};
    const payload: Record<string, unknown> = {};

    for (const field of MUTABLE_PATIENT_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(source, field)) {
            payload[field] = source[field];
        }
    }

    if (Object.prototype.hasOwnProperty.call(payload, 'fiscalCode')) {
        payload.fiscalCode = normalizeFiscalCode(payload.fiscalCode);
    }
    return payload;
}

const PATIENT_COLOR_VALUES: ReadonlySet<string> = new Set(PATIENT_COLORS);

/**
 * Normalizza il colore e impedisce di persistere valori diversi dalle dieci opzioni
 * esposte dall'anagrafica. Il colore resta facoltativo.
 */
function sanitizePatientColor(payload: Record<string, unknown>): string | null {
    if (!Object.prototype.hasOwnProperty.call(payload, 'color')) return null;

    const value = payload.color;
    if (value === null || (typeof value === 'string' && value.trim() === '')) {
        payload.color = null;
        return null;
    }

    if (typeof value !== 'string') {
        return 'Colore paziente non valido';
    }

    const normalized = value.trim().toLowerCase();
    if (!PATIENT_COLOR_VALUES.has(normalized)) {
        return 'Colore paziente non valido';
    }

    payload.color = normalized;
    return null;
}

function activePatientWhere(req: Request): Record<string | symbol, unknown> {
    return {
        [Op.and]: [scopeWhere(req, PATIENT_SCOPE_FIELDS), patientVisibilityWhere(req.access?.structureId), { archivedAt: null }]
    };
}

async function validatePatientVisibility(req: Request, value: unknown): Promise<string[] | null> {
    const ids = normalizePatientVisibleStructureIds(value);
    if (ids) {
        const tenantId = req.user?.tid ?? req.user?.tenants?.[0]?.id;
        const count = tenantId ? await Structure.count({where: {id: {[Op.in]: ids}, tenantId}}) : 0;
        if (count !== ids.length) {
            throw Object.assign(new Error('Una o più sedi selezionate non appartengono al centro'), {statusCode: 422});
        }
    }
    return ids;
}

function fiscalCodePresent(): Record<string | symbol, unknown> {
    return {
        [Op.and]: [
            { fiscalCode: { [Op.ne]: null } },
            sequelizeWhere(fn('btrim', col('fiscalCode')), Op.ne, '')
        ]
    };
}

function fiscalCodeMissing(): Record<string | symbol, unknown> {
    return {
        [Op.or]: [
            { fiscalCode: null },
            sequelizeWhere(fn('btrim', col('fiscalCode')), Op.eq, '')
        ]
    };
}

function contactArrayPresent(field: 'emails' | 'phoneNumbers'): Record<string | symbol, unknown> {
    return sequelizeWhere(fn('cardinality', col(field)), Op.gt, 0) as unknown as Record<string | symbol, unknown>;
}

function contactArrayMissing(field: 'emails' | 'phoneNumbers'): Record<string | symbol, unknown> {
    return sequelizeWhere(fn('cardinality', col(field)), Op.eq, 0) as unknown as Record<string | symbol, unknown>;
}

function patientListWhere(
    req: Request,
    value?: unknown,
    filters: { missingFiscalCode?: string; hasPhone?: string; hasEmail?: string } = {}
): Record<string | symbol, unknown> {
    const conditions: Array<Record<string | symbol, unknown>> = [activePatientWhere(req)];
    for (const token of searchTokens(value)) {
        const pattern = `%${token}%`;
        conditions.push({
            [Op.or]: [
                sequelizeWhere(fn('LOWER', col('name')), Op.like, pattern),
                sequelizeWhere(fn('LOWER', col('surname')), Op.like, pattern),
                sequelizeWhere(fn('LOWER', col('fiscalCode')), Op.like, pattern),
                sequelizeWhere(fn('LOWER', cast(col('emails'), 'text')), Op.like, pattern),
                sequelizeWhere(fn('LOWER', cast(col('phoneNumbers'), 'text')), Op.like, pattern)
            ]
        });
    }
    if (filters.missingFiscalCode === 'true') {
        conditions.push(fiscalCodeMissing());
    }
    if (filters.hasPhone === 'true') conditions.push(contactArrayPresent('phoneNumbers'));
    if (filters.hasPhone === 'false') conditions.push(contactArrayMissing('phoneNumbers'));
    if (filters.hasEmail === 'true') conditions.push(contactArrayPresent('emails'));
    if (filters.hasEmail === 'false') conditions.push(contactArrayMissing('emails'));
    return { [Op.and]: conditions };
}

async function resolveWritableStructureId(req: Request): Promise<string | null> {
    const structureId = req.access?.structureId ?? null;
    const tenantId = req.user!.tenants[0].id;
    const userId = req.access?.userId ?? req.user!.id;

    if (!structureId) return null;

    const [structure, assignment] = await Promise.all([
        Structure.findOne({ where: { id: structureId, tenantId } }),
        StructureUser.findOne({ where: { structureId, userId } })
    ]);

    return structure && assignment ? structureId : null;
}

async function fiscalCodeExists(schema: string, fiscalCode: string | null, excludeId?: string): Promise<boolean> {
    if (!fiscalCode) return false;
    const patient = await Patient.schema(schema).findOne({
        where: {
            fiscalCode: { [Op.iLike]: fiscalCode },
            ...(excludeId ? { id: { [Op.ne]: excludeId } } : {})
        },
        attributes: ['id']
    });
    return !!patient;
}

function getPagination(page?: string, size?: string) {
    const parsedPage = Number.isFinite(Number(page)) ? Math.max(Number(page), 0) : 0;
    const parsedSize = Number.isFinite(Number(size)) ? Number(size) : 25;
    const limit = Math.min(Math.max(parsedSize, 1), 100);
    const offset = parsedPage * limit;
    return { limit, offset };
}

function getPagingData(data: { count: number; rows: unknown[] }, page?: string, limit?: number) {
    const { count: totalItems, rows: contents } = data;
    const currentPage = Number.isFinite(Number(page)) ? Math.max(Number(page), 0) : 0;
    const totalPages = Math.ceil(totalItems / (limit || 10));
    return { totalItems, contents, totalPages, currentPage };
}

async function validatePatientDefaultEventType(
    schema: string, eventTypeId: unknown, structureId: string | null | undefined
): Promise<{status: number; message: string} | null> {
    if (eventTypeId !== null && (typeof eventTypeId !== 'string' || !UUID_REGEX.test(eventTypeId))) {
        return {status: 422, message: 'Tipo appuntamento non valido'};
    }
    if (eventTypeId === null) return null;
    const eventType = await EventType.schema(schema).findByPk(eventTypeId as string, {
        attributes: ['id', 'availabilityMode']
    });
    if (!eventType) return {status: 404, message: 'Tipo appuntamento non trovato'};
    if (!await itemAvailableInStructure(eventType, EventTypeStructure, schema, 'eventTypeId', structureId)) {
        return {status: 409, message: 'Il tipo appuntamento non e disponibile nella sede del paziente'};
    }
    return null;
}

export const savePatient = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const structureId = await resolveWritableStructureId(req);
    if (!structureId) {
        return sendErrorResponse(res, 400, 'Seleziona una sede valida prima di creare il paziente');
    }

    const payload = sanitizePatientPayload(req.body);
    payload.visibleStructureIds = await validatePatientVisibility(req,
        Object.prototype.hasOwnProperty.call(req.body ?? {}, 'visibleStructureIds') ? req.body.visibleStructureIds : null);
    if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'defaultEventTypeId')) {
        const error = await validatePatientDefaultEventType(schema, req.body.defaultEventTypeId, structureId);
        if (error) return sendErrorResponse(res, error.status, error.message);
        payload.defaultEventTypeId = req.body.defaultEventTypeId;
    }
    const colorError = sanitizePatientColor(payload);
    if (colorError) {
        return sendErrorResponse(res, 422, colorError);
    }
    if (!payload.name || typeof payload.name !== 'string' || !payload.name.trim()) {
        return sendErrorResponse(res, 400, 'Il nome del paziente Ã¨ obbligatorio');
    }
    if (payload.privacyConsent !== true) {
        return sendErrorResponse(res, 422, 'Il consenso privacy acquisito è obbligatorio per creare il paziente');
    }
    payload.name = payload.name.trim();
    if (typeof payload.surname === 'string') payload.surname = payload.surname.trim();
    if (payload.privacyConsent === true && !payload.privacyConsentDate) {
        payload.privacyConsentDate = new Date();
    }
    if ((typeof payload.fseConsentFeeding === 'boolean' || typeof payload.fseConsentViewing === 'boolean')
        && !payload.fseConsentDate) {
        payload.fseConsentDate = new Date();
    }
    stampCommunicationConsentDate(payload);
    const fiscalCode = normalizeFiscalCode(payload.fiscalCode);
    if (await fiscalCodeExists(schema, fiscalCode)) {
        return sendErrorResponse(res, 409, 'Esiste già un paziente con questo codice fiscale');
    }

    const patient = await Patient.schema(schema).create({
        ...payload,
        fiscalCode,
        tenantId: req.user!.tenants[0].id,
        userId: req.access!.userId,
        structureId
    });
    return sendSuccessResponse(res, 201, patient, 'Paziente creato correttamente');
});

export const findAndCountAll = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const { page, size, query, missingFiscalCode, hasPhone, hasEmail } = req.query as Record<string, string | undefined>;
    const { limit, offset } = getPagination(page, size);
    const baseWhere = patientListWhere(req, query);
    const selectedWhere = patientListWhere(req, query, { missingFiscalCode, hasPhone, hasEmail });

    const PatientScoped = Patient.schema(schema);
    const [data, total, withFiscalCode, withPhone, withoutEmail] = await Promise.all([
        PatientScoped.findAndCountAll({
            where: selectedWhere,
            limit,
            offset,
            order: [[fn('lower', col('name')), 'ASC'], [fn('lower', col('surname')), 'ASC']]
        }),
        PatientScoped.count({ where: baseWhere }),
        PatientScoped.count({ where: { [Op.and]: [baseWhere, fiscalCodePresent()] } }),
        PatientScoped.count({ where: { [Op.and]: [baseWhere, contactArrayPresent('phoneNumbers')] } }),
        PatientScoped.count({ where: { [Op.and]: [baseWhere, contactArrayMissing('emails')] } })
    ]);

    const payload = getPagingData(data, page, limit) as Record<string, unknown>;
    payload.summary = {
        total,
        withFiscalCode,
        missingFiscalCode: Math.max(total - withFiscalCode, 0),
        withPhone,
        withoutEmail
    };
    return sendSuccessResponse(res, 200, payload, 'Pazienti caricati correttamente');
});

export const findAll = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const patients = await Patient.schema(schema).findAll({
        where: activePatientWhere(req)
    });
    return sendSuccessResponse(res, 200, patients, 'Pazienti caricati correttamente');
});

export const findOne = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    // Lo scope entra nella query: un paziente fuori portata risulta inesistente,
    // così non si rivela nemmeno la sua esistenza.
    const patient = await Patient.schema(schema).findOne({
        where: { id: req.params.patientId, ...activePatientWhere(req) }
    });
    if (!patient) {
        return sendErrorResponse(res, 404, 'Paziente non trovato');
    }
    return sendSuccessResponse(res, 200, patient, 'Paziente caricato correttamente');
});

export const searchPatients = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const query = normalizeSearchQuery(req.query.query);
    const limit = boundedInteger(req.query.limit, 20, 1, 50);
    const relevanceOrder = req.query.order === 'relevance';

    const candidates = await Patient.schema(schema).findAll({
        where: patientListWhere(req, query),
        order: [[fn('lower', col('name')), 'ASC'], [fn('lower', col('surname')), 'ASC']],
        limit: relevanceOrder ? 250 : limit
    });

    const relevance = (patient: Patient): number => {
        const name = normalizeSearchQuery(patient.name);
        const surname = normalizeSearchQuery(patient.surname);
        const fullName = `${name} ${surname}`.trim();
        const reverseName = `${surname} ${name}`.trim();
        if (query === fullName || query === reverseName) return 0;
        if (fullName.startsWith(query) || reverseName.startsWith(query)) return 1;
        if (name.startsWith(query) || surname.startsWith(query)) return 2;
        return 3;
    };
    const patients = relevanceOrder
        ? candidates
            .sort((left, right) => relevance(left) - relevance(right)
                || String(left.name ?? '').localeCompare(String(right.name ?? ''), 'it', {sensitivity: 'base'})
                || String(left.surname ?? '').localeCompare(String(right.surname ?? ''), 'it', {sensitivity: 'base'}))
            .slice(0, limit)
        : candidates;

    return sendSuccessResponse(res, 200, patients, 'Ricerca completata');
});

export const update = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const id = req.params.patientId;
    const currentPatient = await Patient.schema(schema).findOne({
        where: { id, ...activePatientWhere(req) }
    });
    if (!currentPatient) {
        return sendErrorResponse(res, 404, 'Paziente non trovato');
    }

    const payload = sanitizePatientPayload(req.body.contact ?? req.body);
    // Like appointment preferences, visibility changes are explicit siblings of contact.
    // A stale contact object must not undo a newer restriction.
    if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'visibleStructureIds')) {
        payload.visibleStructureIds = await validatePatientVisibility(req, req.body.visibleStructureIds);
    }
    // Explicit sibling field: stale full contact objects still cannot overwrite this preference.
    if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'contact')
        && Object.prototype.hasOwnProperty.call(req.body ?? {}, 'defaultEventTypeId')) {
        const structureId = currentPatient.get('structureId') as string | null;
        const error = await validatePatientDefaultEventType(schema, req.body.defaultEventTypeId, structureId);
        if (error) return sendErrorResponse(res, error.status, error.message);
        payload.defaultEventTypeId = req.body.defaultEventTypeId;
    }
    const colorError = sanitizePatientColor(payload);
    if (colorError) {
        return sendErrorResponse(res, 422, colorError);
    }
    if (Object.keys(payload).length === 0) {
        return sendErrorResponse(res, 400, 'Nessun campo aggiornabile ricevuto');
    }
    if (Object.prototype.hasOwnProperty.call(payload, 'name')) {
        if (typeof payload.name !== 'string' || !payload.name.trim()) {
            return sendErrorResponse(res, 400, 'Il nome del paziente Ã¨ obbligatorio');
        }
        payload.name = payload.name.trim();
    }
    if (typeof payload.surname === 'string') payload.surname = payload.surname.trim();

    if (payload.privacyConsent === true && currentPatient.privacyConsent !== true) {
        payload.privacyConsentDate = new Date();
    } else if (payload.privacyConsent === false && currentPatient.privacyConsent === true) {
        payload.privacyConsentDate = null;
    }

    const fseChanged = (typeof payload.fseConsentFeeding === 'boolean'
            && payload.fseConsentFeeding !== currentPatient.fseConsentFeeding)
        || (typeof payload.fseConsentViewing === 'boolean'
            && payload.fseConsentViewing !== currentPatient.fseConsentViewing);
    if (fseChanged) payload.fseConsentDate = new Date();
    stampCommunicationConsentDate(payload, currentPatient);
    const fiscalCode = Object.prototype.hasOwnProperty.call(payload, 'fiscalCode')
        ? normalizeFiscalCode(payload.fiscalCode)
        : null;

    if (fiscalCode && await fiscalCodeExists(schema, fiscalCode, id)) {
        return sendErrorResponse(res, 409, 'Esiste già un paziente con questo codice fiscale');
    }

    const [rowsUpdated] = await sequelize.transaction(transaction => Patient.schema(schema).update(payload, {
        where: { id, ...activePatientWhere(req) }, transaction
    }));
    if (rowsUpdated === 0) {
        return sendErrorResponse(res, 404, 'Paziente non trovato');
    }

    // The actor may intentionally remove the current site. Return the saved snapshot once;
    // subsequent reads still enforce the new visibility.
    const updatedPatient = await Patient.schema(schema).findOne({ where: { id, archivedAt: null } });
    return sendSuccessResponse(res, 200, updatedPatient, 'Paziente aggiornato correttamente');
});

/**
 * PATCH /patient/:patientId/default-event-type
 *
 * Azione rapida delle righe anagrafica. La PUT accetta la preferenza solo come campo
 * esplicito accanto a contact, evitando sovrascritture da vecchi oggetti anagrafica.
 */
export const setDefaultEventType = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const patient = await Patient.schema(schema).findOne({
        where: { id: req.params.patientId, ...activePatientWhere(req) }
    });
    if (!patient) {
        return sendErrorResponse(res, 404, 'Paziente non trovato');
    }

    if (!Object.prototype.hasOwnProperty.call(req.body ?? {}, 'eventTypeId')) {
        return sendErrorResponse(res, 400, 'eventTypeId e\' obbligatorio');
    }

    const eventTypeId = req.body.eventTypeId;
    const patientStructureId = typeof patient.get === 'function'
        ? patient.get('structureId') as string | null
        : (patient as any).structureId as string | null;
    const error = await validatePatientDefaultEventType(schema, eventTypeId, patientStructureId ?? req.access?.structureId);
    if (error) return sendErrorResponse(res, error.status, error.message);

    await patient.update({ defaultEventTypeId: eventTypeId });
    const updatedPatient = await Patient.schema(schema).findOne({
        where: { id: patient.id, ...activePatientWhere(req) }
    });
    return sendSuccessResponse(
        res,
        200,
        updatedPatient,
        eventTypeId ? 'Tipo appuntamento abituale impostato' : 'Tipo appuntamento abituale rimosso'
    );
});

export const deletePatient = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const id = req.params.patientId;
    const scope = activePatientWhere(req);

    const removedPatient = await sequelize.transaction(async transaction => {
        const removedPatient = await Patient.schema(schema).findOne({ where: { id, ...scope }, transaction, lock: transaction.LOCK.UPDATE });
        if (!removedPatient) return null;
        const archivedAt = new Date();

        await Patient.schema(schema).update(
            { archivedAt },
            { where: { id, ...scope }, transaction }
        );

        // L'archiviazione rimuove il paziente dalle liste operative ma conserva il suo accesso
        // storico in sola lettura. La revoca del portale resta un'azione esplicita e separata.
        await PatientPortalAccess.update(
            { status: 'HISTORICAL', historicalAt: archivedAt, revokedAt: null, revokedByUserId: null },
            { where: { tenantId: req.user!.tid ?? req.user!.tenants[0].id, patientId: id, status: 'ACTIVE' }, transaction }
        );
        return removedPatient;
    });
    if (!removedPatient) return sendErrorResponse(res, 404, 'Paziente non trovato');

    return sendSuccessResponse(res, 200, removedPatient, 'Paziente archiviato correttamente');
});

export const uploadPrivacyDocument = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const patient = await Patient.unscoped().schema(schema).findOne({
        where: { id: req.params.patientId, ...activePatientWhere(req) }
    });

    if (!patient) {
        return sendErrorResponse(res, 404, 'Paziente non trovato');
    }
    if (!patient.privacyConsent) {
        return sendErrorResponse(res, 409, 'Registra il consenso privacy prima di caricare il documento');
    }
    if (!req.file) {
        return sendErrorResponse(res, 400, 'Il campo "file" (multipart/form-data) è obbligatorio');
    }
    const detectedMimeType = detectPrivacyDocumentMime(req.file.buffer);
    if (
        !ALLOWED_PRIVACY_DOCUMENT_MIME_TYPES.has(req.file.mimetype)
        || !detectedMimeType
        || detectedMimeType !== req.file.mimetype
        || !hasExpectedPrivacyDocumentExtension(req.file.originalname, detectedMimeType)
    ) {
        return sendErrorResponse(res, 422, 'Il contenuto del file non corrisponde a un PDF, JPG o PNG valido.');
    }
    if (req.file.originalname.length > 255) {
        return sendErrorResponse(res, 422, 'Il nome del file è troppo lungo (massimo 255 caratteri).');
    }

    const tenantId = req.user!.tenants[0].id;
    const previousStoragePath = patient.privacyDocumentStoragePath;
    const saved = await localStorageAdapter.save(tenantId, req.file.buffer, req.file.originalname);

    try {
        await patient.update({
            privacyDocumentStoragePath: saved.storagePath,
            privacyDocumentOriginalName: req.file.originalname,
            privacyDocumentMimeType: detectedMimeType,
            privacyDocumentSizeBytes: saved.sizeBytes,
            privacyDocumentUploadedAt: new Date(),
            privacyDocumentUploadedBy: req.access!.userId
        });
    } catch (error) {
        await localStorageAdapter.remove(saved.storagePath).catch(() => undefined);
        throw error;
    }

    if (previousStoragePath && previousStoragePath !== saved.storagePath) {
        localStorageAdapter.remove(previousStoragePath).catch((error) => {
            console.error('[privacy-document] impossibile rimuovere il file sostituito', error);
        });
    }

    const updatedPatient = await Patient.schema(schema).findOne({
        where: { id: req.params.patientId, ...activePatientWhere(req) }
    });
    return sendSuccessResponse(res, 200, updatedPatient, 'Documento privacy caricato correttamente');
});

export const downloadPrivacyDocument = asyncHandler(async (req: Request, res: Response) => {
    const patient = await Patient.unscoped().schema(req.tenantSchema!).findOne({
        where: { id: req.params.patientId, ...activePatientWhere(req) }
    });

    if (!patient) {
        return sendErrorResponse(res, 404, 'Paziente non trovato');
    }
    if (!patient.privacyDocumentStoragePath) {
        return sendErrorResponse(res, 404, 'Documento privacy non presente');
    }

    const buffer = await localStorageAdapter.read(patient.privacyDocumentStoragePath);
    const originalName = patient.privacyDocumentOriginalName || 'consenso-privacy';
    const asciiName = originalName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');

    res.setHeader('Content-Type', patient.privacyDocumentMimeType || 'application/octet-stream');
    res.setHeader(
        'Content-Disposition',
        `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(originalName)}`
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(buffer);
});

export default {
    savePatient,
    findAndCountAll,
    findAll,
    findOne,
    searchPatients,
    update,
    setDefaultEventType,
    deletePatient,
    privacyDocumentUploadMiddleware,
    uploadPrivacyDocument,
    downloadPrivacyDocument
};
