import type {Sequelize, Transaction} from 'sequelize';
import {quoteTenantSchema} from './migrationTypes.js';

/** Existing patients deliberately default to all tenant sites; origin and clinical records stay intact. */
export async function migratePatientVisibilityTenant(database: Sequelize, schema: string, transaction: Transaction): Promise<void> {
    const prefix = quoteTenantSchema(schema);
    await database.query(`ALTER TABLE ${prefix}."patients"
        ADD COLUMN IF NOT EXISTS "visibleStructureIds" UUID[] NULL DEFAULT NULL
        CHECK ("visibleStructureIds" IS NULL OR
            (cardinality("visibleStructureIds") > 0 AND array_position("visibleStructureIds", NULL) IS NULL))`, {transaction});
    await database.query(`CREATE INDEX IF NOT EXISTS "patients_visible_structures_idx"
        ON ${prefix}."patients" USING GIN ("visibleStructureIds")`, {transaction});
}
