import {DataTypes, Model} from 'sequelize';
import {sequelize} from '../../../config/database.js';
import type {VisitData} from '../services/firstVisit.policy.js';

export class FirstVisitDraft extends Model {
    declare carePathId: string;
    declare authorUserId: string;
    declare version: number;
    declare data: VisitData;
    declare createdAt: Date;
}

FirstVisitDraft.init({
    carePathId: {type: DataTypes.UUID, primaryKey: true},
    authorUserId: {type: DataTypes.UUID, primaryKey: true},
    version: {type: DataTypes.INTEGER, allowNull: false},
    data: {type: DataTypes.JSONB, allowNull: false}
}, {sequelize, modelName: 'clinicalFirstVisitDraft', tableName: 'clinical_first_visit_drafts'});
