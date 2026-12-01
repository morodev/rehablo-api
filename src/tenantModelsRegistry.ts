import { registerTenantScopedModel } from './utils/tenantSchema.js';

import {CarePath,CarePathMember,ClinicalRecord,EvaluationTemplate,EvaluationPreference,ClinicalOperation,ClinicalAudit,ClinicalPublication,ClinicalHomeFeedback,PatientClinicalHistory} from './modules/clinical/models/clinical.model.js';
import Patient from './modules/patients/models/patient.model.js';
import {PatientContactFollowUp} from './modules/patients/models/patientContactFollowUp.model.js';
import {PatientSettlementOperation} from './modules/patients/models/patientSettlementOperation.model.js';
import {FinancialOperation} from './modules/administration/models/financialOperation.model.js';
import {TREASURY_CLASSIFICATION_MODELS} from './modules/administration/models/treasuryClassification.model.js';
import { registerProductsServicesAssociations, Category, Product, ProductStructure, Service, ServiceStructure } from './modules/products-services/models/index.js';
import { registerInvoiceAssociations, Invoice, InvoiceProduct, InvoiceService, InvoicePayment, InvoiceAgendaEvent } from './modules/invoice/models/index.js';
import EventType from './modules/agenda/models/eventType.model.js';
import EventTypeStructure from './modules/agenda/models/eventTypeStructure.model.js';
import AgendaEvent from './modules/agenda/models/agendaEvent.model.js';
import AppointmentReminderDelivery from './modules/agenda/models/appointmentReminderDelivery.model.js';
import AgendaEventException from './modules/agenda/models/agendaEventException.model.js';
import TimeOffRequest from './modules/agenda/models/timeOffRequest.model.js';
import TimeOffStatusHistory from './modules/agenda/models/timeOffStatusHistory.model.js';
import { registerConfigurationAssociations, Dashboard, Widget } from './modules/configuration/models/index.js';
import { registerProtocolAssociations, ProtocolInstance, ProtocolPhaseInstance, ProtocolExerciseLog } from './modules/protocols/models/index.js';
import {
    registerHumanBodyAssociations,
    HumanBodyArea,
    HumanBodyPoint,
    HumanBodyEvent,
    HumanBodySymptom,
    HumanBodyArticularity,
    HumanBodyStrength,
    HumanBodyQuestionnaire,
    HumanBodyQuestion,
    HumanBodyAnswer,
    HumanBodyQuestionnaireInstance,
    HumanBodyAnswerInstance,
    UserScaleInstance,
    UserAnswer,
    TestInstance
} from './modules/human-body/models/index.js';
import { registerEvaluationAssociations, Evaluation } from './modules/evaluations/models/index.js';
import { registerMeasurementAssociations, Observation, DeviceConnection, RawFile } from './modules/measurements/models/index.js';
import {
    registerNotesAssociations,
    Note,
    NoteAssignment,
    NoteImage,
    Reminder,
    ReminderAlertState,
    ReminderAssignment
} from './modules/notes/models/index.js';
import PatientPortalAudit from './modules/patient-portal/models/patientPortalAudit.model.js';
import PatientAppointmentRequest from './modules/patient-portal/models/patientAppointmentRequest.model.js';
import PatientSharedDocument from './modules/patient-portal/models/patientSharedDocument.model.js';
import ReminderExternalDelivery from './modules/notes/models/reminderExternalDelivery.model.js';
import { PatientCreditMovement } from './modules/administration/models/patientCreditMovement.model.js';
import { ADMINISTRATION_MODELS } from './modules/administration/models/index.js';
import { ACTIVITIES_MODELS, registerActivitiesAssociations } from './modules/activities/models/index.js';

/**
 * Registers every tenant-scoped model (i.e. living in the dynamic "rehablo_<tenantId>" schema)
 * for associations, explicit provisioning, and schema verification tooling.
 * Registration alone never changes a production schema.
 */
let registered = false;
export function registerTenantModels(): void {
    if (registered) return;
    registered = true;
    registerHumanBodyAssociations();
    registerProtocolAssociations();
    // Must run after `registerHumanBodyAssociations()`: it adds the `Evaluation` -> symptoms/
    // articularities/strengths/questionnaires/scales/tests associations on top of those models.
    registerEvaluationAssociations();
    registerProductsServicesAssociations();
    EventType.hasMany(EventTypeStructure, {foreignKey: 'eventTypeId', as: 'structureAvailabilities', onDelete: 'CASCADE'});
    EventTypeStructure.belongsTo(EventType, {foreignKey: 'eventTypeId'});
    registerInvoiceAssociations();
    registerConfigurationAssociations();
    registerMeasurementAssociations();
    registerNotesAssociations();
    registerActivitiesAssociations();

    registerTenantScopedModel(Patient);
    registerTenantScopedModel(PatientContactFollowUp);
    registerTenantScopedModel(PatientSettlementOperation);
    registerTenantScopedModel(FinancialOperation);
    // Evaluation references `patients` (FK) and is in turn referenced by the human-body instance
    // tables below (FK), so it must be synced right after Patient and before those tables.
    registerTenantScopedModel(Evaluation);
    // Observation (misure canoniche): riferisce patientId/metricCode come colonne logiche, nessuna
    // FK cross-schema, quindi l'ordine relativo non è vincolante.
    registerTenantScopedModel(Observation);
    // DeviceConnection (connessioni ai dispositivi del centro, con credenziali cifrate).
    registerTenantScopedModel(DeviceConnection);
    // RawFile (F0.1): file grezzo originale di un import/upload. `Observation.rawFileId` lo referenzia
    // in modo logico; nessun vincolo di ordine di sync richiesto (nessuna FK cross-tabella reale).
    registerTenantScopedModel(RawFile);
    registerTenantScopedModel(Note);
    registerTenantScopedModel(NoteAssignment);
    registerTenantScopedModel(NoteImage);
    registerTenantScopedModel(Reminder);
    registerTenantScopedModel(ReminderAssignment);
    registerTenantScopedModel(ReminderAlertState);
    registerTenantScopedModel(ReminderExternalDelivery);
    for (const model of ACTIVITIES_MODELS) registerTenantScopedModel(model);
    registerTenantScopedModel(PatientPortalAudit);
    registerTenantScopedModel(PatientAppointmentRequest);
    registerTenantScopedModel(PatientSharedDocument);
    for (const model of [CarePath,CarePathMember,ClinicalRecord,EvaluationTemplate,EvaluationPreference,ClinicalOperation,ClinicalAudit,ClinicalPublication,ClinicalHomeFeedback,PatientClinicalHistory]) registerTenantScopedModel(model);
    for (const model of ADMINISTRATION_MODELS) registerTenantScopedModel(model);
    for (const model of TREASURY_CLASSIFICATION_MODELS) registerTenantScopedModel(model);
    registerTenantScopedModel(PatientCreditMovement);
    registerTenantScopedModel(Category);
    registerTenantScopedModel(Product);
    registerTenantScopedModel(ProductStructure);
    registerTenantScopedModel(Service);
    registerTenantScopedModel(ServiceStructure);
    registerTenantScopedModel(Invoice);
    registerTenantScopedModel(InvoiceProduct);
    registerTenantScopedModel(InvoiceService);
    registerTenantScopedModel(InvoicePayment);
    registerTenantScopedModel(InvoiceAgendaEvent);
    registerTenantScopedModel(EventType);
    registerTenantScopedModel(EventTypeStructure);
    registerTenantScopedModel(AgendaEvent);
    registerTenantScopedModel(AppointmentReminderDelivery);
    registerTenantScopedModel(AgendaEventException);
    registerTenantScopedModel(TimeOffRequest);
    registerTenantScopedModel(TimeOffStatusHistory);
    registerTenantScopedModel(Dashboard);
    registerTenantScopedModel(Widget);

    registerTenantScopedModel(ProtocolInstance);
    registerTenantScopedModel(ProtocolPhaseInstance);
    registerTenantScopedModel(ProtocolExerciseLog);

    registerTenantScopedModel(HumanBodyArea);
    registerTenantScopedModel(HumanBodyPoint);
    registerTenantScopedModel(HumanBodyEvent);
    registerTenantScopedModel(HumanBodySymptom);
    registerTenantScopedModel(HumanBodyArticularity);
    registerTenantScopedModel(HumanBodyStrength);
    registerTenantScopedModel(HumanBodyQuestionnaire);
    registerTenantScopedModel(HumanBodyQuestion);
    registerTenantScopedModel(HumanBodyAnswer);
    registerTenantScopedModel(HumanBodyQuestionnaireInstance);
    registerTenantScopedModel(HumanBodyAnswerInstance);
    registerTenantScopedModel(UserScaleInstance);
    registerTenantScopedModel(UserAnswer);
    registerTenantScopedModel(TestInstance);
}
