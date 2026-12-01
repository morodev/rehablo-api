import type {Sequelize,Transaction} from 'sequelize';
import {quoteTenantSchema} from '../../../database/migrationTypes.js';
/** New patient-scoped resource. Existing notes, paths, problems and defaults remain unchanged. */
export async function migratePatientHistoryTenant(database:Sequelize,schema:string,transaction:Transaction):Promise<void>{
 const p=quoteTenantSchema(schema);
 await database.query(`CREATE TABLE IF NOT EXISTS ${p}.clinical_patient_histories (
 "patientId" UUID PRIMARY KEY REFERENCES ${p}.patients(id),version INTEGER NOT NULL DEFAULT 1,
 "updatedByUserId" UUID NOT NULL,data JSONB NOT NULL,
 "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),"updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW())`,{transaction});
}
