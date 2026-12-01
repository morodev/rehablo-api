'use strict';
module.exports={
 async up(queryInterface){const {migratePatientHistory}=await import('../../dist/database/standardMigrations.js');await migratePatientHistory(queryInterface.sequelize);},
 async down(){throw new Error('Patient clinical history must be retained. Use a reviewed corrective migration.');}
};
