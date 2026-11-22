import { Request, Response } from 'express';
import { Op, Transaction, fn, col, cast, where as sequelizeWhere } from 'sequelize';
import moment from 'moment';
import { sequelize } from '../../../config/database.js';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import { sendErrorResponse, sendSuccessResponse } from '../../../utils/response.js';
import {canAccessAppointmentFinance} from '../services/appointmentFinancialAccess.service.js';
import { getGrantedPermissions, getUserId, scopeWhere } from '../../../middleware/rbac.js';
import {agendaOperationalScope} from '../services/agendaOperationalScope.js';
import {patientVisibilityWhere} from '../../patients/utils/patientVisibility.js';
import { hasPermission } from '../../auth/rbac/permissions.js';
import { getCurrentTenantId } from '../../../middleware/auth.js';
import { sendNewEventMail } from '../../../services/email.service.js';
import AgendaEvent from '../models/agendaEvent.model.js';
import AgendaEventException from '../models/agendaEventException.model.js';
import EventType from '../models/eventType.model.js';
import EventTypeStructure from '../models/eventTypeStructure.model.js';
import InvoicePayment from '../../invoice/models/invoicePayment.model.js';
import { appointmentPricesByEvent, snapshotAppointmentPrice } from '../../invoice/services/appointmentPayment.service.js';
import { updateAppointmentPaymentCompatibility } from './appointmentPayment.controller.js';
import Patient from '../../patients/models/patient.model.js';
import { shouldSendAppointmentEmail } from '../../patients/utils/contactConsent.js';
import Invoice from '../../invoice/models/invoice.model.js';
import TimeOffRequest from '../models/timeOffRequest.model.js';
import { StructureUser, TenantUser, User } from '../../auth/models/index.js';
import { getInvoiceAgendaLinksByEventIds, getLinkedInvoiceId } from '../../invoice/services/invoiceAgendaEvent.service.js';
import { PatientPaymentReadContext, patientPaymentPositionsByReferenceEvents } from '../services/patientPaymentPosition.service.js';
import {loadLastTherapistSessions, therapistDashboardBounds} from '../services/therapistDashboard.service.js';
import { overlayCurrentPatients } from '../services/currentPatientOverlay.service.js';
import { boundedInteger, normalizeSearchQuery, searchTokens } from '../../../utils/search.js';
import { itemAvailableInStructure } from '../../products-services/services/structureAvailability.service.js';
import {agendaDateBoundary, expandAgendaSearchOccurrences} from '../services/agendaSearch.service.js';
import {
    DeferredOperatorAssignment,
    InvalidDeferredOperatorReassignmentError,
    recurrenceBoundary,
    reassignDeferredOperatorAppointments
} from '../services/operatorReassignment.service.js';
import {
    shouldOpenAttendanceCorrection
} from '../services/missedArrivalAutomation.service.js';
import { lockPatientSettlement } from '../../patients/services/patientSettlementPolicy.service.js';
import {syncPackageAssignment} from '../services/packageAssignment.service.js';
import {appointmentRescheduleError} from '../services/appointmentReschedule.policy.js';
import {completeLockedUntouchedAppointment} from '../services/automaticAppointmentCompletion.service.js';
import {PackageConsumption} from '../../administration/models/administration.model.js';

async function lockAgendaPatients(schema: string, events: Array<Record<string, any>>, transaction: Transaction): Promise<void> {
    const ids = [...new Set(events.map(event => event.patientId ?? event.patient?.id).filter(Boolean))] as string[];
    for (const patientId of ids.sort()) await lockPatientSettlement(schema, patientId, transaction);
}

async function withLockedAttendanceEvent(req: Request, res: Response, id: string, message: string,
    operation: (event: AgendaEvent | null, transaction: Transaction) => Promise<unknown>): Promise<unknown> {
    const schema = req.tenantSchema!;
    const result = await sequelize.transaction(async transaction => {
        const where = { id, ...agendaOperationalScope(req) };
        const snapshot = await AgendaEvent.schema(schema).findOne({ where, transaction });
        if (!snapshot) return operation(null, transaction);
        await lockAgendaPatients(schema, [snapshot.get({ plain: true })], transaction);
        const event = await AgendaEvent.schema(schema).findOne({ where, transaction, lock: transaction.LOCK.UPDATE });
        if (event && String(event.patientId ?? event.patient?.id ?? '') !== String(snapshot.patientId ?? snapshot.patient?.id ?? '')) {
            throw Object.assign(new Error('Il paziente della seduta è cambiato: ricarica la posizione'), { statusCode: 409 });
        }
        return operation(event, transaction);
    });
    // A successful state must reach the client only once its transaction has committed.
    if (result && typeof (result as AgendaEvent).get === 'function') return sendSuccessResponse(res, 200, result, message);
    return result;
}

const PATIENT_SCOPE_FIELDS = {
    ownerField: 'userId',
};
function visibleAgendaPatientWhere(req: Request): Record<string | symbol, any> {
    return {...scopeWhere(req, PATIENT_SCOPE_FIELDS), ...patientVisibilityWhere(req.access?.structureId ?? null)};
}

// Simple RFC-4122 UUID matcher used to reject malformed ids (e.g. a stray numeric
// placeholder like `1`) with a clean 400 instead of letting Postgres blow up with
// "invalid input syntax for type uuid" (which the generic error handler turns into
// an opaque 500).
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MISSED_ARRIVAL_GRACE_MS = 15 * 60_000;
const APPOINTMENT_STATUSES = new Set(['CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW']);
const MISSED_ARRIVAL_RESOLUTIONS = new Set(['ARRIVING', 'CANCELLED', 'NO_SHOW', 'COMPLETED']);
const NO_SHOW_BILLING_DECISIONS = new Set(['PENDING', 'WAIVED']);
const ATTENDANCE_MANAGED_FIELDS = [
    'missedArrivalReportedAt',
    'missedArrivalReportedBy',
    'missedArrivalResolvedAt',
    'missedArrivalResolvedBy',
    'missedArrivalResolution',
    'noShowBillingDecision'
] as const;
const APPOINTMENT_PAYMENT_MANAGED_FIELDS = [
    'appointmentPaymentStatus',
    'appointmentPaidAmount',
    'appointmentPaidAt',
    'appointmentPaymentMethod',
    'appointmentPaymentNote',
    'appointmentPaymentRecordedBy',
    'appointmentSocialSecurity',
    'appointmentExpectedAmount',
    'appointmentOriginalAmount',
    'appointmentPriceAdjustment',
    'appointmentPriceAdjustmentNote',
    'appointmentPriceAdjustedBy',
    'appointmentPriceAdjustedAt',
    'appointmentNetAmount',
    'appointmentVatRate',
    'appointmentPriceRecordedAt',
    'appointmentPaymentHistoryKnown'
] as const;

const AGENDA_PATIENT_ATTRIBUTES = [
    'id', 'name', 'surname', 'placeBirth', 'birthday', 'fiscalCode', 'gender',
    'work', 'hobby', 'sport', 'title', 'address', 'emails', 'tags', 'phoneNumbers',
    'color', 'defaultEventTypeId', 'background', 'notes',
    'privacyConsent', 'privacyConsentDate', 'privacyPolicyVersion',
    'stsOppositionToDataSending', 'fseConsentFeeding', 'fseConsentViewing', 'fseConsentDate',
    'emailNotificationsConsent', 'whatsappNotificationsConsent', 'communicationConsentDate'
] as const;

function removeAttendanceManagedFields(payload: Record<string, any>): void {
    ATTENDANCE_MANAGED_FIELDS.forEach((field) => delete payload[field]);
}

function removeAppointmentPaymentManagedFields(payload: Record<string, any>): void {
    APPOINTMENT_PAYMENT_MANAGED_FIELDS.forEach((field) => delete payload[field]);
}

function normalizedStatus(value: unknown): string {
    return String(value ?? '').trim().toUpperCase();
}

function hasOpenMissedArrival(event: AgendaEvent): boolean {
    return normalizedStatus(event.get('status')) === 'CONFIRMED'
        && Boolean(event.get('missedArrivalReportedAt'))
        && !event.get('missedArrivalResolvedAt');
}

/** Eligibility for opening a verification, including a direct outcome with no prior report. */
function missedArrivalReportError(event: AgendaEvent): {statusCode: number; message: string; data?: Record<string, unknown>} | null {
    if (event.get('recurrence') || event.get('recurringEventId')) {
        return {statusCode: 422, message: 'Il mancato arrivo va registrato su un appuntamento singolo'};
    }
    if (Number(event.appointmentPaidAmount) > 0.009) return {statusCode: 409, message: 'La seduta ha coperture registrate: correggile prima di registrare un nuovo esito'};
    if (normalizedStatus(event.get('status')) !== 'CONFIRMED') {
        return {statusCode: 409, message: 'Il mancato arrivo si può segnalare solo su un appuntamento confermato'};
    }
    const patient = event.get('patient') as Record<string, unknown> | null;
    if (!event.get('patientId') && !patient?.id) {
        return {statusCode: 422, message: 'La segnalazione richiede un appuntamento con paziente'};
    }
    const startAt = Date.parse(String(event.get('start') ?? ''));
    if (!Number.isFinite(startAt)) return {statusCode: 422, message: 'Orario di inizio appuntamento non valido'};
    const availableAt = startAt + MISSED_ARRIVAL_GRACE_MS;
    if (Date.now() < availableAt) return {statusCode: 409, message: "Il mancato arrivo sarà segnalabile 15 minuti dopo l'inizio", data: {availableAt: new Date(availableAt).toISOString()}};
    return null;
}

/**
 * Aggiunge al feed lo stato necessario alla UI e sovrappone l'anagrafica corrente.
 * Le fatture vengono lette in blocco: una query per il feed, mai una query per appuntamento.
 */
async function withInvoiceStatus(
    schema: string,
    agendaEvents: AgendaEvent[],
    readContext?: PatientPaymentReadContext,
    structureId?: string | null
): Promise<Record<string, any>[]> {
    let plainEvents = agendaEvents.map((event) =>
        event.get({ plain: true }) as Record<string, any>
    );
    const eventIds = plainEvents.map((event) => event.id as string).filter(Boolean);
    const patientIds = Array.from(new Set(
        plainEvents
            .map((event) => {
                const patient = event.patient && typeof event.patient === 'object'
                    ? event.patient as Record<string, unknown>
                    : null;
                return (event.patientId ?? patient?.id) as string | null | undefined;
            })
            // Gli snapshot legacy possono contenere placeholder non UUID: non devono
            // rendere invalida l'intera query del feed.
            .filter((patientId): patientId is string =>
                typeof patientId === 'string' && UUID_REGEX.test(patientId)
            )
    ));
    const [links, appointmentPrices, patients] = await Promise.all([
        getInvoiceAgendaLinksByEventIds(schema, eventIds),
        appointmentPricesByEvent(schema, plainEvents),
        patientIds.length
            ? Patient.schema(schema).findAll({
                where: { id: { [Op.in]: patientIds }, ...patientVisibilityWhere(structureId ?? null) },
                attributes: [...AGENDA_PATIENT_ATTRIBUTES]
            })
            : Promise.resolve([])
    ]);
    if (readContext) {
        readContext.linkedEventIds = new Set(eventIds);
        readContext.links = links;
        readContext.prices = appointmentPrices;
    }
    const linkedInvoiceByEventId = new Map(links.map((link) => [link.agendaEventId, link.invoiceId]));
    plainEvents = overlayCurrentPatients(
        plainEvents,
        patients.map((patient) => patient.get({plain: true}) as Record<string, any>)
    );
    plainEvents.forEach((event) => {
        event.invoiceId = event.invoiceId ?? linkedInvoiceByEventId.get(event.id) ?? null;
        const price = appointmentPrices.get(event.id);
        event.appointmentExpectedAmount = price?.amount ?? null;
        event.appointmentPriceSource = price?.source ?? null;
        event.appointmentPriceEstimated = price?.estimated ?? true;
    });
    const invoiceIds = Array.from(new Set(
        plainEvents
            .map((event) => event.invoiceId as string | null | undefined)
            .filter((invoiceId): invoiceId is string => !!invoiceId)
    ));

    if (invoiceIds.length === 0) {
        return plainEvents;
    }

    const invoices = await Invoice.schema(schema).findAll({
        where: { id: { [Op.in]: invoiceIds } },
        attributes: ['id', 'status']
    });
    const statusByInvoiceId = new Map(
        invoices.map((invoice) => [
            invoice.get('id') as string,
            invoice.get('status') as string | null
        ])
    );

    return plainEvents.map((event) => ({
        ...event,
        invoiceStatus: event.invoiceId
            ? statusByInvoiceId.get(event.invoiceId) ?? null
            : null
    }));
}

/**
 * Restituisce l'intervallo della singola occorrenza che si sta salvando.
 * Negli eventi ricorrenti `end` indica la fine della serie, quindi l'estremo
 * dell'occorrenza va ricavato da `duration`.
 */
function agendaOccurrenceInterval(event: Record<string, any>): { start: Date; end: Date } | null {
    const start = new Date(event.start);
    if (Number.isNaN(start.getTime())) return null;

    const duration = Number(event.duration);
    const end = event.recurrence && Number.isFinite(duration) && duration > 0
        ? new Date(start.getTime() + duration * 60_000)
        : new Date(event.end);

    if (Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) return null;
    return { start, end };
}

function isLegacyTimeOffEvent(event: Record<string, any>): boolean {
    const title = typeof event.title === 'string' ? event.title : event.title?.title;
    const patient = event.patient;
    const hasPatient = !!patient &&
        (typeof patient !== 'object' || Object.keys(patient).length > 0);
    return !hasPatient && (title === 'Ferie' || title === 'Permesso');
}

/**
 * Verifica che l'appuntamento punti a un paziente attivo visibile nella sede e sostituisce
 * l'oggetto ricevuto dal client con uno snapshot minimo letto dal database.
 */
async function rejectInvalidPatient(
    res: Response,
    schema: string,
    event: Record<string, any>
): Promise<boolean> {
    if (isLegacyTimeOffEvent(event)) return false;

    const patientId = event.patient && typeof event.patient === 'object' ? event.patient.id : null;
    const structureId = event.structureId;
    if (!patientId || !structureId || !UUID_REGEX.test(patientId) || !UUID_REGEX.test(structureId)) {
        sendErrorResponse(res, 400, 'Paziente e sede sono obbligatori per un appuntamento');
        return true;
    }

    const patient = await Patient.schema(schema).findOne({
        where: { id: patientId, ...patientVisibilityWhere(structureId), archivedAt: null }
    });
    if (!patient) {
        sendErrorResponse(res, 409, 'Il paziente non è disponibile nella sede selezionata o è archiviato');
        return true;
    }

    const plain = patient.get({ plain: true });
    event.patient = {
        id: plain.id,
        name: plain.name,
        surname: plain.surname,
        fiscalCode: plain.fiscalCode,
        emails: plain.emails,
        phoneNumbers: plain.phoneNumbers,
        color: plain.color
    };
    // Keep a scalar reference for indexed reporting while preserving the immutable snapshot.
    event.patientId = plain.id;
    return false;
}

/** Membership locks precede event locks, as in calendar disable/reassignment. */
async function lockOperatorCalendar(event: Record<string, any>, transaction?: Transaction): Promise<StructureUser | null> {
    if (isLegacyTimeOffEvent(event) || !UUID_REGEX.test(event.calendarId ?? '') || !UUID_REGEX.test(event.structureId ?? '')) return null;
    return StructureUser.findOne({where: {userId: event.calendarId, structureId: event.structureId}, transaction,
        ...(transaction ? {lock: transaction.LOCK.UPDATE} : {})});
}
function hasAppointmentScheduleChanges(current: Record<string, any>, incoming: Record<string, any>): boolean {
    return ['calendarId', 'structureId', 'start', 'end', 'duration', 'recurrence', 'allDay'].some(field => {
        if (!Object.prototype.hasOwnProperty.call(incoming, field)) return false;
        const requested = incoming[field] ?? null, existing = current[field] ?? null;
        if (field === 'start' || field === 'end') {
            const requestedTime = Date.parse(String(requested)), existingTime = Date.parse(String(existing));
            if (Number.isFinite(requestedTime) && Number.isFinite(existingTime)) return requestedTime !== existingTime;
        }
        return String(requested) !== String(existing);
    });
}
async function rejectOperatorOutsideStructure(
    req: Request,
    res: Response,
    event: Record<string, any>,
    transaction?: Transaction,
    lockedAssignment?: StructureUser | null
): Promise<boolean> {
    if (isLegacyTimeOffEvent(event)) return false;

    const calendarId = event.calendarId;
    const structureId = event.structureId;
    if (!calendarId || !structureId) {
        sendErrorResponse(res, 400, 'Operatore e sede sono obbligatori per un appuntamento');
        return true;
    }
    if (!UUID_REGEX.test(calendarId) || !UUID_REGEX.test(structureId)) {
        sendErrorResponse(res, 400, 'Operatore o sede non validi');
        return true;
    }

    const assignment = lockedAssignment === undefined ? await lockOperatorCalendar(event, transaction) : lockedAssignment;
    const [membership, identity] = await Promise.all([
        TenantUser.findOne({
            where: { tenantId: getCurrentTenantId(req), userId: calendarId }, transaction
        }),
        User.findByPk(calendarId, { attributes: ['id', 'deactivatedAt'], transaction })
    ]);
    if (!membership) {
        sendErrorResponse(res, 409, 'L\'operatore non appartiene a questo studio');
        return true;
    }
    if (!identity || membership.deactivatedAt || identity.deactivatedAt) {
        sendErrorResponse(res, 409, 'L\'operatore e\' fuori dal team e non puo\' ricevere nuovi appuntamenti');
        return true;
    }
    if (assignment) {
        if (!assignment.calendarEnabled) {
            sendErrorResponse(res, 409, 'L\'agenda dell\'operatore e\' disabilitata nella sede selezionata');
            return true;
        }
        return false;
    }

    sendErrorResponse(res, 409, 'L\'operatore non è assegnato alla sede selezionata');
    return true;
}

async function validateAndNormalizeEventType(
    schema: string,
    event: Record<string, any>,
    structureId: string | null | undefined,
    enforceAvailability: boolean
): Promise<string | null> {
    if (isLegacyTimeOffEvent(event) || event.eventTypeId === undefined || event.eventTypeId === null) {
        return null;
    }
    if (!UUID_REGEX.test(event.eventTypeId)) {
        return 'Tipo appuntamento non valido';
    }

    const eventType = await EventType.schema(schema).findByPk(event.eventTypeId);
    if (!eventType) {
        return 'Tipo appuntamento non trovato';
    }
    if (enforceAvailability && !await itemAvailableInStructure(
        eventType, EventTypeStructure, schema, 'eventTypeId', structureId
    )) {
        return 'Il tipo appuntamento non e disponibile nella sede selezionata';
    }

    event.title = eventType.title;
    return null;
}

async function findApprovedTimeOffConflict(
    schema: string,
    event: Record<string, any>,
    agendaEventId?: string
): Promise<TimeOffRequest | null> {
    // Compatibilita' con i vecchi client durante il rollout: gli AgendaEvent
    // Ferie/Permesso sono migrati nello stesso intervallo e non sono appuntamenti.
    if (isLegacyTimeOffEvent(event) || !event.calendarId) return null;

    const interval = agendaOccurrenceInterval(event);
    if (!interval) return null;

    const where: Record<string | symbol, any> = {
        userId: event.calendarId,
        status: 'APPROVED',
        start: { [Op.lt]: interval.end },
        end: { [Op.gt]: interval.start }
    };
    if (agendaEventId) {
        where[Op.or] = [
            { legacyAgendaEventId: null },
            { legacyAgendaEventId: { [Op.ne]: agendaEventId } }
        ];
    }

    return TimeOffRequest.schema(schema).findOne({ where });
}

async function rejectApprovedTimeOffConflict(
    res: Response,
    schema: string,
    event: Record<string, any>,
    agendaEventId?: string
): Promise<boolean> {
    const conflict = await findApprovedTimeOffConflict(schema, event, agendaEventId);
    if (!conflict) return false;

    sendErrorResponse(
        res,
        409,
        `L'operatore ha un'assenza approvata dal ${moment(conflict.start).format('DD/MM/YYYY HH:mm')} al ${moment(conflict.end).format('DD/MM/YYYY HH:mm')}`
    );
    return true;
}

export const eventDashboardWithFilter = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const startDate = new Date(req.query.startDate as string);
    const endDate = new Date(req.query.endDate as string);

    const agendaEvents = await AgendaEvent.schema(schema).findAll({
        where: { start: { [Op.between]: [startDate, endDate] }, ...agendaOperationalScope(req) },
        attributes: [
            'calendarId',
            [fn('DATE_TRUNC', 'month', fn('TO_DATE', col('start'), 'YYYY-MM-DD')), 'month_start'],
            [fn('COUNT', col('*')), 'count']
        ],
        group: ['calendarId', fn('DATE_TRUNC', 'month', fn('TO_DATE', col('start'), 'YYYY-MM-DD'))]
    });

    return sendSuccessResponse(res, 200, agendaEvents, 'Load event group by month and calendar');
});

export const therapistDayDashboard = asyncHandler(async (req: Request, res: Response) => {
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    const bounds = therapistDashboardBounds(date);
    if (!bounds) return sendErrorResponse(res, 400, 'Data non valida: usare YYYY-MM-DD');
    const operatorId = getUserId(req);
    if (!operatorId) return sendErrorResponse(res, 401, 'unauthorized');
    const schema = req.tenantSchema!;
    const scope = {[Op.and]: [agendaOperationalScope(req), {calendarId: operatorId}]};
    const rows = await AgendaEvent.schema(schema).findAll({
        where: {[Op.and]: [scope, {start: {[Op.between]: [bounds.start, bounds.end]}}]}
    });
    const events = await withInvoiceStatus(schema, rows, undefined, req.access?.structureId);
    const lastSessionByPatient = await loadLastTherapistSessions(schema, events, scope, bounds);
    return sendSuccessResponse(res, 200, {events, lastSessionByPatient}, 'Therapist dashboard loaded');
});

export const findAllAgendaEvents = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const startDate = new Date(req.query.start as string).toISOString();
    const endDate = new Date(req.query.end as string).toISOString();

    const agendaEvents = await AgendaEvent.schema(schema).findAll({
        where: {
            [Op.and]: [
                {
                    [Op.or]: [
                        { start: { [Op.between]: [startDate, endDate] } },
                        {
                            recurrence: { [Op.not]: null },
                            start: { [Op.lte]: endDate },
                            end: { [Op.gte]: startDate }
                        }
                    ]
                },
                agendaOperationalScope(req)
            ]
        }
    });

    const readContext: PatientPaymentReadContext = {};
    let decoratedEvents = await withInvoiceStatus(schema, agendaEvents, readContext, req.access?.structureId);
    const canReadFinance = Boolean(req.user?.isSuperAdmin)
        || hasPermission(getGrantedPermissions(req), 'patient_balance', 'read', 'structure');
    if (req.query.includePatientPaymentPosition === 'true' && canReadFinance) {
        const positions = await patientPaymentPositionsByReferenceEvents(
            schema,
            decoratedEvents,
            agendaOperationalScope(req),
            {readContext}
        );
        decoratedEvents = decoratedEvents.map(event => ({
            ...event,
            patientPaymentPosition: positions.get(event.id) ?? null
        }));
    }

    return sendSuccessResponse(
        res,
        200,
        { agendaEvents: decoratedEvents },
        'Agenda events loaded'
    );
});

export const findAgendaEventsByUsers = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const calendarIds = ((req.query.calendarIds as string) || '').split(',').filter(Boolean);

    // I calendari richiesti vengono comunque intersecati con quelli visibili allo scope.
    const agendaEvents = await AgendaEvent.schema(schema).findAll({
        where: { calendarId: { [Op.or]: calendarIds }, ...agendaOperationalScope(req) }
    });

    return sendSuccessResponse(
        res,
        200,
        { agendaEvents: await withInvoiceStatus(schema, agendaEvents, undefined, req.access?.structureId) },
        'Agenda events loaded'
    );
});

/**
 * Looks up the appointments of a given patient. In the former microservice architecture this
 * required an HTTP call to rehablo-patient-registry; in the monolith it's a direct, in-process
 * lookup against the Patients module.
 */
export const findAppointmentsForPatientById = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const patientId = req.query.patientId as string;

    if (!patientId || !UUID_REGEX.test(patientId)) {
        return sendErrorResponse(res, 400, 'Invalid or missing patientId');
    }

    // Il paziente deve rientrare nello scope: altrimenti si rivelerebbe la sua esistenza.
    const patient = await Patient.schema(schema).findOne({
        where: {
            id: patientId,
            ...patientVisibilityWhere(req.access?.structureId ?? null),
            archivedAt: null
        }
    });
    if (!patient) {
        return sendErrorResponse(res, 404, 'Patient not found');
    }

    const agendaEvents = await AgendaEvent.schema(schema).findAll({
        where: {
            [Op.and]: [
                { [Op.or]: [{ patientId }, { patient: { id: patientId } as any }] },
                agendaOperationalScope(req)
            ]
        }
    });

    return sendSuccessResponse(
        res,
        200,
        { agendaEvents: await withInvoiceStatus(schema, agendaEvents, undefined, req.access?.structureId) },
        'Agenda events loaded'
    );
});

export const findAllHolidays = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;

    const agendaEvents = await AgendaEvent.schema(schema).findAll({
        where: {
            [Op.and]: [
                { [Op.or]: [{ title: 'Ferie' }, { title: 'Permesso' }] },
                agendaOperationalScope(req)
            ]
        }
    });

    return sendSuccessResponse(res, 200, { agendaEvents }, 'Holidays loaded');
});

export const saveAgendaEvent = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const payload = { ...req.body.agendaEvent };

    // Il collegamento fiscale e' server-managed dal controller fatture. In particolare,
    // copia/incolla di un appuntamento gia' fatturato non deve duplicarne invoiceId.
    delete payload.invoiceId;
    delete payload.packageReservationStatus;
    removeAttendanceManagedFields(payload);
    removeAppointmentPaymentManagedFields(payload);

    if (payload.status !== undefined) {
        const status = normalizedStatus(payload.status);
        if (!APPOINTMENT_STATUSES.has(status) || status === 'NO_SHOW') {
            return sendErrorResponse(res, 400, 'Stato appuntamento non valido');
        }
        payload.status = status;
    }

    // Chi gestisce solo la propria agenda non può creare eventi nel calendario di altri.
    if (req.access?.scope === 'own') {
        payload.calendarId = req.access.userId;
    }
    // Traccia la struttura in cui si svolge l'appuntamento: senza, lo scope `structure`
    // non potrebbe distinguere le sedi.
    payload.structureId = req.access?.structureId ?? null;

    const agendaEvent = await sequelize.transaction(async transaction => {
        if (await rejectInvalidPatient(res, schema, payload)) return null;
        await lockAgendaPatients(schema, [payload], transaction);
        if (await rejectOperatorOutsideStructure(req, res, payload, transaction)) return null;
        const eventTypeError = await validateAndNormalizeEventType(schema, payload, payload.structureId, true);
        if (eventTypeError) {sendErrorResponse(res, 400, eventTypeError); return null;}
        if (await rejectApprovedTimeOffConflict(res, schema, payload)) return null;
        Object.assign(payload, await snapshotAppointmentPrice(schema, payload, transaction), {appointmentPaymentHistoryKnown: true});
        const packageId = payload.carePackageId ?? null;
        const created = await AgendaEvent.schema(schema).create({...payload, carePackageId: null, carePackageServiceId: null, packageReservationStatus: null}, {transaction});
        if (packageId) {
            const packagePatch = {carePackageId: packageId};
            await syncPackageAssignment(req, created, packagePatch, transaction, {newEvent: true});
            await created.update(packagePatch, {transaction});
        }
        return created;
    });
    if (!agendaEvent) return;

    const patient: any = agendaEvent.get('patient');
    if (patient?.id) {
        // Il consenso si legge dall'anagrafica viva e non dallo snapshot dell'evento: una
        // revoca deve avere effetto sul primo appuntamento successivo, non dal prossimo
        // aggiornamento dei dati.
        const consentRow = await Patient.schema(schema).findByPk(patient.id, {
            attributes: ['emailNotificationsConsent']
        });
        if (shouldSendAppointmentEmail(patient, consentRow?.get('emailNotificationsConsent'))) {
            // Fire-and-forget: un SMTP non configurato/irraggiungibile non deve far fallire la
            // creazione dell'appuntamento (già salvato correttamente a DB), stessa logica usata
            // per signup/forgot-password in email.service.ts.
            sendNewEventMail(agendaEvent.get({ plain: true })).catch((err) => {
                console.error('[saveAgendaEvent] notification email could not be sent:', err);
            });
        }
    }

    return sendSuccessResponse(res, 201, agendaEvent, 'Agenda event created');
});

export const updateAgendaEvent = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const id = req.body.id;
    const event = { ...req.body.event };
    const reopenForReschedule = event.reopenForReschedule === true;
    if (event.reopenForReschedule !== undefined && typeof event.reopenForReschedule !== 'boolean') {
        return sendErrorResponse(res, 400, 'Conferma di riprogrammazione non valida');
    }
    delete event.reopenForReschedule;
    delete event.id;
    delete event.invoiceId;
    delete event.packageReservationStatus;
    removeAttendanceManagedFields(event);
    removeAppointmentPaymentManagedFields(event);

    const current = await AgendaEvent.schema(schema).findOne({
        where: { id, ...agendaOperationalScope(req) }
    });
    if (!current) {
        return sendErrorResponse(res, 404, `Error updating agendaEvent with id=${id}`);
    }
    const linkedInvoiceId = await getLinkedInvoiceId(schema, current.id, current.get('invoiceId') as string | null);
    if (linkedInvoiceId) {
        return sendErrorResponse(
            res,
            409,
            'Appuntamento fatturato: modifica e cambio stato non sono consentiti',
            { invoiceId: linkedInvoiceId }
        );
    }

    if (event.status !== undefined) {
        const status = normalizedStatus(event.status);
        if (!APPOINTMENT_STATUSES.has(status)) {
            return sendErrorResponse(res, 400, 'Stato appuntamento non valido');
        }
        event.status = status;
    }

    if (typeof event.title !== 'string' && event.title !== undefined) {
        event.title = event.title?.title;
    }

    if (req.access?.scope === 'own') {
        event.calendarId = req.access.userId;
    }
    event.structureId = current.get('structureId');

    const eventTypeChanged = Object.prototype.hasOwnProperty.call(event, 'eventTypeId')
        && String(event.eventTypeId ?? '') !== String(current.get('eventTypeId') ?? '');
    const structureChanged = String(event.structureId ?? '') !== String(current.get('structureId') ?? '');
    const eventTypeError = await validateAndNormalizeEventType(
        schema, event, event.structureId, eventTypeChanged || structureChanged
    );
    if (eventTypeError) return sendErrorResponse(res, 400, eventTypeError);

    const candidate = { ...current.get({ plain: true }), ...event };
    if (await rejectInvalidPatient(res, schema, candidate)) return;
    event.patient = candidate.patient;
    event.patientId = candidate.patientId;

    const change = await sequelize.transaction(async transaction => {
        await lockAgendaPatients(schema, [current.get({ plain: true }), candidate], transaction);
        const assignment = await lockOperatorCalendar(candidate, transaction);
        const locked = await AgendaEvent.schema(schema).findOne({
            where: { id, ...agendaOperationalScope(req) }, transaction, lock: transaction.LOCK.UPDATE
        });
        if (!locked) return 'missing';
        if (String(locked.patientId ?? locked.patient?.id ?? '') !== String(current.patientId ?? current.patient?.id ?? '')) {
            sendErrorResponse(res, 409, 'Il paziente della seduta è cambiato: ricarica la posizione');
            return 'rejected';
        }
        const lockedCandidate = {...locked.get({plain: true}), ...event};
        if (lockedCandidate.calendarId !== candidate.calendarId || lockedCandidate.structureId !== candidate.structureId) {
            sendErrorResponse(res, 409, 'L\'assegnazione dell\'appuntamento e\' cambiata: ricarica l\'agenda');
            return 'rejected';
        }
        if (hasAppointmentScheduleChanges(locked.get({plain: true}), event)) {
            if (await rejectOperatorOutsideStructure(req, res, lockedCandidate, transaction, assignment)) return 'rejected';
            if (await rejectApprovedTimeOffConflict(res, schema, lockedCandidate, id)) return 'rejected';
        }
        if (await getLinkedInvoiceId(schema, locked.id, locked.invoiceId)) return 'invoiced';
        if (Number(locked.appointmentPaidAmount) > 0.009 || Number(await InvoicePayment.schema(schema).sum('amount', {
            where: { agendaEventId: id, status: 'POSTED' }, transaction
        })) > 0.009) return 'paid';
        // Recheck the current state under the same row lock used by automatic completion.
        // A future reschedule is an explicit reopening, not a correction of historical attendance.
        const rescheduleError = appointmentRescheduleError(locked.get({plain: true}), event, reopenForReschedule);
        if (rescheduleError) {
            sendErrorResponse(res, 409, rescheduleError);
            return 'rejected';
        }
        if (event.status !== undefined) {
            const status = event.status;
            if (status === 'NO_SHOW' && normalizedStatus(locked.get('status')) !== 'NO_SHOW') {
                sendErrorResponse(res, 409, 'Usa la gestione del mancato arrivo per registrare un no-show');
                return 'rejected';
            }
            if (!reopenForReschedule && shouldOpenAttendanceCorrection(locked.get({plain: true}), status)) {
                event.missedArrivalReportedAt = new Date();
                event.missedArrivalReportedBy = req.access!.userId;
                event.missedArrivalResolvedAt = null;
                event.missedArrivalResolvedBy = null;
                event.missedArrivalResolution = null;
                event.noShowBillingDecision = null;
            }
            // Preserve the existing audit when a report is resolved through the status command.
            if (hasOpenMissedArrival(locked) && (status === 'COMPLETED' || status === 'CANCELLED')) {
                event.missedArrivalResolvedAt = new Date();
                event.missedArrivalResolvedBy = req.access!.userId;
                event.missedArrivalResolution = status;
            }
        }
        const financialContextChanged = ['patientId', 'structureId', 'eventTypeId'].some(field =>
            event[field] !== undefined && String(event[field] ?? '') !== String(locked.get(field as any) ?? '')
        );
        if (financialContextChanged && (locked.appointmentPriceAdjustment || Number(locked.appointmentPaidAmount) > 0
            || await InvoicePayment.schema(schema).count({ where: { agendaEventId: id }, transaction }) > 0)) {
            return 'history';
        }
        if (event.eventTypeId !== undefined && event.eventTypeId !== locked.eventTypeId) {
            Object.assign(event, await snapshotAppointmentPrice(schema, {
                ...locked.get({ plain: true }), ...event,
                __newPriceAgreement: true, appointmentSocialSecurity: null, appointmentExpectedAmount: null, appointmentNetAmount: null, appointmentVatRate: null,
                appointmentOriginalAmount: null
            }, transaction));
            event.appointmentOriginalAmount = null;
        }
        await syncPackageAssignment(req, locked, event, transaction);
        await locked.update(event, { transaction });
        return 'updated';
    });
    if (change === 'rejected') return;
    if (change === 'invoiced') return sendErrorResponse(res, 409, 'Appuntamento fatturato: modifica non consentita');
    if (change === 'paid') return sendErrorResponse(res, 409, 'Annulla tutte le coperture registrate prima di modificare o cambiare lo stato della seduta');
    if (change === 'history') return sendErrorResponse(res, 409, 'Una seduta con storico incassi non può cambiare paziente, sede o prestazione');
    if (change === 'missing') {
        return sendErrorResponse(res, 404, `Error updating agendaEvent with id=${id}`);
    }

    const updated = await AgendaEvent.schema(schema).findByPk(id);
    return sendSuccessResponse(res, 200, updated, 'Agenda event updated');
});

function commaSeparated(value: unknown): string[] {
    return String(value ?? '').split(',').map((item) => item.trim()).filter(Boolean);
}

function validDateBoundary(value: unknown, endOfDay: boolean): Date | null {
    if (!value) return null;
    const text = String(value).trim();
    const agendaBoundary = agendaDateBoundary(text, endOfDay);
    if (agendaBoundary) return agendaBoundary;
    const parsed = moment(text);
    if (!parsed.isValid()) return null;
    return (endOfDay ? parsed.endOf('day') : parsed.startOf('day')).toDate();
}

/** Ricerca paginata indipendente dalla finestra attualmente caricata in agenda. */
export const searchAgendaEvents = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const patientId = String(req.query.patientId ?? '').trim();
    if (patientId && !UUID_REGEX.test(patientId)) {
        return sendErrorResponse(res, 400, 'Invalid patientId');
    }

    const query = normalizeSearchQuery(req.query.query);
    const pagedPatientSearch = req.query.period !== undefined
        || req.query.page !== undefined
        || req.query.size !== undefined;
    if (pagedPatientSearch && !patientId && query.length < 2) {
        return sendErrorResponse(res, 400, 'Inserisci almeno due caratteri oppure seleziona un paziente');
    }

    const calendarIds = commaSeparated(req.query.calendarIds);
    const eventTypeIds = commaSeparated(req.query.eventTypeIds);
    const statuses = commaSeparated(req.query.statuses).map((status) => status.toUpperCase());
    if ([...calendarIds, ...eventTypeIds].some((id) => !UUID_REGEX.test(id))) {
        return sendErrorResponse(res, 400, 'Filtro operatore o prestazione non valido');
    }
    if (statuses.some((status) => !APPOINTMENT_STATUSES.has(status))) {
        return sendErrorResponse(res, 400, 'Filtro stato non valido');
    }

    const period = req.query.period === undefined ? null : String(req.query.period);
    if (period !== null && period !== 'upcoming' && period !== 'history') {
        return sendErrorResponse(res, 400, 'Periodo non valido');
    }
    const from = validDateBoundary(req.query.from, false);
    const to = validDateBoundary(req.query.to, true);
    if ((req.query.from && !from) || (req.query.to && !to) || (from && to && from > to)) {
        return sendErrorResponse(res, 400, 'Intervallo date non valido');
    }

    const pageIndex = boundedInteger(req.query.page, 0, 0, 100000);
    const pageSize = boundedInteger(req.query.size ?? req.query.limit, 20, 1, 50);
    let matchingPatientIds: string[] = patientId ? [patientId] : [];
    if (!patientId && query) {
        const patientConditions: Array<Record<string | symbol, any>> = [
            visibleAgendaPatientWhere(req),
            {archivedAt: null}
        ];
        for (const token of searchTokens(query)) {
            const pattern = `%${token}%`;
            patientConditions.push({
                [Op.or]: [
                    sequelizeWhere(fn('LOWER', col('name')), Op.like, pattern),
                    sequelizeWhere(fn('LOWER', col('surname')), Op.like, pattern),
                    sequelizeWhere(fn('LOWER', col('fiscalCode')), Op.like, pattern),
                    sequelizeWhere(fn('LOWER', cast(col('emails'), 'text')), Op.like, pattern),
                    sequelizeWhere(fn('LOWER', cast(col('phoneNumbers'), 'text')), Op.like, pattern)
                ]
            });
        }
        const matchingPatients = await Patient.schema(schema).findAll({
            where: {[Op.and]: patientConditions},
            attributes: ['id'],
            limit: 50
        });
        matchingPatientIds = matchingPatients.map((patient) => patient.id);
    } else if (patientId) {
        const patient = await Patient.schema(schema).findOne({
            where: {id: patientId, archivedAt: null, ...visibleAgendaPatientWhere(req)},
            attributes: ['id']
        });
        if (!patient) return sendErrorResponse(res, 404, 'Paziente non trovato');
    }

    if (pagedPatientSearch && !matchingPatientIds.length) {
        return sendSuccessResponse(res, 200, {
            contents: [],
            agendaEvents: [],
            pagination: {pageIndex, pageSize, totalItems: 0, totalPages: 0}
        }, 'Agenda events searched');
    }

    const conditions: Array<Record<string | symbol, any>> = [agendaOperationalScope(req)];
    if (patientId || pagedPatientSearch) {
        conditions.push({
            [Op.or]: [
                {patientId: {[Op.in]: matchingPatientIds}},
                ...matchingPatientIds.map((id) => ({patient: {id} as any}))
            ]
        });
    }
    if (calendarIds.length) conditions.push({calendarId: {[Op.in]: calendarIds}});
    if (eventTypeIds.length) conditions.push({eventTypeId: {[Op.in]: eventTypeIds}});
    if (statuses.length) conditions.push({status: {[Op.in]: statuses}});

    const rows = await AgendaEvent.schema(schema).findAll({
        where: {[Op.and]: conditions},
        order: [['start', pagedPatientSearch ? 'ASC' : 'DESC']],
        ...(!pagedPatientSearch && !patientId && !query ? {limit: 250} : {})
    });
    const decorated = await withInvoiceStatus(schema, rows, undefined, req.access?.structureId);
    const recurringIds = rows
        .filter((row) => !!String(row.get('recurrence') ?? '').trim())
        .map((row) => row.id);
    const exceptions = recurringIds.length
        ? await AgendaEventException.schema(schema).findAll({where: {eventId: {[Op.in]: recurringIds}}})
        : [];
    const now = new Date();
    const queryTokens = query ? query.split(' ') : [];
    const matches = expandAgendaSearchOccurrences(
        decorated,
        exceptions.map((exception) => exception.get({plain: true})),
        from,
        to
    ).filter((event) => {
        const end = new Date(event.end ?? event.start);
        if (Number.isNaN(end.getTime())) return false;
        if (period === 'upcoming' && end < now) return false;
        if (period === 'history' && end >= now) return false;
        if (!pagedPatientSearch && queryTokens.length) {
            const patient = event.patient ?? {};
            const start = event.start ? new Date(event.start) : null;
            const date = start && Number.isFinite(start.getTime())
                ? start.toLocaleDateString('it-IT', {timeZone: 'Europe/Rome'})
                : '';
            const haystack = normalizeSearchQuery([
                event.title,
                date,
                patient.name,
                patient.surname,
                patient.fiscalCode,
                JSON.stringify(patient.emails ?? []),
                JSON.stringify(patient.phoneNumbers ?? [])
            ].filter(Boolean).join(' '));
            return queryTokens.every((token) => haystack.includes(token));
        }
        return true;
    }).sort((left, right) => {
        const difference = new Date(left.start).getTime() - new Date(right.start).getTime();
        return period === 'upcoming' ? difference : -difference;
    });
    const totalItems = matches.length;
    const totalPages = totalItems ? Math.ceil(totalItems / pageSize) : 0;
    const contents = matches.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize);

    return sendSuccessResponse(res, 200, {
        contents,
        // Contratto mantenuto per l'autocomplete appuntamenti di Note e promemoria.
        agendaEvents: contents,
        pagination: {pageIndex, pageSize, totalItems, totalPages}
    }, 'Agenda events searched');
});

/**
 * Riassegna in blocco gli appuntamenti futuri rimasti sul calendario di un operatore
 * disattivato. Ogni elemento porta il proprio replacementUserId: la UI puo' quindi
 * assegnare un unico operatore a tutti oppure suddividere liberamente la selezione.
 */
export const reassignDeferredOperatorEvents = asyncHandler(async (req: Request, res: Response) => {
    const rawAssignments = req.body?.assignments;
    if (!Array.isArray(rawAssignments) || rawAssignments.length === 0 || rawAssignments.length > 500) {
        return sendErrorResponse(res, 400, 'Seleziona da 1 a 500 appuntamenti da riassegnare');
    }

    const assignments: DeferredOperatorAssignment[] = [];
    const uniqueTargets = new Set<string>();
    for (const raw of rawAssignments) {
        const eventId = typeof raw?.eventId === 'string' ? raw.eventId.trim() : '';
        const replacementUserId = typeof raw?.replacementUserId === 'string'
            ? raw.replacementUserId.trim()
            : '';
        const occurrenceStart = raw?.occurrenceStart == null
            ? null
            : String(raw.occurrenceStart);
        if (!UUID_REGEX.test(eventId) || !UUID_REGEX.test(replacementUserId)) {
            return sendErrorResponse(res, 400, 'Appuntamento o nuovo operatore non validi');
        }
        if (occurrenceStart && Number.isNaN(Date.parse(occurrenceStart))) {
            return sendErrorResponse(res, 400, 'Occorrenza ricorrente non valida');
        }

        const targetKey = `${eventId}:${occurrenceStart ?? ''}`;
        if (uniqueTargets.has(targetKey)) {
            return sendErrorResponse(res, 400, 'La selezione contiene appuntamenti duplicati');
        }
        uniqueTargets.add(targetKey);
        assignments.push({ eventId, occurrenceStart, replacementUserId });
    }

    try {
        const result = await sequelize.transaction((transaction) =>
            reassignDeferredOperatorAppointments(
                getCurrentTenantId(req),
                req.tenantSchema!,
                assignments,
                agendaOperationalScope(req),
                transaction
            )
        );
        return sendSuccessResponse(
            res,
            200,
            result,
            result.reassignedAppointments === 1
                ? 'Appuntamento riassegnato'
                : `${result.reassignedAppointments} appuntamenti riassegnati`
        );
    } catch (error) {
        if (error instanceof InvalidDeferredOperatorReassignmentError) {
            return sendErrorResponse(res, 409, error.message);
        }
        throw error;
    }
});

export const updateAppointmentPayment = updateAppointmentPaymentCompatibility;

/**
 * Apre un alert condiviso quando un appuntamento e' ancora confermato 15 minuti dopo l'inizio.
 * Non cambiamo automaticamente lo stato: potrebbe essere una seduta iniziata ma non ancora chiusa.
 */
export const reportMissedArrival = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const id = req.params.agendaEventId;
    if (!UUID_REGEX.test(id)) {
        return sendErrorResponse(res, 400, 'Appuntamento non valido');
    }

    return withLockedAttendanceEvent(req, res, id, 'Mancato arrivo segnalato', async (event, transaction) => {
        if (!event) {
            return sendErrorResponse(res, 404, 'Appuntamento non trovato o non accessibile');
        }
        const reportError = missedArrivalReportError(event);
        if (reportError) return sendErrorResponse(res, reportError.statusCode, reportError.message, reportError.data);
        const linkedInvoiceId = await getLinkedInvoiceId(schema, event.id, event.get('invoiceId') as string | null);
        if (linkedInvoiceId) {
            return sendErrorResponse(res, 409, 'Appuntamento fatturato: segnalazione non consentita', { invoiceId: linkedInvoiceId });
        }

        if (!hasOpenMissedArrival(event)) {
            await event.update({
                missedArrivalReportedAt: new Date(),
                missedArrivalReportedBy: req.access!.userId,
                missedArrivalResolvedAt: null,
                missedArrivalResolvedBy: null,
                missedArrivalResolution: null,
                noShowBillingDecision: null
            }, { transaction });
        }
        return event;
    });
});

/** Completa la seduta soltanto se e' terminata ed e' ancora priva di azioni esplicite. */
export const completeAppointmentIfUntouched = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const id = req.params.agendaEventId;
    if (!UUID_REGEX.test(id)) {
        return sendErrorResponse(res, 400, 'Appuntamento non valido');
    }

    return withLockedAttendanceEvent(req, res, id, 'Stato appuntamento verificato', async (event, transaction) => {
        if (!event) {
            return sendErrorResponse(res, 404, 'Appuntamento non trovato o non accessibile');
        }

        await completeLockedUntouchedAppointment(schema, event, transaction, {actorId: req.access!.userId});
        return event;
    });
});

/** Chiude l'alert dopo il contatto e applica l'esito scelto dall'operatore. */
export const resolveMissedArrival = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const id = req.params.agendaEventId;
    const resolution = normalizedStatus(req.body.resolution);
    if (req.body.reportIfMissing !== undefined && typeof req.body.reportIfMissing !== 'boolean') {
        return sendErrorResponse(res, 400, 'Modalità di verifica arrivo non valida');
    }
    const reportIfMissing = req.body.reportIfMissing === true;
    if (!UUID_REGEX.test(id)) {
        return sendErrorResponse(res, 400, 'Appuntamento non valido');
    }
    if (!MISSED_ARRIVAL_RESOLUTIONS.has(resolution)) {
        return sendErrorResponse(res, 400, 'Esito del contatto non valido');
    }

    return withLockedAttendanceEvent(req, res, id, 'Segnalazione di mancato arrivo chiusa', async (event, transaction) => {
        if (!event) {
            return sendErrorResponse(res, 404, 'Appuntamento non trovato o non accessibile');
        }
        const linkedInvoiceId = await getLinkedInvoiceId(schema, event.id, event.get('invoiceId') as string | null);
        if (linkedInvoiceId) {
            return sendErrorResponse(res, 409, 'Appuntamento fatturato: esito non modificabile', { invoiceId: linkedInvoiceId });
        }
        const reportOpen = hasOpenMissedArrival(event);
        if (!reportOpen) {
            if (!reportIfMissing) return sendErrorResponse(res, 409, 'Non esiste una segnalazione di mancato arrivo aperta');
            const reportError = missedArrivalReportError(event);
            if (reportError) return sendErrorResponse(res, reportError.statusCode, reportError.message, reportError.data);
        }
        if (Number(event.appointmentPaidAmount) > 0.009) return sendErrorResponse(res, 409, 'La seduta ha coperture registrate: correggile prima di cambiare l’esito');

        let noShowBillingDecision: string | null = null;
        if (resolution === 'NO_SHOW') {
            noShowBillingDecision = normalizedStatus(req.body.noShowBillingDecision || 'PENDING');
            if (noShowBillingDecision === 'WAIVED' && !canAccessAppointmentFinance(req, event.get({plain: true}), 'appointment_pricing', 'update')) {
                return sendErrorResponse(res, 403, 'Non puoi modificare la decisione economica della seduta');
            }
            if (!NO_SHOW_BILLING_DECISIONS.has(noShowBillingDecision)) {
                return sendErrorResponse(res, 400, 'Decisione di addebito no-show non valida');
            }
        }
        const status = resolution === 'ARRIVING' ? 'CONFIRMED' : resolution;
        const resolvedAt = new Date();
        const attendancePatch = {
            status,
            // Opening and resolving are one explicit action, never an intermediate alert write.
            ...(!reportOpen ? {missedArrivalReportedAt: resolvedAt, missedArrivalReportedBy: req.access!.userId} : {}),
            missedArrivalResolvedAt: resolvedAt,
            missedArrivalResolvedBy: req.access!.userId,
            missedArrivalResolution: resolution,
            noShowBillingDecision
        };
        await syncPackageAssignment(req, event, attendancePatch, transaction);
        await event.update(attendancePatch, { transaction });

        return event;
    });
});

/** Permette di cambiare la sola decisione economica senza alterare lo stato NO_SHOW. */
export const updateNoShowBillingDecision = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const id = req.params.agendaEventId;
    const decision = normalizedStatus(req.body.decision);
    if (!UUID_REGEX.test(id)) {
        return sendErrorResponse(res, 400, 'Appuntamento non valido');
    }
    if (!NO_SHOW_BILLING_DECISIONS.has(decision)) {
        return sendErrorResponse(res, 400, 'Decisione di addebito no-show non valida');
    }

    return withLockedAttendanceEvent(req, res, id, 'Decisione economica aggiornata', async (event, transaction) => {
        if (!event) {
            return sendErrorResponse(res, 404, 'Appuntamento non trovato o non accessibile');
        }
        if (normalizedStatus(event.get('status')) !== 'NO_SHOW') {
            return sendErrorResponse(res, 409, 'La decisione economica è disponibile solo per i no-show');
        }
        const linkedInvoiceId = await getLinkedInvoiceId(schema, event.id, event.get('invoiceId') as string | null);
        if (linkedInvoiceId) {
            return sendErrorResponse(res, 409, 'Il no-show è già stato fatturato', { invoiceId: linkedInvoiceId });
        }

        await event.update({ noShowBillingDecision: decision }, { transaction });
        return event;
    });
});

export const deleteAgendaEvent = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const id = req.query.id as string;

    const result = await sequelize.transaction(async transaction => {
        const snapshot = await AgendaEvent.schema(schema).findOne({ where: { id, ...agendaOperationalScope(req) }, transaction });
        if (!snapshot) return 'missing';
        await lockAgendaPatients(schema, [snapshot.get({ plain: true })], transaction);
        const current = await AgendaEvent.schema(schema).findOne({
            where: { id, ...agendaOperationalScope(req) }, transaction, lock: transaction.LOCK.UPDATE
        });
        if (!current) return 'missing';
        if (String(current.patientId ?? current.patient?.id ?? '') !== String(snapshot.patientId ?? snapshot.patient?.id ?? '')) {
            throw Object.assign(new Error('Il paziente della seduta è cambiato: ricarica la posizione'), { statusCode: 409 });
        }
        if (await getLinkedInvoiceId(schema, current.id, current.invoiceId)) return 'invoiced';
        if (Number(current.appointmentPaidAmount) > 0
            || await InvoicePayment.schema(schema).count({ where: { agendaEventId: id }, transaction }) > 0) return 'history';
        if (current.packageReservationStatus === 'CONSUMED'
            || await PackageConsumption.schema(schema).count({where: {agendaEventId: id}, transaction}) > 0) return 'package-history';
        if (current.carePackageId) {
            const release = {status: 'CANCELLED'};
            await syncPackageAssignment(req, current, release, transaction);
            await current.update(release, {transaction});
        }
        await current.destroy({ transaction });
        return 'deleted';
    });
    if (result === 'missing') return sendErrorResponse(res, 404, 'Appuntamento non trovato');
    if (result === 'invoiced') return sendErrorResponse(res, 409, 'Appuntamento fatturato: eliminazione non consentita');
    if (result === 'history') return sendErrorResponse(res, 409, 'Una seduta con storico incassi non può essere eliminata');
    if (result === 'package-history') return sendErrorResponse(res, 409, 'Una seduta con storico di utilizzo del pacchetto non può essere eliminata: puoi correggerne l’esito in agenda.');
    return sendSuccessResponse(res, 200, { removed: 1 }, 'Evento eliminato correttamente');
});

export const getAllEventExceptions = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const events = await AgendaEvent.schema(schema).findAll({where: agendaOperationalScope(req), attributes: ['id']});
    const exceptions = events.length
        ? await AgendaEventException.schema(schema).findAll({where: {eventId: {[Op.in]: events.map(event => event.id)}}})
        : [];
    return sendSuccessResponse(res, 200, exceptions, 'Event exceptions loaded');
});

function parseRecurrenceRules(recurrence: string): Record<string, string> {
    const rules: Record<string, string> = {};
    recurrence.split(';').forEach((rule) => {
        const [key, value] = rule.split('=');
        rules[key] = value;
    });
    return rules;
}

function stringifyRecurrenceRules(rules: Record<string, string>): string {
    return Object.entries(rules)
        .map(([key, value]) => `${key}=${value}`)
        .join(';');
}

export const updateRecurringEvent = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const { event: requestedEvent, originalEvent: requestedOriginalEvent, mode } = req.body;
    const event = { ...requestedEvent };
    delete event.packageReservationStatus;
    if (event.carePackageId && mode !== 'single') return sendErrorResponse(res, 422, 'Il pacchetto può essere assegnato solo a una singola occorrenza separata dalla serie.');
    delete event.invoiceId;
    removeAttendanceManagedFields(event);
    removeAppointmentPaymentManagedFields(event);
    if (event.status !== undefined) {
        const status = normalizedStatus(event.status);
        if (!APPOINTMENT_STATUSES.has(status) || status === 'NO_SHOW') {
            return sendErrorResponse(res, 400, 'Stato appuntamento non valido');
        }
        event.status = status;
    }

    const preview = await AgendaEvent.schema(schema).findOne({
        where: {id: event.recurringEventId, ...agendaOperationalScope(req)}
    });
    if (!preview) return sendErrorResponse(res, 404, 'Recurring event not found');
    const planned = {...preview.get({plain: true}), ...event};
    planned.structureId = preview.get('structureId');
    if (req.access?.scope === 'own') planned.calendarId = req.access.userId;
    const savedMode = await sequelize.transaction(async transaction => {
        await lockAgendaPatients(schema, [preview.get({ plain: true }), planned], transaction);
        const assignment = await lockOperatorCalendar(planned, transaction);
        const recurringEvent = await AgendaEvent.schema(schema).findOne({
            where: {id: event.recurringEventId, ...agendaOperationalScope(req)},
            transaction, lock: transaction.LOCK.UPDATE
        });
        if (!recurringEvent) {
            return sendErrorResponse(res, 404, 'Recurring event not found');
        }
        if (String(recurringEvent.patientId ?? recurringEvent.patient?.id ?? '') !== String(preview.patientId ?? preview.patient?.id ?? '')) {
            throw Object.assign(new Error('Il paziente della serie è cambiato: ricarica la posizione'), { statusCode: 409 });
        }
        if (!recurringEvent.recurrence) return sendErrorResponse(res, 409, 'Il record non è una serie ricorrente');
        if (await getLinkedInvoiceId(schema, recurringEvent.id, recurringEvent.invoiceId)
            || Number(recurringEvent.appointmentPaidAmount) > 0
            || await InvoicePayment.schema(schema).count({ where: { agendaEventId: recurringEvent.id }, transaction }) > 0) {
            return sendErrorResponse(res, 409, 'Serie fatturata: modifica non consentita');
        }

        // The client sends a rendered occurrence, whose end is not the series end.
        // Resolve its original schedule from the persisted series and exceptions before
        // deciding whether this edit creates/reassigns an appointment or only changes metadata.
        const series = recurringEvent.get({ plain: true });
        const sourceStart = new Date(requestedOriginalEvent?.start ?? series.start);
        const durationMinutes = Number(series.duration);
        if (!Number.isFinite(sourceStart.getTime()) || !Number.isFinite(durationMinutes) || durationMinutes <= 0) {
            return sendErrorResponse(res, 400, 'Occorrenza ricorrente non valida');
        }
        const exceptions = await AgendaEventException.schema(schema).findAll({where: {eventId: recurringEvent.id}, transaction, lock: transaction.LOCK.UPDATE});
        const exceptionDates = exceptions.map(row => new Date(row.exdate!)).filter(date => Number.isFinite(date.getTime()));
        const sourceBoundary = recurrenceBoundary(series, exceptionDates, sourceStart);
        if (!sourceBoundary || sourceBoundary.nextStart.getTime() !== sourceStart.getTime()) {
            return sendErrorResponse(res, 409, 'L\'occorrenza ricorrente selezionata non e\' piu\' disponibile');
        }
        const originalEvent = {...series, recurrence: recurringEvent.recurrence, recurringEventId: recurringEvent.id,
            start: sourceBoundary.nextStart.toISOString()};
        const occurrence = {...series, start: originalEvent.start,
            end: new Date(sourceStart.getTime() + durationMinutes * 60_000).toISOString()};
        const recurringCandidate = {...occurrence, ...event};
        recurringCandidate.structureId = recurringEvent.get('structureId');
        const eventTypeChanged = String(recurringCandidate.eventTypeId ?? '')
            !== String(recurringEvent.get('eventTypeId') ?? '');
        const structureChanged = String(recurringCandidate.structureId ?? '')
            !== String(recurringEvent.get('structureId') ?? '');
        const eventTypeError = await validateAndNormalizeEventType(
            schema, event, recurringCandidate.structureId, eventTypeChanged || structureChanged
        );
        if (eventTypeError) return sendErrorResponse(res, 400, eventTypeError);
        if (req.access?.scope === 'own') recurringCandidate.calendarId = req.access.userId;
        if (recurringCandidate.calendarId !== planned.calendarId || recurringCandidate.structureId !== planned.structureId) {
            return sendErrorResponse(res, 409, 'L\'assegnazione della serie e\' cambiata: ricarica l\'agenda');
        }
        const datesMatch = (left: unknown, right: unknown) => {
            const leftTime = Date.parse(String(left)), rightTime = Date.parse(String(right));
            return Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime === rightTime;
        };
        const scheduleChanged = ['calendarId', 'structureId', 'allDay', 'duration'].some(field =>
            String(recurringCandidate[field] ?? null) !== String(occurrence[field] ?? null))
            || !datesMatch(recurringCandidate.start, occurrence.start)
            || (mode !== 'single' && (
                String(recurringCandidate.recurrence ?? '') !== String(series.recurrence ?? '')
                || (!datesMatch(recurringCandidate.end, occurrence.end) && !datesMatch(recurringCandidate.end, series.end))
            ));
        if (scheduleChanged && await rejectOperatorOutsideStructure(req, res, recurringCandidate, transaction, assignment)) return;
        // Metadata updates retain the existing schedule, including the real series limits.
        // Splitting an existing occurrence/series for a note does not require receiving new appointments.
        if (!scheduleChanged) {
            event.start = mode === 'all' ? series.start : occurrence.start;
            event.end = mode === 'single' ? occurrence.end : series.end;
            event.duration = series.duration;
            event.recurrence = series.recurrence;
        }
        event.recurringEventId = recurringEvent.id;
        if (await rejectInvalidPatient(res, schema, recurringCandidate)) return;
        event.structureId = recurringCandidate.structureId;
        event.calendarId = recurringCandidate.calendarId;
        event.patient = recurringCandidate.patient;
        event.patientId = recurringCandidate.patientId;

        if (mode === 'single') {
            const { range, recurringEventId, ...newEvent } = {...series, ...event};
            removeAttendanceManagedFields(newEvent);
            removeAppointmentPaymentManagedFields(newEvent);
            newEvent.id = undefined;
            delete newEvent.createdAt;
            delete newEvent.updatedAt;
            newEvent.end = moment(newEvent.start).add(newEvent.duration, 'minutes').toISOString();
            newEvent.duration = null;
            newEvent.recurrence = null;

            if (await rejectApprovedTimeOffConflict(res, schema, newEvent)) return;

            Object.assign(newEvent, await snapshotAppointmentPrice(schema, newEvent, transaction), { appointmentPaymentHistoryKnown: true });
            const requestedPackage = newEvent.carePackageId;
            const created = await AgendaEvent.schema(schema).create({...newEvent, carePackageId: null, carePackageServiceId: null, packageReservationStatus: null}, {transaction});
            if (requestedPackage) {
                const packagePatch = {carePackageId: requestedPackage};
                await syncPackageAssignment(req, created, packagePatch, transaction, {newEvent: true});
                await created.update(packagePatch, {transaction});
            }
            await AgendaEventException.schema(schema).create({
                eventId: originalEvent.recurringEventId,
                exdate: moment(originalEvent.start).toISOString()
            }, {transaction});

            return 'single';
        }

        if (mode === 'future') {
            if (await rejectApprovedTimeOffConflict(res, schema, event, recurringEvent.id)) return;

            const eventFound: any = recurringEvent.get({ plain: true });
            eventFound.end = moment(originalEvent.start).subtract(1, 'day').endOf('day').toISOString();

            const parsedRules = parseRecurrenceRules(originalEvent.recurrence);
            parsedRules['UNTIL'] = moment(eventFound.end).utc().format('YYYYMMDD[T]HHmmss[Z]');
            eventFound.recurrence = stringifyRecurrenceRules(parsedRules);

            await AgendaEvent.schema(schema).update(eventFound, { where: { id: originalEvent.recurringEventId }, transaction });

            const { recurringEventId, ...newEvent } = {...series, ...event};
            removeAttendanceManagedFields(newEvent);
            removeAppointmentPaymentManagedFields(newEvent);
            newEvent.id = undefined;
            delete newEvent.createdAt;
            delete newEvent.updatedAt;
            Object.assign(newEvent, await snapshotAppointmentPrice(schema, newEvent, transaction), { appointmentPaymentHistoryKnown: true });
            await AgendaEvent.schema(schema).create(newEvent, {transaction});

            return 'future';
        }

        if (mode === 'all') {
            const candidate = { ...recurringEvent.get({ plain: true }), ...event };
            if (await rejectApprovedTimeOffConflict(res, schema, candidate, recurringEvent.id)) return;

            const { id, recurringEventId, range, ...updateAll } = event;
            await AgendaEvent.schema(schema).update(updateAll, { where: { id: event.recurringEventId }, transaction });
            return 'all';
        }

        sendErrorResponse(res, 400, 'Unsupported recurrence update mode');
    });
    if (savedMode === 'single' || savedMode === 'future' || savedMode === 'all') {
        return sendSuccessResponse(res, 201, true, 'Recurring event updated (' + savedMode + ')');
    }
});

export const deleteRecurringEvent = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const event = JSON.parse((req.query.event as string) ?? '{}');
    const mode = req.query.mode as string;

    // Gate di accesso valido per tutti i mode: anche la cancellazione di una singola
    // occorrenza (che crea solo un'eccezione) deve agire su una serie visibile.
    const snapshot = await AgendaEvent.schema(schema).findOne({
        where: { id: event.recurringEventId, ...agendaOperationalScope(req) }
    });
    if (!snapshot) {
        return sendErrorResponse(res, 404, 'Recurring event not found');
    }
    return sequelize.transaction(async transaction => {
        await lockAgendaPatients(schema, [snapshot.get({plain: true})], transaction);
        const series = await AgendaEvent.schema(schema).findOne({
            where: {id: event.recurringEventId, ...agendaOperationalScope(req)}, transaction, lock: transaction.LOCK.UPDATE
        });
        if (!series) return sendErrorResponse(res, 404, 'Recurring event not found');
        if (String(series.patientId ?? series.patient?.id ?? '') !== String(snapshot.patientId ?? snapshot.patient?.id ?? '')) {
            throw Object.assign(new Error('Il paziente della serie è cambiato: ricarica la posizione'), {statusCode: 409});
        }
        if (!series.recurrence) return sendErrorResponse(res, 409, 'Il record non è una serie ricorrente');
        if (await getLinkedInvoiceId(schema, series.id, series.invoiceId)
            || Number(series.appointmentPaidAmount) > 0
            || await InvoicePayment.schema(schema).count({ where: { agendaEventId: series.id }, transaction }) > 0) {
            return sendErrorResponse(res, 409, 'Serie fatturata: eliminazione non consentita');
        }

        if (mode === 'single') {
            await AgendaEventException.schema(schema).create({
                eventId: event.recurringEventId,
                exdate: moment(event.start).toISOString()
            }, {transaction});
            return sendSuccessResponse(res, 201, true, 'Recurring event deleted (single)');
        }

        if (mode === 'future') {
            const eventFound: any = series.get({ plain: true });
            eventFound.end = moment(event.start).subtract(1, 'day').endOf('day').toISOString();

            const parsedRules = parseRecurrenceRules(eventFound.recurrence);
            parsedRules['UNTIL'] = moment(event.end).utc().format('YYYYMMDD[T]HHmmss[Z]');
            eventFound.recurrence = stringifyRecurrenceRules(parsedRules);

            await AgendaEvent.schema(schema).update(eventFound, { where: { id: event.recurringEventId }, transaction });
            return sendSuccessResponse(res, 201, true, 'Recurring event deleted (future)');
        }

        if (mode === 'all') {
            await AgendaEvent.schema(schema).destroy({ where: { id: event.recurringEventId }, transaction });
            return sendSuccessResponse(res, 201, true, 'Recurring event deleted (all)');
        }

        return sendErrorResponse(res, 400, 'Unsupported recurrence delete mode');
    });
});

export default {
    saveAgendaEvent,
    findAllAgendaEvents,
    reassignDeferredOperatorEvents,
    findAgendaEventsByUsers,
    findAppointmentsForPatientById,
    searchAgendaEvents,
    updateAgendaEvent,
    updateAppointmentPayment,
    completeAppointmentIfUntouched,
    reportMissedArrival,
    resolveMissedArrival,
    updateNoShowBillingDecision,
    deleteAgendaEvent,
    getAllEventExceptions,
    updateRecurringEvent,
    deleteRecurringEvent,
    eventDashboardWithFilter,
    findAllHolidays
};
