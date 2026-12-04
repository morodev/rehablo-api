'use strict';
module.exports = {
    async up(queryInterface) {
        const {migrateFirstVisitDrafts} = await import('../../dist/database/standardMigrations.js');
        await migrateFirstVisitDrafts(queryInterface.sequelize);
    },
    async down() {
        throw new Error('First visit drafts must be retained. Use a reviewed corrective migration.');
    }
};
