'use strict';
module.exports = {
    async up(queryInterface) {
        const {migrateVisitWorkspaces} = await import('../../dist/database/standardMigrations.js');
        await migrateVisitWorkspaces(queryInterface.sequelize);
    },
    async down() {
        throw new Error('Clinical visits must be retained. Use a reviewed corrective migration.');
    }
};
