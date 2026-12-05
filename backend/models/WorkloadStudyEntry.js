module.exports = (sequelize, DataTypes) => {
    const aFields = {};
    for (let i = 1; i <= 31; i++) {
        const key = `a${String(i).padStart(2, '0')}`;
        aFields[key] = {
            type: DataTypes.STRING(50),
            allowNull: false,
            defaultValue: '0',
        };
    }

    const WorkloadStudyEntry = sequelize.define('WorkloadStudyEntry', {
        id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true,
        },
        studyType: {
            type: DataTypes.STRING(50),
            allowNull: false,
            comment: 'preparatory, preparatory-trainee, sider, sider-trainee, auto, auto-trainee',
        },
        entryNo: {
            type: DataTypes.INTEGER,
            allowNull: false,
        },
        entryDate: {
            type: DataTypes.DATEONLY,
            allowNull: false,
        },
        employeeId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: {
                model: 'employees',
                key: 'id',
            },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
        },
        ...aFields,
        avg: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0.00,
            comment: 'Average of non-zero values across a01-a31',
        },
    }, {
        tableName: 'workload_study_entries',
        timestamps: true,
        indexes: [
            {
                unique: true,
                fields: ['studyType', 'entryNo', 'employeeId'],
                name: 'uniq_study_type_entry_emp',
            },
            {
                fields: ['studyType', 'entryDate'],
                name: 'idx_study_type_date',
            },
        ],
    });

    WorkloadStudyEntry.associate = (models) => {
        WorkloadStudyEntry.belongsTo(models.Employee, {
            foreignKey: 'employeeId',
            as: 'employee',
        });
    };

    return WorkloadStudyEntry;
};
