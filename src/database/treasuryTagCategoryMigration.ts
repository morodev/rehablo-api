import type {Sequelize, Transaction} from 'sequelize';
import {quoteTenantSchema} from './migrationTypes.js';

/** Optional catalogue association only: existing tags and movement metadata are not rewritten. */
export async function migrateTreasuryTagCategoryTenant(database: Sequelize, schema: string, transaction: Transaction): Promise<void> {
    const prefix = quoteTenantSchema(schema);
    await database.query(`ALTER TABLE ${prefix}."treasury_tags"
        ADD COLUMN IF NOT EXISTS "businessCategoryId" UUID NULL
        REFERENCES ${prefix}."treasury_categories"("id") ON DELETE RESTRICT`, {transaction});
    await database.query(`CREATE INDEX IF NOT EXISTS "treasury_tags_category_idx"
        ON ${prefix}."treasury_tags" ("businessCategoryId")`, {transaction});
}
