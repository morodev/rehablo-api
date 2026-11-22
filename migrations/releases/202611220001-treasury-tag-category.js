'use strict';

module.exports = {
    async up(queryInterface) {
        const {migrateTreasuryTagCategory} = await import('../../dist/database/standardMigrations.js');
        await migrateTreasuryTagCategory(queryInterface.sequelize);
    },
    async down() {
        throw new Error('Treasury tag category links must be retained. Use a reviewed corrective migration.');
    }
};
