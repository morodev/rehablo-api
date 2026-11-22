import assert from 'node:assert/strict';
import {it} from 'node:test';
import {migrateTreasuryTagCategoryTenant} from './treasuryTagCategoryMigration.js';
import {requiredMigrationNames} from './migrationStatus.js';
import {migrateTreasuryTagCategory, provisionTenantSchema, reconcileTenantSchemas} from './standardMigrations.js';

const release = '202611220001-treasury-tag-category.js';
const schema = 'rehablo_' + 'a'.repeat(32);

it('adds a nullable tag category link and index in the same tenant without rewriting existing data', async () => {
    const statements: string[] = [], transaction = {} as any;
    const database = {query: async (sql: string, options: any) => {
        assert.equal(options.transaction, transaction);
        statements.push(sql);
        return [];
    }} as any;
    await migrateTreasuryTagCategoryTenant(database, schema, transaction);
    assert.equal(statements.length, 2);
    assert.match(statements[0], new RegExp(`ALTER TABLE "${schema}"\\."treasury_tags"`));
    assert.match(statements[0], /ADD COLUMN IF NOT EXISTS "businessCategoryId" UUID NULL/);
    assert.ok(statements[0].includes(`REFERENCES "${schema}"."treasury_categories"("id") ON DELETE RESTRICT`));
    assert.ok(statements[1].includes(`ON "${schema}"."treasury_tags" ("businessCategoryId")`));
    assert.ok(statements.every(sql => !/\b(?:UPDATE|DELETE FROM|INSERT INTO|DROP|DEFAULT)\b/.test(sql)));
    assert.ok(statements.every(sql => !/treasury_(?:movements|movement_tags|classifications)/.test(sql)));
    assert.ok(requiredMigrationNames.includes(release));
    const count = statements.length;
    for (const invalid of ['public', 'another_tenant', schema + '"; DROP SCHEMA public; --']) {
        await assert.rejects(migrateTreasuryTagCategoryTenant(database, invalid, transaction), /Invalid tenant schema/);
    }
    assert.equal(statements.length, count, 'Unsafe schemas must fail before any query');
});

function fixture(failIndex = false) {
    const transaction = {} as any, calls: string[] = [];
    const names = new Set<string>(requiredMigrationNames.filter(name => name !== release));
    const database: any = {
        transaction: async (work: any) => {
            const before = [...names];
            try {return await work(transaction);}
            catch (error) {names.clear(); before.forEach(name => names.add(name)); throw error;}
        },
        getQueryInterface: () => ({sequelize: database}),
        query: async (sql: string, options: any = {}) => {
            calls.push(sql);
            if (sql === 'SELECT id FROM public.tenants ORDER BY id') return [[{id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'}]];
            if (sql.includes('SELECT t.id, c.oid IS NOT NULL')) return [[{id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', hasMetadata: true}]];
            if (sql.includes('to_regclass')) return [[{registry: schema + '.SequelizeMeta'}]];
            if (sql.startsWith('SELECT name FROM public.')) return [requiredMigrationNames.map(name => ({name}))];
            if (sql.startsWith('SELECT name FROM')) return [[...names].map(name => ({name}))];
            assert.equal(options.transaction, transaction);
            if (failIndex && sql.includes('CREATE INDEX IF NOT EXISTS "treasury_tags_category_idx"')) throw new Error('Cannot create tag category index');
            if (sql.startsWith('INSERT INTO') && options.replacements?.name) names.add(options.replacements.name);
            return [[]];
        }
    };
    return {database, transaction, names, calls};
}

it('registers the additive release once and leaves historical migrations and money untouched', async () => {
    const f = fixture();
    await migrateTreasuryTagCategory(f.database);
    assert.ok(f.names.has(release));
    assert.ok(f.calls.some(sql => sql.startsWith('ALTER TABLE') && sql.includes('"treasury_tags"')));
    assert.ok(f.calls.every(sql => !sql.includes('schema_migrations') && !/^(UPDATE|DELETE)/.test(sql)));
    assert.ok(f.calls.every(sql => !/treasury_(?:movements|movement_tags|classifications)/.test(sql)));
    f.calls.length = 0;
    await migrateTreasuryTagCategory(f.database);
    assert.ok(f.calls.every(sql => !sql.includes('treasury_tags')));
});

it('does not record a release when adding its index fails', async () => {
    const f = fixture(true);
    await assert.rejects(migrateTreasuryTagCategory(f.database), /Cannot create tag category index/);
    assert.equal(f.names.has(release), false);
    assert.ok(f.calls.every(sql => !sql.startsWith('INSERT INTO')));
});

it('includes tag category links in tenant provisioning and reconciliation of preceding API tenants', async () => {
    const f = fixture();
    await provisionTenantSchema(f.database, schema, f.transaction);
    assert.ok(f.names.has(release));
    const previous = fixture();
    assert.equal(await reconcileTenantSchemas(previous.database), 1);
    assert.ok(previous.names.has(release));
    assert.equal(await reconcileTenantSchemas(previous.database), 0);
});
