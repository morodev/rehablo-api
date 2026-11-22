import {invoiceAccessWhere, invoicePatientWhere} from '../services/invoiceAccess.service.js';
import {patientVisibilityWhere, patientVisibleInStructure} from '../../patients/utils/patientVisibility.js';
import {agendaOperationalScope} from '../../agenda/services/agendaOperationalScope.js';
import {ContributionPolicy, contributionPolicy, SocialSecurityPricingMode} from '../utils/socialSecurity.js';
import { Request, Response } from 'express';
import { Op, fn, col, where as sequelizeWhere } from 'sequelize';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import { sendErrorResponse, sendSuccessResponse } from '../../../utils/response.js';
import { getGrantedPermissions, getSelectedStructureId, getUserId } from '../../../middleware/rbac.js';
import {resolveGrantedScope} from '../../auth/rbac/permissions.js';
import { sequelize } from '../../../config/database.js';
import Invoice from '../models/invoice.model.js';
import InvoiceProduct from '../models/invoiceProduct.model.js';
import InvoiceService from '../models/invoiceService.model.js';
import InvoicePayment from '../models/invoicePayment.model.js';
import Product from '../../products-services/models/product.model.js';
import Service from '../../products-services/models/service.model.js';
import ProductStructure from '../../products-services/models/productStructure.model.js';
import ServiceStructure from '../../products-services/models/serviceStructure.model.js';
import { availabilityWhere } from '../../products-services/services/structureAvailability.service.js';
import Patient from '../../patients/models/patient.model.js';
import Tenant from '../../auth/models/tenant.model.js';
import AgendaEvent from '../../agenda/models/agendaEvent.model.js';
import EventType from '../../agenda/models/eventType.model.js';
import { User } from '../../auth/models/index.js';
import InvoiceAgendaEvent from '../models/invoiceAgendaEvent.model.js';
import { getInvoiceAgendaLinksByEventIds } from '../services/invoiceAgendaEvent.service.js';
import { evalTotals, EvalTotalsResult, toPersistedTotals } from '../utils/evalTotals.js';
import { applyAppointmentPriceSnapshot } from '../utils/appointmentInvoicePrice.js';
import {manualAppointmentInvoiceLine, parseManualAppointmentService} from '../utils/manualAppointmentInvoice.js';
import { normalizeSearchQuery } from '../../../utils/search.js';
import { buildIssuerSnapshot, getMissingIssuerFields } from '../utils/issuer.js';
import { buildRecipientSnapshot } from '../utils/recipient.js';
import { InvoiceIssuerSnapshot, InvoiceRecipientSnapshot } from '../models/invoice.model.js';
import { getStsFiscalSettings, invoiceStsCodeForSave } from '../utils/stsExpenseType.js';
import { buildFiscalNotes, FiscalProfile, isStampDutyDue, resolveFiscalProfile } from '../utils/fiscalRegime.js';
import { buildSistemaTSRecord, generateSistemaTSXml, SistemaTSRecord } from '../utils/sistemaTS.js';
import { InvoiceLineLike, invoiceRoutingLines } from '../utils/invoiceFatturaPa.js';
import { buildSdiPayloadFromInvoice } from '../../administration/services/fiscalPayload.js';
import { resolveFiscalRouting } from '../../administration/services/fiscalRouting.service.js';
import { invoiceEmissionMonth, invoicePaymentMonth, parseInvoiceMonthFilter, invoiceListOrder } from '../utils/invoiceFilters.js';
import { decorateInvoicesWithPayments, syncInvoicePaymentStatus } from '../services/payment.service.js';
import { appointmentPricesByEvent, ensureAppointmentPaymentHistory, isValidPaymentDate, linkAppointmentPayments } from '../services/appointmentPayment.service.js';
import { assertPatientSettlementAllocations, lockPatientSettlement } from '../../patients/services/patientSettlementPolicy.service.js';
import {isFinancialCarePackage, packageToday, scopedReadableCarePackage} from '../../administration/services/carePackage.service.js';
import {quotePackageFinancialSnapshot} from '../../administration/services/quotePackageFinance.js';
import {quotePackageInvoiceLines} from '../utils/quotePackageInvoice.js';
import {treasuryError, nullableTreasuryUuid, validateTreasuryMethod} from '../../administration/services/treasuryValidation.service.js';
import {assertTreasuryClassificationChoice} from '../../administration/services/treasuryAutomation.service.js';
import {beginFinancialOperation, financialOperationKey} from '../../administration/services/financialOperation.service.js';
import {InvoicePaymentCreateOptions} from '../../administration/services/invoicePaymentTreasury.service.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * NOTA SULL'INTEGRITÀ REFERENZIALE: in questa architettura multi-tenant, `Invoice`/`InvoiceProduct`/
 * `InvoiceService`/`Product`/`Service` vivono in uno schema Postgres dinamico per-tenant, sincronizzato
 * via `.schema(schema).sync({ alter: true })` in `ensureTenantSchema()`. Le associazioni tra questi
 * modelli sono dichiarate UNA SOLA VOLTA a boot in `../models/index.ts` (vedi `getScopedModels` sotto),
 * non a livello di `sync`: di conseguenza NON esistono vincoli FK reali a livello database su queste
 * tabelle. L'integrità referenziale (id prodotto/servizio esistente, pulizia righe orfane alla
 * cancellazione, ecc.) è garantita qui a livello applicativo (vedi `resolveCatalogLines`, `deleteInvoice`).
 */

/**
 * Builds tenant-scoped model variants for querying (`.schema(schema)` on each model).
 *
 * NOTA: le associazioni Invoice -> InvoiceProduct/InvoiceService NON vengono (ri)dichiarate qui:
 * sono registrate UNA SOLA VOLTA a boot in `../models/index.ts` (`registerInvoiceAssociations`,
 * chiamata da `registerTenantModels()`), esattamente come per gli altri moduli tenant-scoped
 * (vedi `registerEvaluationAssociations`, `registerProductsServicesAssociations`). Ridichiarare
 * l'associazione ad ogni richiesta (come faceva questa funzione in precedenza) causa l'errore
 * Sequelize "You have used the alias X in two separate associations..." dalla seconda richiesta
 * in poi, perché `Model.schema()` crea un clone che eredita (senza copiarla) la stessa mappa
 * `associations` del modello base, condivisa da tutte le richieste/tenant nel processo.
 *
 * L'associazione è `hasMany` verso `InvoiceProduct`/`InvoiceService` (non `belongsToMany` verso il
 * catalogo Product/Service): il frontend si aspetta che `invoice.products`/`invoice.services` siano
 * DIRETTAMENTE le righe snapshot della tabella ponte (`ProductId`/`ServiceId`, `productName`/
 * `serviceName`, `productPrice`/`servicePrice`, `productVat`/`serviceVat`, `quantity`, ecc.).
 */
function getScopedModels(schema: string) {
    const InvoiceScoped = Invoice.schema(schema);
    const ProductScoped = Product.schema(schema);
    const ServiceScoped = Service.schema(schema);
    const InvoiceProductScoped = InvoiceProduct.schema(schema);
    const InvoiceServiceScoped = InvoiceService.schema(schema);
    const InvoicePaymentScoped = InvoicePayment.schema(schema);
    const InvoiceAgendaEventScoped = InvoiceAgendaEvent.schema(schema);


    return {
        InvoiceScoped,
        ProductScoped,
        ServiceScoped,
        InvoiceProductScoped,
        InvoiceServiceScoped,
        InvoicePaymentScoped,
        InvoiceAgendaEventScoped
    };
}

async function unavailableCatalogId(
    schema: string,
    ids: string[],
    catalogModel: any,
    mappingModel: any,
    foreignKey: string,
    structureId: string | null
): Promise<string | null> {
    const uniqueIds = [...new Set(ids.filter(Boolean))];
    if (uniqueIds.length === 0) return null;
    const scope = await availabilityWhere(mappingModel, schema, foreignKey, structureId);
    const rows = await catalogModel.findAll({
        where: {[Op.and]: [{id: {[Op.in]: uniqueIds}, isActive: true}, scope]},
        attributes: ['id'], raw: true
    });
    const available = new Set(rows.map((row: any) => String(row.id)));
    return uniqueIds.find(id => !available.has(id)) ?? null;
}

interface ResolvedInvoiceLine {
    socialSecurity?: ContributionPolicy;
    id: string | null;
    quantity: number;
    unitPrice: number;
    originalUnitPrice?: number | null;
    /** IVA risolta server-side dal catalogo o dall'accordo fiscale della seduta, mai dal client. */
    vat: string | null;
    name: string | null;
    percentageDiscount: number | null;
    discountAmount: number | null;
}

/**
 * Risolve le righe di una fattura (prodotti o servizi) contro il CATALOGO reale lato server.
 *
 * Prezzo e aliquota IVA vengono SEMPRE presi da `Product`/`Service` in database, MAI da quanto
 * eventualmente inviato dal client: fidarsi del body per questi valori permetterebbe a un client
 * malevolo (o a un bug del frontend) di alterare l'importo o l'aliquota IVA di un documento
 * fiscale. Dal client si accettano solo `id`, `quantity` ed eventuali sconti di riga.
 *
 * Restituisce `missingId` (invece di lanciare) se uno degli id richiesti non esiste nel
 * catalogo del tenant, così il chiamante può rispondere con un 400 controllato.
 */
async function resolveCatalogLines(
    requestedLines: Array<{ id?: string; quantity?: number; percentageDiscount?: number; discountAmount?: number }>,
    catalogModel: { findAll: (options: any) => Promise<any[]> }
): Promise<{ lines: ResolvedInvoiceLine[]; missingId?: string; validationError?: string }> {
    const invalidQuantity = requestedLines.find((line) =>
        !Number.isInteger(Number(line?.quantity ?? 1)) || Number(line?.quantity ?? 1) <= 0
    );
    if (invalidQuantity) {
        return { lines: [], validationError: 'La quantità di ogni riga deve essere un numero intero maggiore di zero' };
    }
    const unsupportedLineDiscount = requestedLines.find((line) =>
        Number(line?.percentageDiscount ?? 0) !== 0 || Number(line?.discountAmount ?? 0) !== 0
    );
    if (unsupportedLineDiscount) {
        return { lines: [], validationError: 'Gli sconti si applicano una sola volta al totale della fattura' };
    }
    const ids = requestedLines.map((l) => l?.id).filter(Boolean);
    const catalogRows = ids.length ? await catalogModel.findAll({ where: { id: ids } }) : [];
    const byId = new Map(catalogRows.map((row) => [row.get('id') as string, row]));

    const missing = requestedLines.find((l) => !l?.id || !byId.has(l.id));
    if (missing) {
        return { lines: [], missingId: missing?.id ?? '(id mancante)' };
    }

    const invalidCatalogPrice = catalogRows.find((row) => {
        const value = Number(row.get('sellingPrice'));
        return !Number.isFinite(value) || value < 0;
    });
    if (invalidCatalogPrice) {
        return { lines: [], validationError: 'Il catalogo contiene un prezzo non valido' };
    }

    const lines = requestedLines.map((requested) => {
        const catalog = byId.get(requested.id as string)!;
        return {
            id: requested.id as string,
            quantity: Number(requested.quantity ?? 1),
            unitPrice: Number(catalog.get('sellingPrice')),
            vat: (catalog.get('productVat') as string | null) ?? null,
            name: (catalog.get('name') as string | null) ?? null,
            percentageDiscount: null,
            discountAmount: null
        };
    });

    return { lines };
}

const toEvalLine = (line: ResolvedInvoiceLine) => ({
    sellingPrice: line.unitPrice,
    originalSellingPrice: line.originalUnitPrice,
    quantity: line.quantity,
    productVat: line.vat,
    socialSecurity: line.socialSecurity
});

const invoiceDateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
});

function invoiceLocalDate(value: Date): string {
    const parts = invoiceDateFormatter.formatToParts(value);
    const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${byType.year}-${byType.month}-${byType.day}`;
}

function validateFinancialInput(
    invoiceFields: Record<string, any>,
    evalLines: { products: Array<{sellingPrice: number; quantity?: number | null}>;
        services: Array<{sellingPrice: number; quantity?: number | null}> },
    totals?: EvalTotalsResult
): string | null {
    const discountType = invoiceFields.discountType;
    if (discountType != null && discountType !== '' && !['percentage', 'value'].includes(discountType)) {
        return 'Tipo di sconto non valido';
    }
    const discountAmount = Number(invoiceFields.discountAmount ?? 0);
    if (!Number.isFinite(discountAmount) || discountAmount < 0) return 'Importo dello sconto non valido';
    const adjustedSubtotal = money([...evalLines.products, ...evalLines.services].reduce(
        (sum, line) => sum + Number(line.sellingPrice) * Number(line.quantity ?? 1), 0
    ));
    if (discountAmount > 0 && !['percentage', 'value'].includes(discountType)) {
        return 'Seleziona se lo sconto è percentuale o in valore';
    }
    if (discountType === 'percentage' && discountAmount >= 100) {
        return 'Lo sconto percentuale deve essere inferiore al 100%';
    }
    if (discountType === 'value' && discountAmount >= adjustedSubtotal) {
        return 'Lo sconto deve essere inferiore all’imponibile della fattura';
    }
    if (invoiceFields.socialSecurityPricingMode !== undefined && invoiceFields.isTaxWithholding
        && (!['RT01', 'RT02'].includes(invoiceFields.withholdingType) || invoiceFields.withholdingCausale !== 'A'))
        return 'Completa tipo e causale della ritenuta';
    const validRate = (enabled: unknown, value: unknown) => !enabled
        || (Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 100);
    if (!validRate(invoiceFields.isRivals, invoiceFields.rivals)) return 'Aliquota rivalsa non valida';
    if (!validRate(invoiceFields.isTaxWithholding, invoiceFields.taxWithholding)) return 'Aliquota ritenuta non valida';
    if (invoiceFields.isStamp && (!Number.isFinite(Number(invoiceFields.stampAmount)) || Number(invoiceFields.stampAmount) <= 0)) {
        return 'Importo della marca da bollo non valido';
    }
    if (totals && (totals.invoiceTotal <= 0 || totals.invoiceNet <= 0)) {
        return 'Il totale e il netto della fattura devono essere maggiori di zero';
    }
    return null;
}

const money = (value: unknown): number => Math.round((Number(value) || 0) * 100) / 100;

const PAYMENT_STATUS_SEARCH_LABELS: Record<string, string> = {
    unpaid: 'non saldato insoluto da pagare',
    partial: 'parzialmente saldato pagamento parziale',
    paid: 'saldato pagato',
    void: 'stornato annullato'
};

function invoiceMatchesSearch(invoice: Record<string, any>, queryValue: unknown): boolean {
    const query = normalizeSearchQuery(queryValue);
    if (!query) return true;
    const patient = invoice.patient ?? {};
    const documentNumber = invoice.documentNumber != null && invoice.documentYear != null
        ? `${invoice.documentNumber}/${invoice.documentYear}`
        : '';
    const haystack = normalizeSearchQuery([
        documentNumber,
        invoice.documentNumber,
        invoice.documentYear,
        invoice.documentType,
        String(invoice.documentType ?? '').replace(/_/g, ' '),
        invoice.status,
        invoice.paymentStatus,
        PAYMENT_STATUS_SEARCH_LABELS[invoice.paymentStatus] ?? '',
        invoice.paymentMethod,
        patient.name,
        patient.surname,
        patient.fiscalCode
    ].filter(Boolean).join(' '));
    return query.split(' ').every((token) => haystack.includes(token));
}

async function attachInvoicePatients(
    req: Request,
    invoices: Array<Record<string, any>>
): Promise<Array<Record<string, any>>> {
    const schema = req.tenantSchema!;
    const patientIds = [...new Set(invoices.map((invoice) => invoice.patientID).filter(Boolean))] as string[];
    const patients = patientIds.length
        ? await Patient.schema(schema).findAll({
            where: { id: { [Op.in]: patientIds }, ...patientVisibilityWhere(req.access?.structureId) },
            attributes: ['id', 'name', 'surname', 'fiscalCode'],
            raw: true
        })
        : [];
    const byId = new Map(patients.map((patient: any) => [patient.id, patient]));
    return invoices.map((invoice): Record<string, any> => ({
        ...invoice,
        patient: byId.get(invoice.patientID) ?? (invoice.recipient ? {
            id: invoice.patientID, name: invoice.recipient.firstName ?? invoice.recipient.businessName,
            surname: invoice.recipient.lastName, fiscalCode: invoice.recipient.taxCode
        } : null)
    }));
}

/**
 * Appuntamenti completati e non ancora fatturati utilizzabili nella nuova fattura.
 * Prezzo e IVA arrivano dal servizio di catalogo collegato, mai dallo snapshot dell'agenda.
 */
export const findEligibleAppointments = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const patientId = String(req.query.patientId ?? '');
    const through = String(req.query.through ?? '');
    if (!UUID_REGEX.test(patientId)) {
        return sendErrorResponse(res, 400, 'Paziente non valido');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(through)) {
        return sendErrorResponse(res, 400, 'Data limite non valida');
    }

    const patient = await Patient.schema(schema).findOne({
        where: { id: patientId, ...invoicePatientWhere(req) },
        attributes: ['id']
    });
    if (!patient) {
        return sendErrorResponse(res, 404, 'Paziente non trovato');
    }

    const rows = await AgendaEvent.schema(schema).findAll({
        where: {
            [Op.and]: [
                { [Op.or]: [{ patientId }, { patient: { id: patientId } as any }] },
                { [Op.or]: [{ recurrence: null }, { recurrence: '' }] },
                { status: { [Op.in]: ['COMPLETED', 'completed'] } },
                { invoiceId: null },
                agendaOperationalScope(req)
            ]
        },
        order: [['start', 'DESC']]
    });

    const now = Date.now();
    const datedRows = rows.filter((event) => {
        const timestamp = Date.parse(String(event.get('start') ?? ''));
        return Number.isFinite(timestamp)
            && timestamp <= now
            && invoiceLocalDate(new Date(timestamp)) <= through;
    });
    const eventIds = datedRows.map((event) => event.id);
    const existingLinks = await getInvoiceAgendaLinksByEventIds(schema, eventIds);
    const alreadyLinked = new Set(existingLinks.map((link) => link.agendaEventId));
    const eligibleRows = datedRows.filter((event) => !alreadyLinked.has(event.id)
        && !(event.carePackageId && ['RESERVED', 'CONSUMED'].includes(String(event.packageReservationStatus)))
        && event.appointmentPriceAdjustment !== 'COMPLIMENTARY');

    const eventTypeIds = [...new Set(eligibleRows.map((event) => event.eventTypeId).filter(Boolean))] as string[];
    const eventTypes = eventTypeIds.length
        ? await EventType.schema(schema).findAll({ where: { id: { [Op.in]: eventTypeIds } } })
        : [];
    const eventTypeById = new Map(eventTypes.map((eventType) => [eventType.id, eventType]));
    const serviceIds = [...new Set(eventTypes.map((eventType) => eventType.linkedServiceId).filter(Boolean))] as string[];
    const services = serviceIds.length
        ? await Service.schema(schema).findAll({ where: { id: { [Op.in]: serviceIds }, isActive: true } })
        : [];
    const serviceById = new Map(services.map((service) => [service.id, service]));

    const operatorIds = [...new Set(eligibleRows.map((event) => event.calendarId).filter(Boolean))] as string[];
    const operators = operatorIds.length
        ? await User.findAll({ where: { id: { [Op.in]: operatorIds } }, attributes: ['id', 'name', 'surname'] })
        : [];
    const operatorById = new Map(operators.map((operator) => [operator.id, operator]));
    const prices = await appointmentPricesByEvent(schema, eligibleRows);
    const issuerTenant = await Tenant.findByPk(req.user!.tenants[0].id, { attributes: ['taxRegime'] });
    const fiscalProfile = resolveFiscalProfile(issuerTenant?.get({ plain: true }) ?? {});

    const appointments = eligibleRows.map((event) => {
        const eventType = event.eventTypeId ? eventTypeById.get(event.eventTypeId) : null;
        const service = eventType?.linkedServiceId ? serviceById.get(eventType.linkedServiceId) : null;
        const operator = event.calendarId ? operatorById.get(event.calendarId) : null;
        const price = prices.get(event.id);
        const invoicePrice = service ? applyAppointmentPriceSnapshot(price, {
            unitPrice: Number(service.sellingPrice) || 0, vat: service.productVat
        }, fiscalProfile.appliesVat) : null;
        const originalPrice = service && event.appointmentPriceAdjustment === 'DISCOUNT'
            ? applyAppointmentPriceSnapshot({...price!, amount: Number(event.appointmentOriginalAmount), netAmount: null},
                {unitPrice: Number(service.sellingPrice) || 0, vat: service.productVat}, fiscalProfile.appliesVat).unitPrice : null;
        return {
            id: event.id,
            start: event.start,
            end: event.end,
            title: event.title ?? eventType?.title ?? 'Prestazione',
            status: event.status,
            eventTypeId: event.eventTypeId ?? null,
            operatorId: event.calendarId ?? null,
            operatorName: operator
                ? [operator.name, operator.surname].filter(Boolean).join(' ')
                : 'Professionista non disponibile',
            service: service ? {
                id: service.id,
                type: 'SERVICE',
                name: service.name,
                code: service.code,
                description: service.description,
                productVat: invoicePrice!.vat,
                sellingPrice: invoicePrice!.unitPrice,
                originalSellingPrice: originalPrice,
                socialSecurity: invoicePrice!.socialSecurity,
                categoryId: service.categoryId,
                isActive: service.isActive
            } : null,
            appointmentExpectedAmount: price?.amount ?? null,
            appointmentOriginalAmount: event.appointmentOriginalAmount ?? null,
            appointmentPriceAdjustment: event.appointmentPriceAdjustment ?? null,
            appointmentPriceSource: price?.source ?? null,
            appointmentPriceEstimated: price?.estimated ?? true,
            appointmentPaymentStatus: event.appointmentPaymentStatus ?? 'unpaid',
            appointmentPaidAmount: event.appointmentPaidAmount ?? null,
            appointmentPaidAt: event.appointmentPaidAt ?? null,
            appointmentPaymentMethod: event.appointmentPaymentMethod ?? null
        };
    });

    return sendSuccessResponse(res, 200, { appointments }, 'Appuntamenti fatturabili caricati');
});

/** Esito dell'applicazione del regime fiscale al documento in corso di emissione. */
interface FiscalOutcome {
    /** Campi fiscali normalizzati da persistere (sovrascrivono quanto arrivato dal client). */
    fields: {
        isRivals?: boolean;
        rivals?: number | null;
        isCashPro?: boolean;
        vatNature: string;
        isTaxWithholding: boolean;
        taxWithholding: number | null;
        isStamp: boolean;
        stampAmount: number | null;
        stampChargedToPatient: boolean;
    };
    totals: EvalTotalsResult;
    fiscalNotes: string[];
}

/**
 * Applica il REGIME FISCALE dello studio al documento e ricalcola i totali di conseguenza.
 *
 * Il controllo sta qui e non (solo) nella UI perché è una regola di validità del documento: un
 * forfettario che riuscisse a emettere una fattura con IVA e ritenuta produrrebbe un documento
 * fiscalmente errato, già numerato e quindi non eliminabile senza lasciare buchi nella numerazione.
 *
 * La marca da bollo richiede due passate: la soglia di 77,47 € si valuta sull'imponibile delle
 * sole righe SENZA IVA, che è a sua volta un risultato del calcolo. Si calcola quindi una prima
 * volta senza bollo per conoscere quella quota, poi si ricalcola includendolo se dovuto.
 */
function applyFiscalRules(params: {
    profile: FiscalProfile;
    invoiceFields: Record<string, any>;
    evalLines: { products: ReturnType<typeof toEvalLine>[]; services: ReturnType<typeof toEvalLine>[] };
}): FiscalOutcome {
    const { profile, invoiceFields, evalLines } = params;

    // Il regime può imporre la natura IVA (forfettario: N2.2 "non soggetta", che assorbe anche
    // l'esenzione sanitaria art. 10 n. 18 e quindi NON va indicata come N4).
    const vatNature = profile.forcedVatNature ?? invoiceFields.vatNature ?? profile.defaultVatNature;

    // Regimi forfettario/minimi: il committente non opera alcuna ritenuta (art. 1 c. 67 L. 190/2014).
    const isTaxWithholding = profile.allowsWithholding && Boolean(invoiceFields.isTaxWithholding);
    const taxWithholding = isTaxWithholding
        ? Number(invoiceFields.taxWithholding ?? profile.withholdingRate)
        : null;

    const modern = invoiceFields.socialSecurityPricingMode !== undefined;
    const policy = modern ? contributionPolicy(profile.socialSecurityFund, invoiceFields.socialSecurityPricingMode, profile.socialSecurityRate) : null;
    const baseInput = {
        ...(policy ? {socialSecurityPricingMode: policy.mode, socialSecurityFund: policy.fund,
            withholdingType: invoiceFields.withholdingType ?? profile.withholdingType,
            withholdingCausale: invoiceFields.withholdingCausale ?? profile.withholdingCausale} : {}),
        products: evalLines.products,
        services: evalLines.services,
        discountType: invoiceFields.discountType,
        discountAmount: invoiceFields.discountAmount,
        isRivals: invoiceFields.isRivals,
        rivals: policy?.rate ?? invoiceFields.rivals,
        isCashPro: invoiceFields.isCashPro,
        isTaxWithholding,
        taxWithholding: taxWithholding ?? 0,
        appliesVat: profile.appliesVat
    };

    const stampDue = isStampDutyDue(evalTotals(baseInput).vatFreeAmount, profile);

    // Se il client si esprime esplicitamente sul bollo la sua scelta viene rispettata (esistono
    // casi limite legittimi); se tace, si applica la regola di legge.
    const isStamp = invoiceFields.isStamp === undefined ? stampDue : Boolean(invoiceFields.isStamp);
    const stampAmount = isStamp ? Number(invoiceFields.stampAmount ?? profile.stampDutyAmount) : null;
    const stampChargedToPatient =
        invoiceFields.stampChargedToPatient === undefined
            ? profile.stampChargedToPatient
            : Boolean(invoiceFields.stampChargedToPatient);

    const totals = evalTotals({
        ...baseInput,
        isStamp,
        stampAmount: stampAmount ?? 0,
        stampChargedToPatient
    });

    return {
        fields: { ...(policy ? {isRivals: totals.rivalsAmount > 0,
            rivals: totals.rivalsAmount > 0 ? policy.rate : null, isCashPro: policy.fund === 'CASSA'} : {}), vatNature, isTaxWithholding, taxWithholding, isStamp, stampAmount, stampChargedToPatient },
        totals,
        fiscalNotes: buildFiscalNotes({
            profile,
            hasVatFreeLines: totals.vatFreeAmount > 0,
            hasStampDuty: isStamp
        })
    };
}

export const saveInvoice = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const manualRequest = parseManualAppointmentService(req.body);
    if (manualRequest.error) return sendErrorResponse(res, 400, manualRequest.error);
    const manualService = manualRequest.value;
    delete req.body.socialSecuritySnapshot;
    const packagePurchase = req.body?.carePackageId ? await scopedReadableCarePackage(req, req.body.carePackageId) : null;
    const quotePackage = packagePurchase && !packagePurchase.get('templateId')
        ? quotePackageFinancialSnapshot(packagePurchase.get({plain: true})) : null;
    if (packagePurchase) {
        if (!isFinancialCarePackage(packagePurchase.get({plain: true}))) treasuryError('Il pacchetto storico richiede riconciliazione prima della fatturazione', 409);
        if (packagePurchase.get('invoiceId')) return sendSuccessResponse(res, 200, {
            invoiceId: packagePurchase.get('invoiceId'), carePackageId: packagePurchase.get('id')});
        req.body = {carePackageId: packagePurchase.get('id'), patientID: packagePurchase.get('patientId'),
            documentType: 'fattura', emissionDate: packageToday(), products: [],
            services: quotePackage ? [] : [{id: packagePurchase.get('serviceId'), quantity: 1}], stampChargedToPatient: false};
    }
    const {
        InvoiceScoped,
        ProductScoped,
        ServiceScoped,
        InvoiceProductScoped,
        InvoiceServiceScoped,
        InvoicePaymentScoped,
        InvoiceAgendaEventScoped
    } = getScopedModels(schema);

    const {
        products: requestedProducts = [],
        services: requestedServices = [],
        manualService: _manualService,
        appointments: requestedAppointments,
        agendaEventId,
        paymentDate,
        accountId: requestedAccountId,
        paymentMethodId: requestedMethodId,
        paidAt: requestedPaidAt,
        status: requestedStatus,
        structureId: _clientStructureId,
        ...invoiceFields
    } = req.body;
    const paidIntent = invoiceFields.documentType !== 'nota_di_credito' && String(requestedStatus ?? '').toLowerCase() === 'paid';
    const paymentScope = paidIntent
        ? req.user?.isSuperAdmin ? 'tenant' : resolveGrantedScope(getGrantedPermissions(req), 'payment', 'create')
        : null;
    if (paidIntent && (req.user?.actor === 'patient' || !paymentScope)) {
        return sendErrorResponse(res, 403, 'Non hai il permesso di registrare incassi');
    }
    if ((req.body.products !== undefined && !Array.isArray(req.body.products))
        || (req.body.services !== undefined && !Array.isArray(req.body.services))) {
        return sendErrorResponse(res, 400, 'Le righe prodotto e servizio devono essere elenchi validi');
    }
    const requestedPaymentDate = paymentDate ?? requestedPaidAt ?? invoiceLocalDate(new Date());
    if (String(requestedStatus ?? '').toLowerCase() === 'paid' && invoiceFields.documentType !== 'nota_di_credito'
        && !isValidPaymentDate(requestedPaymentDate)) {
        return sendErrorResponse(res, 400, 'La data del saldo deve essere valida e non futura');
    }

    if (requestedAppointments !== undefined && !Array.isArray(requestedAppointments)) {
        return sendErrorResponse(res, 400, 'Elenco appuntamenti non valido');
    }

    const hasExplicitAppointments = Array.isArray(requestedAppointments);
    const appointmentSelections: Array<{ agendaEventId: string; serviceId: string | null }> =
        hasExplicitAppointments
            ? requestedAppointments.map((selection: any) => ({
                agendaEventId: selection?.agendaEventId,
                serviceId: selection?.serviceId ?? null
            }))
            : agendaEventId
                ? [{ agendaEventId, serviceId: requestedServices[0]?.id ?? null }]
                : [];

    if (appointmentSelections.length > 200) {
        return sendErrorResponse(res, 400, 'Puoi collegare al massimo 200 appuntamenti per fattura');
    }
    if (appointmentSelections.some((selection) =>
        typeof selection.agendaEventId !== 'string'
        || !UUID_REGEX.test(selection.agendaEventId)
        || (hasExplicitAppointments && (!selection.serviceId || !UUID_REGEX.test(selection.serviceId)))
    )) {
        return sendErrorResponse(res, 400, 'Identificativo appuntamento o servizio non valido');
    }
    const agendaEventIds = appointmentSelections.map((selection) => selection.agendaEventId);
    if (new Set(agendaEventIds).size !== agendaEventIds.length) {
        return sendErrorResponse(res, 400, 'Lo stesso appuntamento è stato selezionato più volte');
    }

    if (invoiceFields.documentType === 'nota_di_credito' && agendaEventIds.length > 0) {
        return sendErrorResponse(res, 409, 'La nota di credito rettifica un documento: non pu? fatturare nuove sedute');
    }

    // Nel flusso multi-appuntamento le prestazioni sono risolte e aggiunte server-side;
    // `services` contiene le righe selezionate dal catalogo. Il vecchio flusso agenda invia
    // un singolo `agendaEventId` con servizio in `services`; `manualService` è l'alternativa
    // esplicita senza catalogo, validata separatamente e mai combinata con queste righe.
    const servicesWithAppointments = hasExplicitAppointments
        ? [
            ...requestedServices,
            ...appointmentSelections.map((selection) => ({ id: selection.serviceId, quantity: 1 }))
        ]
        : requestedServices;

    const [resolvedProducts, resolvedServices] =
        await Promise.all([
            resolveCatalogLines(requestedProducts, ProductScoped),
            resolveCatalogLines(servicesWithAppointments, ServiceScoped)
        ]);
    const { lines: productLines, missingId: missingProductId } = resolvedProducts;
    const { lines: serviceLines, missingId: missingServiceId } = resolvedServices;

    if (resolvedProducts.validationError || resolvedServices.validationError) {
        return sendErrorResponse(res, 400, resolvedProducts.validationError ?? resolvedServices.validationError!);
    }

    if (missingProductId) {
        return sendErrorResponse(res, 400, `Prodotto non trovato nel catalogo: ${missingProductId}`);
    }
    if (missingServiceId) {
        return sendErrorResponse(res, 400, `Servizio non trovato nel catalogo: ${missingServiceId}`);
    }

    // --- Dati del cedente/prestatore: senza non si emette. ---
    // Il controllo sta QUI e non solo nella UI perché è un requisito di validità del documento
    // (art. 21 DPR 633/72): un client che chiamasse direttamente l'API produrrebbe altrimenti
    // fatture prive dei dati obbligatori, già numerate e quindi non eliminabili senza buchi.
    const tenantId = req.user!.tenants[0].id;
    const issuerTenant = await Tenant.findByPk(tenantId);
    const missingIssuerFields = getMissingIssuerFields(issuerTenant?.get({ plain: true }) as any);
    if (missingIssuerFields.length > 0) {
        return sendErrorResponse(
            res,
            422,
            `Dati di fatturazione dello studio incompleti: ${missingIssuerFields.join(', ')}. ` +
                'Completali in Impostazioni → Dati aziendali prima di emettere il documento.'
        );
    }
    const issuerData = issuerTenant!.get({ plain: true }) as any;
    const issuer = buildIssuerSnapshot(issuerData);
    const fiscalProfile = resolveFiscalProfile(issuerData);
    if (manualService) serviceLines.push(manualAppointmentInvoiceLine(manualService, fiscalProfile));
    // Explicit legacy flags retain their old contract. New clients and agenda use the versioned policy.
    if (invoiceFields.socialSecurityPricingMode === undefined && invoiceFields.isRivals === undefined)
        invoiceFields.socialSecurityPricingMode = fiscalProfile.socialSecurityPricingMode;
    if (invoiceFields.socialSecurityPricingMode !== undefined) {
        invoiceFields.withholdingType ??= fiscalProfile.withholdingType;
        invoiceFields.withholdingCausale ??= fiscalProfile.withholdingCausale;
        try { contributionPolicy(fiscalProfile.socialSecurityFund, invoiceFields.socialSecurityPricingMode, fiscalProfile.socialSecurityRate); }
        catch (error) { return sendErrorResponse(res, 422, (error as Error).message); }
    }
    if (quotePackage) {
        const frozenLines = quotePackageInvoiceLines(quotePackage.lines, fiscalProfile.appliesVat);
        productLines.push(...frozenLines.products);
        serviceLines.push(...frozenLines.services);
    } else if (packagePurchase) {
        const snapshot = packagePurchase.get('purchaseSnapshot') as Record<string, any>;
        const vat = snapshot.serviceVat ?? null;
        const vatRate = fiscalProfile.appliesVat && Number.isFinite(Number(vat)) ? Number(vat) : 0;
        serviceLines[0] = {id: String(packagePurchase.get('serviceId')), quantity: 1,
            unitPrice: money(Number(packagePurchase.get('totalPrice')) / (1 + vatRate / 100)), vat,
            name: `${String(packagePurchase.get('name'))} - ${Number(packagePurchase.get('purchasedUnits'))} sedute di ${String(packagePurchase.get('serviceName'))}`,
            percentageDiscount: null, discountAmount: null,
            socialSecurity: snapshot.socialSecurity ? {...snapshot.socialSecurity, mode: snapshot.socialSecurity.mode === 'NONE' ? 'NONE' : 'INCLUDED'} : contributionPolicy('NONE')};
    }
    invoiceFields.stsExpenseTypeCode = invoiceStsCodeForSave({
        ...invoiceFields, issuer, products: productLines, services: serviceLines
    }, getStsFiscalSettings(issuerData), invoiceFields.stsExpenseTypeCode);
    delete invoiceFields.stsSent;
    delete invoiceFields.stsSentAt;

    // Il regime fiscale dello studio decide IVA, natura, ritenuta e bollo: va applicato PRIMA di
    // calcolare i totali, non dopo (vedi docs/REGIME_FISCALE_IT.md).
    let fiscal = applyFiscalRules({
        profile: fiscalProfile,
        invoiceFields,
        evalLines: { products: productLines.map(toEvalLine), services: serviceLines.map(toEvalLine) }
    });
    if (packagePurchase && Math.abs(Number(fiscal.totals.invoiceNet) - Number(packagePurchase.get('totalPrice'))) > 0.009) {
        treasuryError('Il prezzo concordato non coincide con il totale fiscale: verifica la configurazione IVA prima di emettere', 409);
    }
    const initialFinancialError = validateFinancialInput(
        invoiceFields,
        { products: productLines.map(toEvalLine), services: serviceLines.map(toEvalLine) },
        fiscal.totals
    );
    // Con gli appuntamenti il prezzo definitivo viene applicato dentro la transazione; la stessa
    // validazione viene quindi ripetuta dopo aver acquisito e bloccato gli snapshot delle sedute.
    if (initialFinancialError && agendaEventIds.length === 0) {
        return sendErrorResponse(res, 400, initialFinancialError);
    }

    // --- Adempimenti fiscali: numerazione progressiva senza "buchi" per anno fiscale, e
    // verifica automatica dell'eventuale opposizione del paziente all'invio Sistema TS. ---
    const fiscalYear =
        invoiceFields.documentYear ?? new Date(invoiceFields.emissionDate ?? Date.now()).getFullYear();

    let stsExcluded = Boolean(invoiceFields.stsExcluded);
    let invoiceStructureId = req.access?.structureId ?? null;
    let recipient: InvoiceRecipientSnapshot | null = null;
    if (invoiceFields.patientID) {
        // Si può fatturare solo a un paziente che si ha il diritto di vedere.
        const patient = await Patient.schema(schema).findOne({
            where: {
                [Op.and]: [
                    { id: invoiceFields.patientID },
                    invoicePatientWhere(req)
                ]
            }
        });
        if (!patient) {
            return sendErrorResponse(res, 404, 'Paziente non trovato');
        }
        invoiceStructureId = req.access?.structureId ?? null;
        if (patient.get('stsOppositionToDataSending')) {
            stsExcluded = true;
        }
        // Congela il destinatario sul documento: la generazione FatturaPA/Sistema TS deve partire
        // dal documento immutabile, non da un'anagrafica che può cambiare dopo l'emissione.
        recipient = buildRecipientSnapshot(patient.get({ plain: true }) as any);
    }

    if (invoiceFields.socialSecurityPricingMode !== undefined && fiscal.fields.isTaxWithholding && recipient?.kind !== 'BUSINESS')
        return sendErrorResponse(res, 422, 'La ritenuta richiede un destinatario sostituto d’imposta');

    // Invoice creation and cash registration have independent scopes. Recheck the cash target
    // before consulting the operation registry: a retry must not bypass revoked payment rights.
    if (paidIntent && paymentScope !== 'tenant') {
        const selected = getSelectedStructureId(req);
        if (!selected || invoiceStructureId !== selected) {
            return sendErrorResponse(res, 403, 'Non puoi registrare incassi per questa sede');
        }
        if (paymentScope === 'own') {
            const paymentRequest = Object.assign(Object.create(req), {access: {...req.access,
                resource: 'payment', action: 'create', scope: paymentScope, structureId: selected, userId: getUserId(req)}});
            const payablePatient = invoiceFields.patientID ? await Patient.schema(schema).findOne({where: {[Op.and]: [
                {id: invoiceFields.patientID}, invoicePatientWhere(paymentRequest)
            ]}}) : null;
            if (!payablePatient) return sendErrorResponse(res, 403, 'Non puoi registrare incassi per questo paziente');
        }
    }

    const [unavailableProductId, unavailableServiceId] = await Promise.all([
        unavailableCatalogId(
            schema, requestedProducts.map((line: any) => line?.id).filter(Boolean),
            ProductScoped, ProductStructure, 'productId', invoiceStructureId
        ),
        unavailableCatalogId(
            schema, requestedServices.map((line: any) => line?.id).filter(Boolean),
            ServiceScoped, ServiceStructure, 'serviceId', invoiceStructureId
        )
    ]);
    if (unavailableProductId) {
        return sendErrorResponse(res, 409, 'Prodotto non disponibile nella sede selezionata');
    }
    if (unavailableServiceId && !packagePurchase) {
        return sendErrorResponse(res, 409, 'Servizio non disponibile nella sede selezionata');
    }

    // Numerazione progressiva + creazione fattura + creazione righe in un'UNICA transazione:
    // se una qualsiasi parte fallisce, non deve restare un numero "bruciato" senza fattura, né
    // una fattura senza le sue righe.
    const paymentClassification = paidIntent ? assertTreasuryClassificationChoice(req,
        req.body?.classification !== undefined ? req.body.classification : req.body?.invoice?.classification, invoiceStructureId ?? '') : undefined;
    const transactionResult = await sequelize.transaction(async (t) => {
        const operation = paidIntent ? await beginFinancialOperation(req, 'INVOICE_CREATE_PAID', invoiceStructureId ?? '', t) : null;
        if (operation?.replay) {
            const previous = await InvoiceScoped.findOne({where: {id: operation.replay.invoiceId,
                ...invoiceAccessWhere(req, schema)}, transaction: t});
            if (!previous) treasuryError('La fattura non è più accessibile', 404);
            return {kind: 'created', invoice: previous} as const;
        }
        if (invoiceFields.patientID) await lockPatientSettlement(schema, invoiceFields.patientID, t);
        const lockedPackage = packagePurchase ? await scopedReadableCarePackage(req, packagePurchase.get('id'), t, true) : null;
        if (lockedPackage?.get('invoiceId')) return {kind: 'package-reused', invoiceId: String(lockedPackage.get('invoiceId'))} as const;
        let agendaEvents: AgendaEvent[] = [];
        let appointmentPayments: InvoicePayment[] = [];

        if (agendaEventIds.length > 0) {
            // Tutti gli appuntamenti vengono bloccati nello stesso ordine: oltre a rendere atomico
            // il controllo evita deadlock fra due richieste concorrenti con selezioni sovrapposte.
            agendaEvents = await AgendaEvent.schema(schema).findAll({
                where: { id: { [Op.in]: agendaEventIds }, ...agendaOperationalScope(req) },
                order: [['id', 'ASC']],
                transaction: t,
                lock: t.LOCK.UPDATE
            });

            if (agendaEvents.length !== agendaEventIds.length) {
                return { kind: 'agenda-not-found' } as const;
            }
            if (agendaEvents.some(event => event.get('carePackageId') && ['RESERVED', 'CONSUMED'].includes(String(event.get('packageReservationStatus'))))) {
                treasuryError('Le sedute incluse nel pacchetto sono fatturate attraverso l’acquisto del pacchetto', 409);
            }

            if (agendaEvents.some((event) => event.get('recurrence'))) {
                return { kind: 'recurring-event' } as const;
            }
            const eventStructures = new Set(
                agendaEvents.map((event) => event.get('structureId') as string | null).filter(Boolean)
            );
            if (eventStructures.size > 1
                || (invoiceStructureId && [...eventStructures].some((id) => id !== invoiceStructureId))) {
                return { kind: 'structure-mismatch' } as const;
            }
            invoiceStructureId = ([...eventStructures][0] as string | undefined) ?? invoiceStructureId;

            const hasPatientMismatch = agendaEvents.some((event) => {
                const agendaPatient = event.get('patient') as Record<string, unknown> | null;
                const agendaPatientId = event.get('patientId') as string | null;
                return (agendaPatientId ?? agendaPatient?.id ?? null) !== invoiceFields.patientID;
            });
            if (hasPatientMismatch) {
                return { kind: 'patient-mismatch' } as const;
            }

            const cancelledEvent = agendaEvents.find((event) =>
                ['CANCELLED', 'CANCELED'].includes(String(event.get('status') ?? '').toUpperCase())
            );
            if (cancelledEvent) {
                return { kind: 'cancelled-appointment' } as const;
            }
            if (agendaEvents.some(event => event.appointmentPriceAdjustment === 'COMPLIMENTARY')) {
                return { kind: 'complimentary-appointment' } as const;
            }
            const waivedNoShow = agendaEvents.find((event) =>
                String(event.get('status') ?? '').toUpperCase() === 'NO_SHOW'
                && String(event.get('noShowBillingDecision') ?? '').toUpperCase() === 'WAIVED'
            );
            if (waivedNoShow) {
                return { kind: 'waived-no-show' } as const;
            }

            const legacyLinkedEvent = agendaEvents.find((event) => Boolean(event.get('invoiceId')));
            if (legacyLinkedEvent) {
                return {
                    kind: 'already-invoiced',
                    invoiceId: legacyLinkedEvent.get('invoiceId') as string
                } as const;
            }

            const existingLinks = await InvoiceAgendaEventScoped.findAll({
                where: { agendaEventId: { [Op.in]: agendaEventIds }, releasedAt: null },
                attributes: ['invoiceId'],
                transaction: t,
                lock: t.LOCK.UPDATE
            });
            if (existingLinks.length > 0) {
                return {
                    kind: 'already-invoiced',
                    invoiceId: existingLinks[0].get('invoiceId') as string
                } as const;
            }

            // Difesa aggiuntiva per eventuali record riallineati/migrati nei quali il riferimento
            // sulla fattura esiste ma quello sull'appuntamento non e' ancora valorizzato.
            const invoiceForAgenda = await InvoiceScoped.findOne({
                where: { agendaEventId: { [Op.in]: agendaEventIds }, status: { [Op.ne]: 'void' } },
                attributes: ['id'],
                transaction: t,
                lock: t.LOCK.UPDATE
            });
            if (invoiceForAgenda) {
                const invoiceId = invoiceForAgenda.get('id') as string;
                return { kind: 'already-invoiced', invoiceId } as const;
            }

            // Nessun appuntamento futuro né successivo alla data di emissione può entrare nel
            // documento. Il controllo resta server-side e dentro gli stessi lock della creazione.
            const emissionDate = String(invoiceFields.emissionDate ?? invoiceLocalDate(new Date())).slice(0, 10);
            const invalidDateEvent = agendaEvents.find((event) => {
                const startValue = event.get('start') as string | null;
                const timestamp = startValue ? Date.parse(startValue) : Number.NaN;
                return !Number.isFinite(timestamp)
                    || timestamp > Date.now()
                    || invoiceLocalDate(new Date(timestamp)) > emissionDate;
            });
            if (invalidDateEvent) {
                return {
                    kind: 'future-appointment',
                    availableAt: invalidDateEvent.get('start') as string | null
                } as const;
            }

            const prices = await appointmentPricesByEvent(schema, agendaEvents.map(event => event.get({ plain: true })), t);
            const eventsById = new Map(agendaEvents.map(event => [event.id, event]));
            for (const [index, selection] of appointmentSelections.entries()) {
                const price = prices.get(selection.agendaEventId);
                const line = serviceLines[hasExplicitAppointments ? requestedServices.length + index : 0];
                if (line) Object.assign(line, manualService
                    ? manualAppointmentInvoiceLine(manualService, fiscalProfile, price)
                    : applyAppointmentPriceSnapshot(price, line, fiscalProfile.appliesVat));
                const event = eventsById.get(selection.agendaEventId)!;
                if (!manualService && line && event.appointmentPriceAdjustment === 'DISCOUNT' && event.appointmentOriginalAmount != null) {
                    line.originalUnitPrice = applyAppointmentPriceSnapshot({ ...price!,
                        amount: Number(event.appointmentOriginalAmount), netAmount: null
                    }, line, fiscalProfile.appliesVat).unitPrice;
                }
                const history = await ensureAppointmentPaymentHistory(schema, event, t);
                if (history.some(payment => payment.invoiceId)) {
                    return { kind: 'already-invoiced', invoiceId: history.find(payment => payment.invoiceId)!.invoiceId! } as const;
                }
                appointmentPayments.push(...history.filter(payment => payment.status === 'POSTED'));
            }
            fiscal = applyFiscalRules({
                profile: fiscalProfile, invoiceFields,
                evalLines: { products: productLines.map(toEvalLine), services: serviceLines.map(toEvalLine) }
            });
            const financialError = validateFinancialInput(
                invoiceFields,
                { products: productLines.map(toEvalLine), services: serviceLines.map(toEvalLine) },
                fiscal.totals
            );
            if (financialError) return { kind: 'invalid-financials', message: financialError } as const;
            if (manualService && (fiscal.totals.invoiceTotal > 99999999.99 || fiscal.totals.invoiceNet > 99999999.99)) {
                return {kind: 'invalid-financials', message: 'Il totale della fattura, incluso l’eventuale bollo, non può superare 99.999.999,99 €'} as const;
            }
            if (manualService && Math.abs(money(fiscal.totals.invoiceTotal - fiscal.totals.stampChargedAmount) - manualService.amount) > 0.009) {
                return {kind: 'invalid-financials', message: 'L’importo inserito non coincide con il totale della prestazione: verifica importo e impostazioni fiscali'} as const;
            }
            const appointmentPaidTotal = money(
                appointmentPayments.reduce((sum, payment) => sum + Number(payment.amount), 0)
            );
            if (appointmentPaidTotal > money(fiscal.totals.invoiceNet ?? fiscal.totals.invoiceTotal) + 0.009) {
                return {
                    kind: 'appointment-overpayment',
                    paidAmount: appointmentPaidTotal,
                    invoiceTotal: money(fiscal.totals.invoiceNet ?? fiscal.totals.invoiceTotal)
                } as const;
            }
        }

        const tenant = await Tenant.findByPk(tenantId, { transaction: t, lock: t.LOCK.UPDATE });
        if (!tenant) {
            throw new Error('Tenant non trovato: impossibile assegnare il numero progressivo del documento');
        }
        const counters: Record<string, number> = {
            ...(tenant.get('lastDocumentNumberByYear') as Record<string, number>)
        };
        const nextNumber = (counters[fiscalYear] || 0) + 1;
        counters[fiscalYear] = nextNumber;
        await tenant.update({ lastDocumentNumberByYear: counters }, { transaction: t });

        const createdInvoice = await InvoiceScoped.create(
            {
                ...invoiceFields,
                agendaEventId: agendaEventIds.length === 1 ? agendaEventIds[0] : null,
                structureId: invoiceStructureId,
                status: 'unpaid',
                ...fiscal.fields,
                ...toPersistedTotals(fiscal.totals),
                fiscalNotes: fiscal.fiscalNotes,
                documentNumber: nextNumber,
                documentYear: fiscalYear,
                stsExcluded,
                issuer,
                recipient
            },
            { transaction: t }
        );
        const invoiceId = createdInvoice.get('id') as string;

        await Promise.all([
            ...productLines.map((line) =>
                InvoiceProductScoped.create(
                    {
                        InvoiceId: invoiceId,
                        ProductId: line.id,
                        quantity: line.quantity,
                        productPrice: line.unitPrice,
                        totalPrice: line.unitPrice * line.quantity,
                        percentageDiscount: line.percentageDiscount,
                        discountAmount: line.discountAmount,
                        productName: line.name,
                        productVat: line.vat
                    },
                    { transaction: t }
                )
            ),
            ...serviceLines.map((line) =>
                InvoiceServiceScoped.create(
                    {
                        InvoiceId: invoiceId,
                        ServiceId: line.id,
                        quantity: line.quantity,
                        servicePrice: line.unitPrice,
                        socialSecurity: line.socialSecurity ?? null,
                        originalServicePrice: line.originalUnitPrice ?? null,
                        totalPrice: line.unitPrice * line.quantity,
                        percentageDiscount: line.percentageDiscount,
                        discountAmount: line.discountAmount,
                        serviceName: line.name,
                        serviceVat: line.vat
                    },
                    { transaction: t }
                )
            ),
            ...appointmentSelections.map((selection) =>
                InvoiceAgendaEventScoped.create(
                    {
                        invoiceId,
                        agendaEventId: selection.agendaEventId,
                        serviceId: selection.serviceId
                    },
                    { transaction: t }
                )
            )
        ]);

        // Reconcile the original movement IDs: invoice emission never creates a second receipt.
        await linkAppointmentPayments(schema, agendaEventIds, invoiceId, t);
        if (lockedPackage) {
            await InvoicePaymentScoped.update({invoiceId}, {where: {carePackageId: String(lockedPackage.get('id')), invoiceId: null}, transaction: t});
            await lockedPackage.update({invoiceId}, {transaction: t});
            await syncInvoicePaymentStatus(schema, invoiceId, t);
        }

        const appointmentPaidTotal = money(
            appointmentPayments.reduce((sum, payment) => sum + Number(payment.amount), 0)
        );
        const requestedAsPaid = invoiceFields.documentType !== 'nota_di_credito' && String(requestedStatus ?? '').toLowerCase() === 'paid';
        const residualToRegister = requestedAsPaid
            ? money(Math.max(money(fiscal.totals.invoiceNet ?? fiscal.totals.invoiceTotal) - appointmentPaidTotal, 0))
            : 0;

        // CompatibilitÃ  con i client che emettono direttamente un documento saldato. Se esistono
        // giÃ  incassi delle sedute, viene registrato soltanto l'eventuale residuo e mai un doppione.
        if (residualToRegister > 0) {
            if (invoiceFields.patientID) {
                if (!invoiceStructureId) throw Object.assign(new Error('Verifica la sede prima di registrare il saldo della fattura'), { statusCode: 409 });
                await assertPatientSettlementAllocations(schema, {
                    patientId: invoiceFields.patientID, structureId: invoiceStructureId, referenceInvoiceId: invoiceId
                }, [{ kind: 'INVOICE', targetId: invoiceId, amount: residualToRegister }], t);
            }
            const paidAt = requestedPaymentDate;
            const paymentMethodId = nullableTreasuryUuid(requestedMethodId, 'Metodo di pagamento');
            const method = await validateTreasuryMethod(schema, paymentMethodId, t);
            if (!invoiceStructureId) treasuryError('Seleziona la sede dell’incasso', 422);
            const paymentOptions: InvoicePaymentCreateOptions = {transaction: t, treasuryContext: {
                structureId: invoiceStructureId, accountId: nullableTreasuryUuid(requestedAccountId, 'Conto') ?? undefined,
                paymentMethodId, idempotencyKey: financialOperationKey(req),
                classification: paymentClassification}};
            await InvoicePaymentScoped.create(
                {
                    invoiceId,
                    amount: residualToRegister,
                    paidAt: new Date(`${paidAt}T12:00:00.000Z`),
                    method: method ? String(method.get('label')) : invoiceFields.paymentMethod ?? null,
                    source: 'USER',
                    status: 'POSTED',
                    createdByUserId: getUserId(req)
                },
                paymentOptions
            );
        }
        if (appointmentPayments.length > 0 || residualToRegister > 0) {
            await syncInvoicePaymentStatus(schema, invoiceId, t);
        }

        // Fattura emessa a partire da un appuntamento: il collegamento va scritto nella STESSA
        // transazione, altrimenti un errore qui lascerebbe una fattura senza appuntamento
        // collegato e la dashboard mostrerebbe di nuovo "da emettere" per una seduta già fatturata.
        if (agendaEvents.length > 0) {
            await Promise.all(agendaEvents.map((event) => event.update(
                {
                    ...(agendaEvents.length === 1 ? { invoiceId } : {}),
                    // La fattura descrive la scelta economica, non trasforma un'assenza
                    // in una prestazione erogata: il no-show resta tale nei report.
                    status: String(event.get('status') ?? '').toUpperCase() === 'NO_SHOW'
                        ? 'NO_SHOW'
                        : 'COMPLETED',
                    erasable: false
                },
                { transaction: t }
            )));
        }

        await operation?.complete({invoiceId});
        return { kind: 'created', invoice: createdInvoice } as const;
    });

    if (transactionResult.kind === 'package-reused') return sendSuccessResponse(res, 200, {
        invoiceId: transactionResult.invoiceId, carePackageId: packagePurchase!.get('id')});
    if (transactionResult.kind === 'agenda-not-found') {
        return sendErrorResponse(res, 404, 'Appuntamento non trovato o non accessibile');
    }
    if (transactionResult.kind === 'patient-mismatch') {
        return sendErrorResponse(res, 422, 'Il paziente della fattura non coincide con quello dell’appuntamento');
    }
    if (transactionResult.kind === 'structure-mismatch') {
        return sendErrorResponse(res, 422, 'Gli appuntamenti selezionati non appartengono alla stessa sede del paziente');
    }
    if (transactionResult.kind === 'cancelled-appointment') {
        return sendErrorResponse(res, 422, 'Un appuntamento annullato non può essere fatturato');
    }
    if (transactionResult.kind === 'complimentary-appointment') {
        return sendErrorResponse(res, 409, 'La seduta è omaggio e non può essere fatturata');
    }
    if (transactionResult.kind === 'waived-no-show') {
        return sendErrorResponse(
            res,
            409,
            'Il no-show è segnato come non addebitabile. Modifica prima la decisione economica.'
        );
    }
    if (transactionResult.kind === 'recurring-event') {
        return sendErrorResponse(
            res,
            422,
            'Prima di fatturare, separa la singola occorrenza dalla serie ricorrente'
        );
    }
    if (transactionResult.kind === 'already-invoiced') {
        return sendErrorResponse(
            res,
            409,
            'Per questo appuntamento è già stata emessa una fattura',
            { invoiceId: transactionResult.invoiceId }
        );
    }
    if (transactionResult.kind === 'future-appointment') {
        return sendErrorResponse(
            res,
            409,
            'Non è possibile fatturare un appuntamento futuro. La fattura sarà disponibile dall’inizio della seduta.',
            { availableAt: transactionResult.availableAt }
        );
    }
    if (transactionResult.kind === 'invalid-financials') {
        return sendErrorResponse(res, 400, transactionResult.message);
    }
    if (transactionResult.kind === 'appointment-overpayment') {
        return sendErrorResponse(
            res,
            409,
            `Gli incassi selezionati (â‚¬ ${transactionResult.paidAmount.toFixed(2)}) superano il totale della fattura (â‚¬ ${transactionResult.invoiceTotal.toFixed(2)}). Correggi gli incassi prima di emettere.`
        );
    }

    const invoice = transactionResult.invoice;

    const invoiceWithLines = await InvoiceScoped.findByPk(invoice.get('id') as string, {
        include: [
            { model: InvoiceProductScoped, as: 'products' },
            { model: InvoiceServiceScoped, as: 'services' },
            { model: InvoiceAgendaEventScoped, as: 'appointmentLinks' }
        ]
    });

    const [decoratedInvoice] = await decorateInvoicesWithPayments(schema, invoiceWithLines ? [invoiceWithLines] : []);
    return sendSuccessResponse(res, 201, packagePurchase ? {...decoratedInvoice, invoiceId: invoice.get('id'), carePackageId: packagePurchase.get('id')} : decoratedInvoice, 'Invoice Created');
});

export const findAllInvoices = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const { InvoiceScoped, InvoiceProductScoped, InvoiceServiceScoped, InvoicePaymentScoped, InvoiceAgendaEventScoped } = getScopedModels(schema);

    const page = Math.max(parseInt((req.query.page as string) ?? '1', 10) || 1, 1);
    const size = Math.min(Math.max(parseInt((req.query.size as string) ?? '10', 10) || 10, 1), 100);
    const paymentState = String(req.query.paymentState ?? 'all');
    const dueState = String(req.query.dueState ?? 'all');
    const month = parseInvoiceMonthFilter(req.query.month);
    const order = invoiceListOrder(req.query.sort, req.query.direction);
    if (!order) return sendErrorResponse(res, 400, 'Ordinamento fatture non valido');
    if (!['all', 'unpaid', 'partial', 'paid', 'void'].includes(paymentState)) {
        return sendErrorResponse(res, 400, 'Filtro stato pagamento non valido');
    }
    if (!['all', 'overdue', 'today', 'next7', 'no_due'].includes(dueState)) {
        return sendErrorResponse(res, 400, 'Filtro scadenza non valido');
    }
    if (month === null) {
        return sendErrorResponse(res, 400, 'Filtro mese non valido');
    }

    const rows = await InvoiceScoped.findAll({
        // Il documento conserva la propria sede anche quando cambia la visibilità dell'anagrafica.
        where: invoiceAccessWhere(req, schema),
        include: [
            { model: InvoiceProductScoped, as: 'products' },
            { model: InvoiceServiceScoped, as: 'services' },
            { model: InvoiceAgendaEventScoped, as: 'appointmentLinks' }
        ],
        order
    });

    const allInvoices = await attachInvoicePatients(req, await decorateInvoicesWithPayments(schema, rows));
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' });
    const next7 = new Date(Date.parse(`${today}T12:00:00.000Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
    const matchesNonMonthFilters = (invoice: Record<string, any>) => {
        if (!invoiceMatchesSearch(invoice, req.query.query)) return false;
        if (paymentState !== 'all' && invoice.paymentStatus !== paymentState) return false;
        if (dueState === 'all') return true;
        if (invoice.balance <= 0 || invoice.paymentStatus === 'void') return false;
        const due = invoice.paymentTerms ? String(invoice.paymentTerms).slice(0, 10) : null;
        if (dueState === 'no_due') return !due;
        if (!due) return false;
        if (dueState === 'overdue') return due < today;
        if (dueState === 'today') return due === today;
        return due > today && due <= next7;
    };
    // Il mese della lista riguarda l'emissione; per gli incassi lo stesso mese viene applicato a
    // paidAt, così un saldo di settembre resta in settembre anche per una fattura di agosto.
    const cashScopeInvoices = allInvoices.filter(matchesNonMonthFilters);
    const filtered = cashScopeInvoices.filter((invoice) =>
        !month || invoiceEmissionMonth(invoice.emissionDate) === month
    );
    const aggregates = filtered.reduce(
        (totals, invoice) => {
            if (invoice.status !== 'void' && invoice.paymentStatus !== 'void') {
                const sign = invoice.documentType === 'nota_di_credito' ? -1 : 1;
                totals.billedTotal += sign * (Number(invoice.invoiceTotal) || 0);
                if (sign > 0) totals.balance += Number(invoice.balance) || 0;
            }
            totals.paidAmount += Number(invoice.paidAmount) || 0;
            return totals;
        },
        { billedTotal: 0, paidAmount: 0, balance: 0, collectedInPeriod: 0, undatedPaidAmount: 0 }
    );
    const cashScopeIds = cashScopeInvoices.map(invoice => invoice.id);
    const paymentRows = cashScopeIds.length ? await InvoicePaymentScoped.findAll({
        where: { invoiceId: { [Op.in]: cashScopeIds }, status: { [Op.in]: ['POSTED', 'CREDIT'] } },
        attributes: ['invoiceId', 'amount', 'paidAt', 'source']
    }) : [];
    const invoicesWithMovements = new Set(paymentRows.map(row => row.get('invoiceId') as string));
    paymentRows.forEach(row => {
        const payment = row.get({ plain: true }) as Record<string, any>;
        if (['PACKAGE', 'CREDIT', 'OPENING_BALANCE'].includes(payment.source)) return;
        const paidAt = payment.paidAt ? String(payment.paidAt).slice(0, 10) : null;
        if (!paidAt) {
            aggregates.undatedPaidAmount += Number(payment.amount) || 0;
        } else if (!month || invoicePaymentMonth(paidAt) === month) {
            aggregates.collectedInPeriod += Number(payment.amount) || 0;
        }
    });
    cashScopeInvoices.forEach(invoice => {
        if (invoice.hasUndatedLegacyPayments && !invoicesWithMovements.has(invoice.id)) {
            aggregates.undatedPaidAmount += Number(invoice.paidAmount) || 0;
        }
    });
    Object.keys(aggregates).forEach((key) => {
        aggregates[key as keyof typeof aggregates] = Math.round(aggregates[key as keyof typeof aggregates] * 100) / 100;
    });
    const invoices = filtered.slice((page - 1) * size, page * size);
    return sendSuccessResponse(
        res,
        200,
        {
            pagination: { length: filtered.length, size, page, lastPage: Math.max(Math.ceil(filtered.length / size), 1) },
            invoices,
            aggregates
        },
        'Fatture caricate correttamente'
    );
});

export const searchInvoices = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const { InvoiceScoped, InvoiceAgendaEventScoped } = getScopedModels(schema);
    const invoices = await InvoiceScoped.findAll({
        where: invoiceAccessWhere(req, schema),
        include: [{ model: InvoiceAgendaEventScoped, as: 'appointmentLinks' }],
        order: [['emissionDate', 'DESC']]
    });

    const decoratedInvoices = await attachInvoicePatients(req, await decorateInvoicesWithPayments(schema, invoices));
    return sendSuccessResponse(
        res,
        200,
        decoratedInvoices.filter((invoice) => invoiceMatchesSearch(invoice, req.query.query)).slice(0, 100),
        'Ricerca completata'
    );
});

export const findOneInvoice = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const { InvoiceScoped, InvoiceProductScoped, InvoiceServiceScoped, InvoiceAgendaEventScoped } = getScopedModels(schema);

    const invoice = await InvoiceScoped.findOne({
        where: { id: req.params.invoiceId, ...invoiceAccessWhere(req, schema) },
        include: [
            { model: InvoiceProductScoped, as: 'products' },
            { model: InvoiceServiceScoped, as: 'services' },
            { model: InvoiceAgendaEventScoped, as: 'appointmentLinks' }
        ]
    });

    if (!invoice) {
        return sendErrorResponse(res, 404, 'Fattura non trovata');
    }

    // Fatture create prima dell'introduzione dello snapshot: si ripiega sui dati correnti
    // dello studio, così la stampa resta completa. Il documento NON viene modificato: il
    // ripiego vale solo per la risposta.
    const plainInvoice = invoice.get({ plain: true }) as unknown as Record<string, unknown>;
    if (!plainInvoice.issuer) {
        const tenant = await Tenant.findByPk(req.user!.tenants[0].id);
        plainInvoice.issuer = tenant ? buildIssuerSnapshot(tenant.get({ plain: true }) as any) : null;
        plainInvoice.issuerIsFallback = true;
    }

    const [decoratedInvoice] = await decorateInvoicesWithPayments(schema, [invoice]);
    if (plainInvoice.issuerIsFallback) decoratedInvoice.issuerIsFallback = true;
    if (plainInvoice.issuer) decoratedInvoice.issuer = plainInvoice.issuer;
    return sendSuccessResponse(res, 200, { invoice: decoratedInvoice }, 'Fattura caricata correttamente');
});

/**
 * Aggiorna una fattura. Se il body include `products`/`services` (anche array vuoto), le righe
 * vengono RIMPIAZZATE interamente e i totali fiscali ricalcolati (stessa logica/validazione di
 * `saveInvoice`, con prezzo/IVA sempre dal catalogo). Se non presenti, aggiorna solo i campi
 * scalari della fattura senza toccare le righe esistenti.
 */
export const updateInvoice = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const {
        InvoiceScoped,
        ProductScoped,
        ServiceScoped,
        InvoiceProductScoped,
        InvoiceServiceScoped,
        InvoicePaymentScoped
    } =
        getScopedModels(schema);
    const id = req.params.invoiceId;

    const existingInvoice = await InvoiceScoped.findOne({
        where: { id, ...invoiceAccessWhere(req, schema) }
    });
    if (!existingInvoice) {
        return sendErrorResponse(res, 404, 'Fattura non trovata');
    }
    if (existingInvoice.carePackageId) return sendErrorResponse(res, 409,
        'La fattura del pacchetto mantiene il prezzo concordato e gli incassi collegati. La rettifica di questo acquisto richiede riconciliazione amministrativa.');
    if (String(existingInvoice.get('status') ?? '').toLowerCase() === 'void') {
        return sendErrorResponse(res, 409, 'Una fattura stornata non può più essere modificata');
    }

    const body = req.body.invoice ?? req.body;
    // Il legame con l'appuntamento nasce esclusivamente nel flusso atomico di saveInvoice:
    // consentirne la modifica con una PUT aggirerebbe lock e controllo uno-a-uno.
    const {
        products: requestedProducts,
        services: requestedServices,
        agendaEventId: _immutableAgendaEventId,
        carePackageId: _immutableCarePackageId,
        appointments: _immutableAppointments,
        structureId: _immutableStructureId,
        paymentDate: _paymentDate,
        status: requestedStatus,
        ...invoiceFields
    } = body;
    if ((requestedProducts !== undefined && !Array.isArray(requestedProducts))
        || (requestedServices !== undefined && !Array.isArray(requestedServices))) {
        return sendErrorResponse(res, 400, 'Le righe prodotto e servizio devono essere elenchi validi');
    }
    // Derived balances/totals and the debtor/document identity cannot be patched directly.
    for (const field of ['invoiceTotal', 'invoiceNet', 'invoiceVAT', 'sellingPrice', 'discSellingPrice',
        'paidAmount', 'balance', 'paymentStatus', 'id', 'createdAt', 'updatedAt', 'issuer',
        'stsSent', 'stsSentAt', 'documentNumber', 'documentYear']) delete invoiceFields[field];
    if ((invoiceFields.patientID !== undefined && invoiceFields.patientID !== existingInvoice.patientID)
        || (invoiceFields.documentType !== undefined && invoiceFields.documentType !== existingInvoice.documentType)) {
        return sendErrorResponse(res, 409, 'Paziente e tipo documento non sono modificabili dopo l’emissione');
    }
    const shouldReplaceLines = Array.isArray(requestedProducts) || Array.isArray(requestedServices);
    const postedPaidAmount = Number(await InvoicePaymentScoped.sum('amount', {
        where: { invoiceId: id, status: 'POSTED' }
    })) || 0;

    // Fiscal cancellation releases appointments while preserving cash and the document link audit.
    if (String(requestedStatus ?? '').toLowerCase() === 'void') {
        await sequelize.transaction(async transaction => {
            if (existingInvoice.patientID) await lockPatientSettlement(schema, existingInvoice.patientID, transaction);
            const invoice = await InvoiceScoped.findOne({
                where: { id, ...invoiceAccessWhere(req, schema) },
                transaction, lock: transaction.LOCK.UPDATE
            });
            if (!invoice || invoice.status === 'void') return;
            const links = await InvoiceAgendaEvent.schema(schema).findAll({
                where: { invoiceId: id, releasedAt: null }, transaction
            });
            const eventIds = [...new Set([...links.map(link => link.agendaEventId), invoice.agendaEventId].filter(Boolean))] as string[];
            if (invoice.agendaEventId && !links.some(link => link.agendaEventId === invoice.agendaEventId)) {
                await InvoiceAgendaEvent.schema(schema).create({
                    invoiceId: id, agendaEventId: invoice.agendaEventId, serviceId: null, releasedAt: new Date()
                }, { transaction });
            }
            if (eventIds.length) {
                await AgendaEvent.schema(schema).findAll({
                    where: { id: { [Op.in]: eventIds } }, order: [['id', 'ASC']],
                    transaction, lock: transaction.LOCK.UPDATE
                });
                await InvoicePaymentScoped.update({ invoiceId: null }, {
                    where: { invoiceId: id, agendaEventId: { [Op.in]: eventIds }, source: { [Op.in]: ['APPOINTMENT', 'PACKAGE', 'CREDIT', 'OPENING_BALANCE'] } }, transaction
                });
                await AgendaEvent.schema(schema).update({ invoiceId: null }, {
                    where: { id: { [Op.in]: eventIds }, invoiceId: id }, transaction
                });
            }
            await InvoiceAgendaEvent.schema(schema).update({ releasedAt: new Date() }, {
                where: { invoiceId: id, releasedAt: null }, transaction
            });
            await invoice.update({ status: 'void', agendaEventId: null }, { transaction });
        });
        const updated = await InvoiceScoped.findByPk(id);
        const [decorated] = await decorateInvoicesWithPayments(schema, updated ? [updated] : []);
        return sendSuccessResponse(res, 200, decorated, 'Documento annullato; gli incassi restano registrati e le sedute tornano da fatturare');
    }
    if (shouldReplaceLines && (existingInvoice.agendaEventId || await InvoiceAgendaEvent.schema(schema).count({
        where: { invoiceId: id, releasedAt: null }
    }) > 0)) {
        return sendErrorResponse(res, 409, 'Per correggere le prestazioni di una fattura collegata a sedute, annulla il documento e riemettilo');
    }
    delete invoiceFields.socialSecuritySnapshot;
    if (invoiceFields.socialSecurityPricingMode !== undefined && !existingInvoice.get('socialSecuritySnapshot'))
        return sendErrorResponse(res, 409, 'Il documento storico mantiene la propria modalità previdenziale');
    if (!shouldReplaceLines && invoiceFields.socialSecurityPricingMode !== undefined) return sendErrorResponse(res, 409, 'La modalità previdenziale richiede il ricalcolo delle righe');
    if (!shouldReplaceLines && ['discountType', 'discountAmount', 'isRivals', 'rivals', 'isCashPro',
        'isTaxWithholding', 'taxWithholding', 'vatNature', 'isStamp', 'stampAmount', 'stampChargedToPatient'].some(field =>
        invoiceFields[field] !== undefined && String(invoiceFields[field] ?? '') !== String(existingInvoice.get(field as any) ?? '')
    )) {
        return sendErrorResponse(res, 409, 'Le modifiche economiche richiedono il ricalcolo delle righe della fattura');
    }

    // Payment state is derived from immutable movements. A direct status write is accepted only
    // for the fiscal lifecycle action `void`; paid/unpaid/partial cannot desynchronise balances.
    let updateData: Record<string, unknown> = {
        ...invoiceFields,
        ...(String(requestedStatus ?? '').toLowerCase() === 'void' ? { status: 'void' } : {})
    };

    const resolveStsUpdate = async (locked: Invoice, transaction: any): Promise<Record<string, unknown>> => {
        if (!Object.hasOwn(invoiceFields, 'stsExpenseTypeCode')) return {};
        const tenant = await Tenant.findByPk(req.user!.tenants[0].id, { transaction });
        const tenantData = tenant?.get({ plain: true }) ?? {};
        const snapshot = locked.get('issuer');
        const settings = getStsFiscalSettings(tenantData);
        const issuer = snapshot ? { ...snapshot, stsIssuerType: snapshot.stsIssuerType ?? settings.stsIssuerType }
            : buildIssuerSnapshot(tenantData);
        const [products, services] = shouldReplaceLines
            ? [requestedProducts ?? [], requestedServices ?? []]
            : await Promise.all([
                InvoiceProductScoped.findAll({ where: { InvoiceId: id }, transaction }),
                InvoiceServiceScoped.findAll({ where: { InvoiceId: id }, transaction })
            ]);
        const code = invoiceStsCodeForSave({ issuer, products, services, stsExpenseTypeCode: invoiceFields.stsExpenseTypeCode },
            settings, invoiceFields.stsExpenseTypeCode);
        // A TS correction must not create an issuer snapshot on a legacy invoice that never had one.
        // Such documents retain the existing display fallback for identity/address/tax regime.
        return { stsExpenseTypeCode: code, ...(snapshot ? { issuer } : {}) };
    };

    if (shouldReplaceLines) {
        const [currentProductRows, currentServiceRows] = await Promise.all([
            InvoiceProductScoped.findAll({where: {InvoiceId: id}, raw: true}),
            InvoiceServiceScoped.findAll({where: {InvoiceId: id}, raw: true})
        ]);
        const existingProductIds = new Set(currentProductRows.map((row: any) => String(row.ProductId)));
        const existingServiceIds = new Set(currentServiceRows.map((row: any) => String(row.ServiceId)));
        const newProductIds = (requestedProducts ?? []).map((line: any) => line?.id)
            .filter((lineId: string) => lineId && !existingProductIds.has(lineId));
        const newServiceIds = (requestedServices ?? []).map((line: any) => line?.id)
            .filter((lineId: string) => lineId && !existingServiceIds.has(lineId));
        const [unavailableProductId, unavailableServiceId] = await Promise.all([
            unavailableCatalogId(
                schema, newProductIds, ProductScoped, ProductStructure, 'productId', existingInvoice.structureId
            ),
            unavailableCatalogId(
                schema, newServiceIds, ServiceScoped, ServiceStructure, 'serviceId', existingInvoice.structureId
            )
        ]);
        if (unavailableProductId) {
            return sendErrorResponse(res, 409, 'Prodotto non disponibile nella sede della fattura');
        }
        if (unavailableServiceId) {
            return sendErrorResponse(res, 409, 'Servizio non disponibile nella sede della fattura');
        }

        const [resolvedProducts, resolvedServices] = await Promise.all([
            resolveCatalogLines(requestedProducts ?? [], ProductScoped),
            resolveCatalogLines(requestedServices ?? [], ServiceScoped)
        ]);
        const { lines: productLines, missingId: missingProductId } = resolvedProducts;
        const { lines: serviceLines, missingId: missingServiceId } = resolvedServices;

        if (resolvedProducts.validationError || resolvedServices.validationError) {
            return sendErrorResponse(res, 400, resolvedProducts.validationError ?? resolvedServices.validationError!);
        }

        if (missingProductId) {
            return sendErrorResponse(res, 400, `Prodotto non trovato nel catalogo: ${missingProductId}`);
        }
        if (missingServiceId) {
            return sendErrorResponse(res, 400, `Servizio non trovato nel catalogo: ${missingServiceId}`);
        }

        // Existing document prices and VAT remain authoritative even if the catalogue changes.
        for (const line of productLines) {
            const saved = currentProductRows.find((row: any) => row.ProductId === line.id) as any;
            if (saved) Object.assign(line, {unitPrice: Number(saved.productPrice), vat: saved.productVat, name: saved.productName});
        }
        for (const line of serviceLines) {
            const saved = currentServiceRows.find((row: any) => row.ServiceId === line.id) as any;
            if (saved) Object.assign(line, {unitPrice: Number(saved.servicePrice), originalUnitPrice: saved.originalServicePrice,
                vat: saved.serviceVat, name: saved.serviceName, socialSecurity: saved.socialSecurity ?? undefined});
        }

        // Il regime da applicare è quello congelato sul documento (`issuer.taxRegime`), non quello
        // corrente dello studio: correggere una fattura del 2025 emessa in forfettario non deve
        // trasformarla in una fattura con IVA solo perché nel frattempo si è passati all'ordinario.
        // Le altre impostazioni (importo bollo, aliquote proposte) restano quelle attuali del tenant.
        const issuerSnapshot = existingInvoice.get('issuer') as { taxRegime?: string | null } | null;
        const issuerTenant = await Tenant.findByPk(req.user!.tenants[0].id);
        const profile = resolveFiscalProfile({
            ...((issuerTenant?.get({ plain: true }) as any) ?? {}),
            taxRegime: issuerSnapshot?.taxRegime ?? (issuerTenant?.get('taxRegime') as string | null),
            socialSecurityFund: (existingInvoice.get('socialSecuritySnapshot') as any)?.policy?.fund ?? issuerTenant?.get('socialSecurityFund'),
            socialSecurityRate: (existingInvoice.get('socialSecuritySnapshot') as any)?.policy?.rate ?? issuerTenant?.get('socialSecurityRate')
        });

        const frozenContribution = existingInvoice.get('socialSecuritySnapshot') as any;
        const mergedFinancialFields = {
            ...(invoiceFields.socialSecurityPricingMode !== undefined || frozenContribution ? {
                socialSecurityPricingMode: invoiceFields.socialSecurityPricingMode ?? frozenContribution.policy.mode,
                withholdingType: invoiceFields.withholdingType ?? frozenContribution?.withholding?.type,
                withholdingCausale: invoiceFields.withholdingCausale ?? frozenContribution?.withholding?.causale
            } : {}),
            discountType: invoiceFields.discountType ?? existingInvoice.get('discountType'),
            discountAmount: invoiceFields.discountAmount ?? existingInvoice.get('discountAmount'),
            isRivals: invoiceFields.isRivals ?? existingInvoice.get('isRivals'),
            rivals: invoiceFields.rivals ?? existingInvoice.get('rivals'),
            isCashPro: invoiceFields.isCashPro ?? existingInvoice.get('isCashPro'),
            isTaxWithholding: invoiceFields.isTaxWithholding ?? existingInvoice.get('isTaxWithholding'),
            taxWithholding: invoiceFields.taxWithholding ?? existingInvoice.get('taxWithholding'),
            vatNature: invoiceFields.vatNature ?? existingInvoice.get('vatNature'),
            isStamp: invoiceFields.isStamp ?? existingInvoice.get('isStamp'),
            stampAmount: invoiceFields.stampAmount ?? existingInvoice.get('stampAmount'),
            stampChargedToPatient:
                invoiceFields.stampChargedToPatient ?? existingInvoice.get('stampChargedToPatient')
        };
        try { if (mergedFinancialFields.socialSecurityPricingMode !== undefined)
            contributionPolicy(profile.socialSecurityFund, mergedFinancialFields.socialSecurityPricingMode, profile.socialSecurityRate); }
        catch (error) { return sendErrorResponse(res, 422, (error as Error).message); }
        if (mergedFinancialFields.socialSecurityPricingMode !== undefined && mergedFinancialFields.isTaxWithholding
            && profile.allowsWithholding && (existingInvoice.get('recipient') as any)?.kind !== 'BUSINESS')
            return sendErrorResponse(res, 422, 'La ritenuta richiede un destinatario sostituto d’imposta');
        const fiscal = applyFiscalRules({
            profile,
            invoiceFields: mergedFinancialFields,
            evalLines: { products: productLines.map(toEvalLine), services: serviceLines.map(toEvalLine) }
        });

        const financialError = validateFinancialInput(
            mergedFinancialFields,
            { products: productLines.map(toEvalLine), services: serviceLines.map(toEvalLine) },
            fiscal.totals
        );
        if (financialError) return sendErrorResponse(res, 400, financialError);

        if (fiscal.totals.invoiceNet + 0.001 < postedPaidAmount) {
            return sendErrorResponse(
                res,
                409,
                'Il nuovo totale della fattura non pu\u00f2 essere inferiore agli incassi gi\u00e0 registrati.'
            );
        }

        updateData = {
            ...updateData,
            ...fiscal.fields,
            ...toPersistedTotals(fiscal.totals),
            fiscalNotes: fiscal.fiscalNotes
        };

        const replaced = await sequelize.transaction(async (t) => {
            if (existingInvoice.patientID) await lockPatientSettlement(schema, existingInvoice.patientID, t);
            const locked = await InvoiceScoped.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
            if (!locked || locked.status === 'void') return false;
            const currentPaid = Number(await InvoicePaymentScoped.sum('amount', {
                where: { invoiceId: id, status: 'POSTED' }, transaction: t
            })) || 0;
            if (fiscal.totals.invoiceNet + 0.009 < currentPaid) return false;
            await InvoiceScoped.update({ ...updateData, ...await resolveStsUpdate(locked, t) }, { where: { id }, transaction: t });
            await InvoiceProductScoped.destroy({ where: { InvoiceId: id }, transaction: t });
            await InvoiceServiceScoped.destroy({ where: { InvoiceId: id }, transaction: t });

            await Promise.all([
                ...productLines.map((line) =>
                    InvoiceProductScoped.create(
                        {
                            InvoiceId: id,
                            ProductId: line.id,
                            quantity: line.quantity,
                            productPrice: line.unitPrice,
                            totalPrice: line.unitPrice * line.quantity,
                            percentageDiscount: line.percentageDiscount,
                            discountAmount: line.discountAmount,
                            productName: line.name,
                            productVat: line.vat
                        },
                        { transaction: t }
                    )
                ),
                ...serviceLines.map((line) =>
                    InvoiceServiceScoped.create(
                        {
                            InvoiceId: id,
                            ServiceId: line.id,
                            quantity: line.quantity,
                            servicePrice: line.unitPrice,
                            originalServicePrice: line.originalUnitPrice ?? null,
                            socialSecurity: line.socialSecurity ?? null,
                            totalPrice: line.unitPrice * line.quantity,
                            percentageDiscount: line.percentageDiscount,
                            discountAmount: line.discountAmount,
                            serviceName: line.name,
                            serviceVat: line.vat
                        },
                        { transaction: t }
                    )
                )
            ]);
            await syncInvoicePaymentStatus(schema, id, t);
            return true;
        });
        if (!replaced) return sendErrorResponse(res, 409, 'La fattura o i suoi incassi sono cambiati: ricarica il documento');
    } else {
        const updated = await sequelize.transaction(async transaction => {
            if (existingInvoice.patientID) await lockPatientSettlement(schema, existingInvoice.patientID, transaction);
            const locked = await InvoiceScoped.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
            if (!locked || locked.status === 'void') return false;
            await locked.update({ ...updateData, ...await resolveStsUpdate(locked, transaction) }, { transaction });
            return true;
        });
        if (!updated) {
            return sendErrorResponse(res, 404, 'Impossibile aggiornare la fattura');
        }
    }

    const updatedInvoice = await InvoiceScoped.findByPk(id, {
        include: [
            { model: InvoiceProductScoped, as: 'products' },
            { model: InvoiceServiceScoped, as: 'services' }
        ]
    });
    const [decoratedInvoice] = await decorateInvoicesWithPayments(schema, updatedInvoice ? [updatedInvoice] : []);
    return sendSuccessResponse(res, 200, decoratedInvoice, 'Fattura aggiornata correttamente');
});

/**
 * Elimina una fattura e le sue righe collegate. In questa architettura multi-schema dinamica
 * non esistono vincoli FK/cascade a livello DB (vedi nota in cima al file): la pulizia delle
 * righe `invoice_products`/`invoice_services` va quindi fatta esplicitamente qui per evitare
 * righe orfane.
 */
export const deleteInvoice = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const { InvoiceScoped, InvoiceProductScoped, InvoiceServiceScoped, InvoicePaymentScoped, InvoiceAgendaEventScoped } = getScopedModels(schema);
    const id = req.params.invoiceId;

    const result = await sequelize.transaction(async transaction => {
        const snapshot = await InvoiceScoped.findOne({ where: { id, ...invoiceAccessWhere(req, schema) }, transaction });
        if (!snapshot) return { kind: 'missing' } as const;
        if (snapshot.patientID) await lockPatientSettlement(schema, snapshot.patientID, transaction);
        const removedInvoice = await InvoiceScoped.findOne({
            where: { id, ...invoiceAccessWhere(req, schema) }, transaction, lock: transaction.LOCK.UPDATE
        });
        if (!removedInvoice) return { kind: 'missing' } as const;
        if (removedInvoice.carePackageId) treasuryError('La fattura del pacchetto non può essere eliminata: conserva il collegamento all’acquisto', 409);
        const linkedAgendaEvent = await AgendaEvent.schema(schema).findOne({
            where: { invoiceId: id }, attributes: ['id'], transaction
        });
        const linkedAppointment = await InvoiceAgendaEventScoped.findOne({
            where: { invoiceId: id }, attributes: ['id'], transaction
        });
        if (linkedAgendaEvent || linkedAppointment) return { kind: 'linked' } as const;
        if (await InvoicePaymentScoped.count({ where: { invoiceId: id }, transaction }) > 0) {
            return { kind: 'history' } as const;
        }
        await InvoiceProductScoped.destroy({ where: { InvoiceId: id }, transaction });
        await InvoiceServiceScoped.destroy({ where: { InvoiceId: id }, transaction });
        await removedInvoice.destroy({ transaction });
        return { kind: 'deleted', removedInvoice } as const;
    });
    if (result.kind === 'missing') return sendErrorResponse(res, 404, 'Fattura non trovata');
    if (result.kind === 'linked') return sendErrorResponse(res, 409, 'Una fattura collegata a sedute non pu? essere eliminata. Utilizza lo storno.');
    if (result.kind === 'history') return sendErrorResponse(res, 409, 'Una fattura con storico incassi non pu? essere eliminata. Utilizza lo storno del documento.');
    return sendSuccessResponse(res, 200, { removedInvoice: result.removedInvoice }, 'Fattura eliminata correttamente');
});

/**
 * Genera il file XML di export per il Sistema Tessera Sanitaria (spese sanitarie detraibili),
 * relativo ai documenti dell'anno fiscale richiesto non ancora inviati e non esclusi
 * (per opposizione del paziente ex D.Lgs. 175/2014).
 *
 * NOTA BENE: l'export prodotto va validato con l'ultimo tracciato ufficiale prima della
 * trasmissione reale al Sistema TS (vedi commenti in `utils/sistemaTS.ts`).
 */
export const exportSistemaTS = asyncHandler(async (req: Request, res: Response) => {
    const schema = req.tenantSchema!;
    const { InvoiceScoped, InvoiceProductScoped, InvoiceServiceScoped } = getScopedModels(schema);
    const year = parseInt((req.query.year as string) ?? `${new Date().getFullYear()}`, 10);
    if (req.query.markAsSent === 'true') return sendErrorResponse(res, 400,
        'Un’esportazione di prova non attesta un invio al Sistema Tessera Sanitaria e non può segnare le fatture come trasmesse.');
    const tenantId = req.user!.tenants[0].id;

    // Serve solo come ripiego per i documenti emessi prima dell'introduzione di `invoice.issuer`:
    // per tutti gli altri l'identificativo dell'erogatore viene letto dallo snapshot del documento.
    const tenant = await Tenant.findByPk(tenantId);
    if (!tenant) {
        return sendErrorResponse(res, 404, 'Struttura/tenant non trovato');
    }

    const invoices = await InvoiceScoped.findAll({
        where: {
            documentYear: year,
            stsExcluded: false,
            stsSent: false,
            ...invoiceAccessWhere(req, schema)
        },
        include: [{ model: InvoiceProductScoped, as: 'products' }, { model: InvoiceServiceScoped, as: 'services' }]
    });

    const records: SistemaTSRecord[] = [];
    const errors: string[] = [];

    for (const invoice of invoices) {
        const patientID = invoice.get('patientID') as string | null;
        if (!patientID) continue;

        const patient = await Patient.schema(schema).findByPk(patientID);
        if (!patient) continue;
        if (patient.get('stsOppositionToDataSending')) continue;
        const recipient = invoice.get('recipient');
        const patientVisible = patientVisibleInStructure(patient, req.access?.structureId);
        if (patientVisible && !patient.get('fiscalCode')) continue;
        const fiscalPatient = patientVisible
            ? patient.get({plain: true})
            : recipient ? {name: recipient.firstName, surname: recipient.lastName, fiscalCode: recipient.taxCode} : null;
        if (!fiscalPatient?.fiscalCode) {
            errors.push(`Fattura ${invoice.get('documentNumber')}/${invoice.get('documentYear')}: destinatario storico non disponibile`);
            continue;
        }

        try {
            records.push(
                buildSistemaTSRecord({
                    invoice: invoice.get({ plain: true }) as any,
                    patient: {...fiscalPatient, stsOppositionToDataSending: false} as any,
                    tenant: tenant.get({ plain: true }) as any
                })
            );
            // The export is a draft only: it never updates the source invoice.
        } catch (err) {
            errors.push(`Fattura ${invoice.get('documentNumber')}/${invoice.get('documentYear')}: ${(err as Error).message}`);
        }
    }

    if (errors.length) return sendErrorResponse(res, 422, errors.join(' '));
    const xml = generateSistemaTSXml(records, year);

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="bozza-sistema-ts-${year}.xml"`);
    return res.status(200).send(xml);
});

interface InvoiceFiscalContext {
    plain: any;
    issuer: InvoiceIssuerSnapshot;
    recipient: InvoiceRecipientSnapshot;
    lines: InvoiceLineLike[];
    decision: ReturnType<typeof resolveFiscalRouting>;
}

/** Carica una fattura e ne risolve snapshot, righe e decisione di instradamento fiscale. */
async function loadInvoiceFiscalContext(
    req: Request
): Promise<{ ok: false; status: number; message: string } | { ok: true; context: InvoiceFiscalContext }> {
    const schema = req.tenantSchema!;
    const { InvoiceScoped, InvoiceProductScoped, InvoiceServiceScoped } = getScopedModels(schema);

    const invoice = await InvoiceScoped.findOne({
        where: { id: req.params.invoiceId, ...invoiceAccessWhere(req, schema) },
        include: [
            { model: InvoiceProductScoped, as: 'products' },
            { model: InvoiceServiceScoped, as: 'services' }
        ]
    });
    if (!invoice) return { ok: false, status: 404, message: 'Fattura non trovata' };

    const plain = invoice.get({ plain: true }) as any;
    const tenant = await Tenant.findByPk(req.user!.tenants[0].id);
    if (!tenant) return { ok: false, status: 404, message: 'Struttura/tenant non trovato' };
    const tenantData = tenant.get({ plain: true }) as any;

    // Snapshot immutabili con ripiego dichiarato sui dati correnti per i documenti legacy.
    const issuer: InvoiceIssuerSnapshot = plain.issuer ?? buildIssuerSnapshot(tenantData);
    let recipient: InvoiceRecipientSnapshot | null = plain.recipient ?? null;
    let patientOpposesTs = false;
    if (plain.patientID) {
        const patient = await Patient.schema(schema).findByPk(plain.patientID);
        if (patient) {
            patientOpposesTs = Boolean(patient.get('stsOppositionToDataSending'));
            if (!recipient && patientVisibleInStructure(patient, req.access?.structureId)) {
                recipient = buildRecipientSnapshot(patient.get({ plain: true }) as any);
            }
        }
    }
    if (!recipient) return { ok: false, status: 422, message: 'Destinatario del documento mancante: impossibile determinare l’instradamento.' };

    const lines: InvoiceLineLike[] = [
        ...(plain.products ?? []).map((line: any): InvoiceLineLike => ({
            kind: 'PRODUCT', name: line.productName, vat: line.productVat,
            quantity: line.quantity, unitPrice: line.productPrice
        })),
        ...(plain.services ?? []).map((line: any): InvoiceLineLike => ({
            kind: 'SERVICE', name: line.serviceName, vat: line.serviceVat,
            quantity: line.quantity, unitPrice: line.servicePrice
        }))
    ];

    const stsSettings = getStsFiscalSettings(tenantData);
    const decision = resolveFiscalRouting({
        documentType: String(plain.documentType ?? 'fattura') as any,
        recipient: {
            kind: recipient.kind,
            hasVatNumber: Boolean(recipient.vatNumber),
            taxCode: recipient.taxCode,
            sdiCode: recipient.sdiCode,
            pec: recipient.pec
        },
        lines: invoiceRoutingLines(lines),
        patientOpposesTs,
        stsIssuerConfigured: Boolean(stsSettings.stsIssuerType),
        stsExpenseTypeResolved: true
    });

    return { ok: true, context: { plain, issuer, recipient, lines, decision } };
}

/** Anteprima dell'instradamento fiscale di un documento (canale, motivo, blocchi). */
export const getFiscalRouting = asyncHandler(async (req: Request, res: Response) => {
    const result = await loadInvoiceFiscalContext(req);
    if (!result.ok) return sendErrorResponse(res, result.status, result.message);
    const { decision, plain } = result.context;
    const sdiPayload = decision.channels.includes('SDI') ? buildSdiPayloadFromInvoice(plain) : null;
    return sendSuccessResponse(res, 200, {
        documentId: plain.id,
        documentNumber: plain.documentNumber != null ? `${plain.documentNumber}/${plain.documentYear}` : null,
        ruleVersion: decision.ruleVersion,
        channels: decision.channels,
        sdi: decision.sdi,
        sts: decision.sts,
        blocks: [...decision.blocks, ...(sdiPayload?.errors ?? [])],
        warnings: decision.warnings,
        needsHealthcareClassification: decision.needsHealthcareClassification,
        canDownloadFatturaPa: Boolean(sdiPayload?.xml && sdiPayload.errors.length === 0)
    });
});

export const exportFatturaPa = asyncHandler(async (req: Request, res: Response) => {
    const result = await loadInvoiceFiscalContext(req);
    if (!result.ok) return sendErrorResponse(res, result.status, result.message);
    const { plain, decision } = result.context;

    if (!decision.channels.includes('SDI')) {
        if (!decision.sdi.required) {
            return sendErrorResponse(res, 409, `Questo documento non è destinato allo SDI. ${decision.sdi.reason} ${decision.sts.reason}`.trim());
        }
        return sendErrorResponse(res, 422, decision.blocks.join(' ') || 'Dati insufficienti per la trasmissione SDI.');
    }

    const payload = buildSdiPayloadFromInvoice(plain);
    if (!payload.xml || payload.errors.length) return sendErrorResponse(res, 422, payload.errors.join(' '));

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="fattura-pa-${plain.documentNumber ?? 'bozza'}-${plain.documentYear ?? ''}.xml"`);
    return res.status(200).send(payload.xml);
});

export default {
    saveInvoice,
    findEligibleAppointments,
    findAllInvoices,
    searchInvoices,
    findOneInvoice,
    updateInvoice,
    deleteInvoice,
    exportSistemaTS,
    exportFatturaPa,
    getFiscalRouting
};
