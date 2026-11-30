const { WorkloadStudyEntry, WorkloadEmployee, Employee, Department, sequelize } = require('../models');
const { Op } = require('sequelize');

const A_FIELDS = Array.from({ length: 31 }, (_, i) => `a${String(i + 1).padStart(2, '0')}`);

function computeNonZeroAvg(record) {
    const nums = [];
    for (const f of A_FIELDS) {
        const raw = record?.[f];
        if (raw !== undefined && raw !== null && String(raw).trim() !== '' && String(raw).trim() !== '-') {
            const num = Number(raw);
            if (!Number.isNaN(num) && num !== 0) {
                nums.push(num);
            }
        }
    }
    if (nums.length === 0) return 0;
    const sum = nums.reduce((acc, v) => acc + v, 0);
    return Number((sum / nums.length).toFixed(2));
}

function matchesStudyType(dept, studyType) {
    if (!dept) return false;
    const name = (dept.departmentname || '').toUpperCase().trim();
    const acr = (dept.acronym || '').toUpperCase().trim();
    const combined = `${name} ${acr}`;

    const isTraineeDept = Boolean(dept.isTrain) || /^T[\s._-]?[A-Z]/i.test(name);
    const wantTrainee = studyType.endsWith('-trainee');
    if (wantTrainee !== isTraineeDept) {
        return false;
    }

    const baseType = studyType.replace(/-trainee$/, '');
    if (baseType === 'preparatory') {
        return /(BLOW|CARD|DRAW|DRG|FORMER|LF|COMB|SIMPLEX|SX|PREP)/i.test(combined);
    }
    if (baseType === 'sider') {
        return /(SIDER|SPG)/i.test(combined);
    }
    if (baseType === 'auto') {
        return /(AUTO|\bAC\b|WIND)/i.test(combined);
    }
    return true;
}

// @desc    List saved study entries (Entry No & Entry Date) for a studyType + nextEntryNo
// @route   GET /api/workload-study/:studyType
exports.getStudyEntryList = async (req, res) => {
    try {
        const { studyType } = req.params;

        const rows = await WorkloadStudyEntry.findAll({
            where: { studyType },
            attributes: [
                'entryNo',
                [sequelize.fn('MAX', sequelize.col('entryDate')), 'entryDate'],
                [sequelize.fn('COUNT', sequelize.col('id')), 'employeeCount'],
            ],
            group: ['entryNo'],
            order: [['entryNo', 'DESC']],
        });

        const formatted = rows.map((r) => ({
            entryNo: Number(r.getDataValue('entryNo')),
            entryDate: r.getDataValue('entryDate'),
            employeeCount: Number(r.getDataValue('employeeCount')),
        }));

        const maxNo = formatted.length > 0 ? Math.max(...formatted.map((r) => r.entryNo)) : 0;

        res.status(200).json({
            success: true,
            studyType,
            nextEntryNo: maxNo + 1,
            data: formatted,
        });
    } catch (error) {
        console.error('Error fetching study entry list:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching study entries',
            error: error.message,
        });
    }
};

// @desc    Get employees & any saved values for a study entry (new or existing)
// @route   GET /api/workload-study/:studyType/details?entryNo=...&entryDate=...&showAll=false
exports.getStudyEntryDetails = async (req, res) => {
    try {
        const { studyType } = req.params;
        const { entryNo, showAll } = req.query;

        const enrolledEmployees = await WorkloadEmployee.findAll({
            where: { status: 'Active' },
            include: [
                {
                    model: Employee,
                    as: 'employee',
                    required: true,
                    attributes: ['id', 'curEmployeeCode', 'firstName', 'lastName', 'isHostel', 'departmentId'],
                    include: [
                        {
                            model: Department,
                            as: 'department',
                            attributes: ['id', 'departmentname', 'acronym', 'isTrain'],
                        },
                    ],
                },
            ],
            order: [['id', 'ASC']],
        });

        const includeAll = String(showAll) === 'true';
        const filteredEmployees = includeAll
            ? enrolledEmployees
            : enrolledEmployees.filter((item) => matchesStudyType(item.employee?.department, studyType));

        const savedMap = new Map();
        if (entryNo) {
            const savedRows = await WorkloadStudyEntry.findAll({
                where: {
                    studyType,
                    entryNo: Number(entryNo),
                },
            });
            for (const row of savedRows) {
                savedMap.set(row.employeeId, row);
            }
        }

        const rows = filteredEmployees.map((item) => {
            const emp = item.employee;
            const saved = savedMap.get(emp.id);
            const fullName = [emp.firstName, emp.lastName].filter(Boolean).join(' ').trim();

            const entryObj = {
                employeeId: emp.id,
                ticketNo: emp.curEmployeeCode || '-',
                empName: fullName || '-',
                ho: emp.isHostel ? 'H' : 'O',
                dept: emp.department?.acronym || emp.department?.departmentname || '-',
            };

            for (const f of A_FIELDS) {
                const val = saved?.[f];
                entryObj[f] = val !== undefined && val !== null && String(val).trim() !== '' ? String(val) : '0';
            }
            entryObj.avg = saved ? computeNonZeroAvg(entryObj) : 0;

            return entryObj;
        });

        res.status(200).json({
            success: true,
            studyType,
            count: rows.length,
            data: rows,
        });
    } catch (error) {
        console.error('Error fetching study entry details:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching study entry employees',
            error: error.message,
        });
    }
};

// @desc    Save or update study entry rows for a studyType + entryNo + entryDate
// @route   POST /api/workload-study/:studyType/save
exports.saveStudyEntry = async (req, res) => {
    try {
        const { studyType } = req.params;
        const { entryNo, entryDate, entries } = req.body;

        if (!entryNo || !entryDate) {
            return res.status(400).json({ success: false, message: 'entryNo and entryDate are required' });
        }
        if (!Array.isArray(entries) || entries.length === 0) {
            return res.status(400).json({ success: false, message: 'entries array is required' });
        }

        let savedCount = 0;
        for (const item of entries) {
            if (!item.employeeId) continue;

            const payload = {
                studyType,
                entryNo: Number(entryNo),
                entryDate,
                employeeId: item.employeeId,
            };
            for (const f of A_FIELDS) {
                const raw = item[f];
                payload[f] = raw !== undefined && raw !== null && String(raw).trim() !== '' ? String(raw).trim() : '0';
            }
            payload.avg = computeNonZeroAvg(payload);

            const existing = await WorkloadStudyEntry.findOne({
                where: {
                    studyType,
                    entryNo: Number(entryNo),
                    employeeId: item.employeeId,
                },
            });

            if (existing) {
                await existing.update(payload);
            } else {
                await WorkloadStudyEntry.create(payload);
            }
            savedCount++;
        }

        res.status(200).json({
            success: true,
            message: `Saved ${savedCount} study records for Entry No ${entryNo}`,
            count: savedCount,
        });
    } catch (error) {
        console.error('Error saving study entry:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while saving study entry',
            error: error.message,
        });
    }
};

const STUDY_REPORT_TYPE_MAP = {
    'Preparatory Study Report Monthly Abstract': 'preparatory',
    'Preparatory Training Study Report Monthly Abstract': 'preparatory-trainee',
    'Sider Study Report Monthly Abstract': 'sider',
    'Sider Training Study Report Monthly Abstract': 'sider-trainee',
    'Auto Study Report Monthly Abstract': 'auto',
    'Auto Training Study Report Monthly Abstract': 'auto-trainee',
    'Doffer Study Report Monthly Abstract': 'doffer',
    'Doffer Training Study Report Monthly Abstract': 'doffer-trainee',
};

// @desc    Get Monthly Abstract Study Report (grouped by Hostel/Outsider -> Department, with AVG of A01..A10)
// @route   GET /api/workload-study/report/monthly-abstract?toDate=YYYY-MM-DD&reportType=...&departmentId=all|1,2
exports.getStudyMonthlyAbstractReport = async (req, res) => {
    try {
        const { toDate, reportType, departmentId } = req.query;

        if (!toDate) {
            return res.status(400).json({ success: false, message: 'toDate query parameter is required (YYYY-MM-DD)' });
        }
        if (!reportType) {
            return res.status(400).json({ success: false, message: 'reportType query parameter is required' });
        }

        const studyType = STUDY_REPORT_TYPE_MAP[reportType] || reportType;
        const d = new Date(toDate);
        const startOfMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;

        const empWhere = {};
        if (departmentId && departmentId !== 'all') {
            const deptIds = String(departmentId)
                .split(',')
                .map((id) => Number(id.trim()))
                .filter((id) => Number.isInteger(id) && id > 0);
            if (deptIds.length === 1) {
                empWhere.departmentId = deptIds[0];
            } else if (deptIds.length > 1) {
                empWhere.departmentId = { [Op.in]: deptIds };
            }
        }

        const studyEntries = await WorkloadStudyEntry.findAll({
            where: {
                studyType,
                entryDate: {
                    [Op.between]: [startOfMonth, toDate],
                },
            },
            include: [
                {
                    model: Employee,
                    as: 'employee',
                    where: Object.keys(empWhere).length ? empWhere : undefined,
                    required: true,
                    attributes: ['id', 'curEmployeeCode', 'firstName', 'lastName', 'isHostel', 'departmentId'],
                    include: [
                        {
                            model: Department,
                            as: 'department',
                            attributes: ['id', 'departmentname', 'acronym'],
                        },
                    ],
                },
            ],
        });

        // Aggregate A01..A10 numeric values per employee across the month
        const empMap = new Map();
        for (const entry of studyEntries) {
            const emp = entry.employee;
            if (!emp) continue;

            if (!empMap.has(emp.id)) {
                const fullName = [emp.firstName, emp.lastName].filter(Boolean).join(' ').trim();
                empMap.set(emp.id, {
                    employeeId: emp.id,
                    ticketNo: emp.curEmployeeCode || '-',
                    empName: fullName || '-',
                    isHostel: Boolean(emp.isHostel),
                    groupType: emp.isHostel ? 'HOSTEL' : 'OUTSIDER',
                    deptName: emp.department?.departmentname || emp.department?.acronym || '-',
                    values: [],
                });
            }

            const bucket = empMap.get(emp.id);
            for (const f of A_FIELDS) {
                const raw = entry[f];
                if (raw !== undefined && raw !== null && String(raw).trim() !== '' && String(raw).trim() !== '-') {
                    const num = Number(raw);
                    if (!Number.isNaN(num) && num !== 0) {
                        bucket.values.push(num);
                    }
                }
            }
        }

        const list = Array.from(empMap.values())
            .filter((item) => item.values.length > 0)
            .sort((a, b) => {
                if (a.isHostel !== b.isHostel) return a.isHostel ? -1 : 1;
                const deptCmp = a.deptName.localeCompare(b.deptName);
                if (deptCmp !== 0) return deptCmp;
                return a.empName.localeCompare(b.empName);
            })
            .map((item, idx) => {
                const sum = item.values.reduce((acc, v) => acc + v, 0);
                const avg = sum / item.values.length;
                return {
                    slNo: idx + 1,
                    employeeId: item.employeeId,
                    ticketNo: item.ticketNo,
                    empName: item.empName,
                    groupType: item.groupType,
                    deptName: item.deptName,
                    avg: Number(avg.toFixed(2)),
                };
            });

        res.status(200).json({
            success: true,
            reportType,
            studyType,
            toDate,
            count: list.length,
            data: list,
        });
    } catch (error) {
        console.error('Error generating study monthly abstract report:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while generating study monthly abstract report',
            error: error.message,
        });
    }
};
