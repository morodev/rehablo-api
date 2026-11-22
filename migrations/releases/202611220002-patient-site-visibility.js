'use strict';

module.exports = {
    async up(queryInterface) {
        const {migratePatientVisibility} = await import('../../dist/database/standardMigrations.js');
        await migratePatientVisibility(queryInterface.sequelize);
    },
    async down() {
        throw new Error('Patient site visibility must be retained. Use a reviewed corrective migration.');
    }
};
