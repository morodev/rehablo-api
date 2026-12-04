import type {Sequelize, Transaction} from 'sequelize';
import {quoteTenantSchema} from '../../../database/migrationTypes.js';

export async function migrateVisitWorkspaceTenant(database: Sequelize, schema: string, transaction: Transaction) {
    const tenant = quoteTenantSchema(schema);
    await database.query(`CREATE TABLE IF NOT EXISTS ${tenant}.clinical_visit_workspaces (
        "carePathId" UUID NOT NULL REFERENCES ${tenant}.care_paths(id),
        "authorUserId" UUID NOT NULL,
        version INTEGER NOT NULL CHECK (version > 0),
        data JSONB NOT NULL,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY ("carePathId", "authorUserId")
    )`, {transaction});
}
