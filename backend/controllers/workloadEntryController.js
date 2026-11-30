const { WorkloadDailyEntry, WorkloadEmployee, Employee, Department, Category, EmploymentType, WorkloadMaster } = require('../models');
const { Op } = require('sequelize');

// Helper to compute the first day of the current month (YYYY-MM-01)
function getFirstDayOfCurrentMonth(dateStr) {
    const d = new Date(dateStr);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}-01`;
}

// @desc    Get all distinct dates where workload entries have been made
// @route   GET /api/workload-entries/dates
exports.getWorkloadEntryDates = async (req, res) => {
    try {
        const dates = await WorkloadDailyEntry.findAll({
            attributes: [
                [WorkloadDailyEntry.sequelize.fn('DISTINCT', WorkloadDailyEntry.sequelize.col('entryDate')), 'entryDate'],
                [WorkloadDailyEntry.sequelize.fn('COUNT', WorkloadDailyEntry.sequelize.col('id')), 'entryCount'],
            ],
            group: ['entryDate'],
            order: [['entryDate', 'DESC']],
        });

        const formatted = dates.map((d) => ({
            date: d.getDataValue('entryDate'),
            count: d.getDataValue('entryCount'),
        }));

        res.status(200).json({
            success: true,
            data: formatted,
        });
    } catch (error) {
        console.error('Error fetching workload entry dates:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching entry dates',
            error: error.message,
        });
    }
};

// @desc    Get all workload entries for a given date
// @route   GET /api/workload-entries?date=YYYY-MM-DD
exports.getWorkloadEntriesByDate = async (req, res) => {
    try {
        const { date } = req.query;
        if (!date) {
            return res.status(400).json({ success: false, message: 'date query parameter is required (YYYY-MM-DD)' });
        }

        // 1. Get all enrolled workload employees
        const enrolledEmployees = await WorkloadEmployee.findAll({
            where: { status: 'Active' },
            include: [
                {
                    model: Employee,
                    as: 'employee',
                    attributes: [
                        'id',
                        'curEmployeeCode',
                        'firstName',
                        'lastName',
                        'dateOfJoining',
                        'experience',
                        'isHostel',
                    ],
                    include: [
                        {
                            model: Department,
                            as: 'department',
                            attributes: ['id', 'departmentname', 'acronym'],
                        },
                        {
                            model: Category,
                            as: 'category',
                            attributes: ['id', 'categoryName', 'categoryCode'],
                        },
                    ],
                },
            ],
            order: [['id', 'ASC']],
        });

        const employeeIds = enrolledEmployees.map((e) => e.employeeId);

        // 2. Fetch existing daily entries for this selected date
        const existingEntries = await WorkloadDailyEntry.findAll({
            where: {
                entryDate: date,
                employeeId: { [Op.in]: employeeIds },
            },
        });

        const currentEntryMap = new Map();
        for (const entry of existingEntries) {
            currentEntryMap.set(entry.employeeId, entry);
        }

        // 3. Previous month boundary check:
        // Any date within the current month must NOT be considered as previous workload.
        // Prv.WL strictly fetches the latest entry strictly BEFORE the 1st day of the selected month.
        const firstDayOfThisMonth = getFirstDayOfCurrentMonth(date);

        const previousEntries = await WorkloadDailyEntry.findAll({
            where: {
                employeeId: { [Op.in]: employeeIds },
                entryDate: { [Op.lt]: firstDayOfThisMonth },
            },
            order: [['entryDate', 'DESC']],
        });

        const prevEntryMap = new Map();
        for (const p of previousEntries) {
            if (!prevEntryMap.has(p.employeeId)) {
                prevEntryMap.set(p.employeeId, p);
            }
        }

        // 4. Format each employee row matching the exact required headers
        const rows = enrolledEmployees.map((item, index) => {
            const emp = item.employee || {};
            const dept = emp.department || {};
            const cat = emp.category || {};
            const fullName = [emp.firstName, emp.lastName].filter(Boolean).join(' ').trim();

            const curEntry = currentEntryMap.get(emp.id);
            const prvEntry = prevEntryMap.get(emp.id);

            // Previous workload and salary
            const prvWl = prvEntry && prvEntry.currentWorkload ? prvEntry.currentWorkload : '-';
            const prvSal = prvEntry && prvEntry.currentSalary ? Number(prvEntry.currentSalary) : '-';

            // Current workload and salary
            const curWl = curEntry && curEntry.currentWorkload ? curEntry.currentWorkload : '-';
            const curSal = curEntry && curEntry.currentSalary !== undefined ? Number(curEntry.currentSalary) : 0;
            const wasteEffi = curEntry && curEntry.wasteEfficiency !== undefined ? Number(curEntry.wasteEfficiency) : 0;
            const targetVal = curEntry && curEntry.target ? curEntry.target : '-';

            return {
                id: curEntry ? curEntry.id : null,
                workloadEmployeeId: item.id,
                employeeId: emp.id,
                slno: index + 1,
                ticketNumber: emp.curEmployeeCode || '-',
                empName: fullName || '-',
                dept: dept.acronym || dept.departmentname || '-',
                category: emp.isHostel ? 'H' : (cat.categoryCode || cat.categoryName || 'O'),
                dateOfJoining: emp.dateOfJoining || '-',
                experience: emp.experience || '-',
                target: targetVal,
                previousWorkload: prvWl,
                previousSalary: prvSal,
                currentWorkload: curWl,
                currentSalary: curSal,
                wasteEfficiency: wasteEffi,
            };
        });

        res.status(200).json({
            success: true,
            date,
            count: rows.length,
            data: rows,
        });
    } catch (error) {
        console.error('Error fetching workload entries:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching workload daily entries',
            error: error.message,
        });
    }
};

// @desc    Batch save or update workload daily entries for a date
// @route   POST /api/workload-entries/save
exports.saveWorkloadEntries = async (req, res) => {
    try {
        const { date, entries } = req.body;

        if (!date) {
            return res.status(400).json({ success: false, message: 'date is required (YYYY-MM-DD)' });
        }

        if (!Array.isArray(entries) || entries.length === 0) {
            return res.status(400).json({ success: false, message: 'entries array is required' });
        }

        let savedCount = 0;

        for (const item of entries) {
            if (!item.employeeId) continue;

            // Find or initialize record for this date and employee
            let record = await WorkloadDailyEntry.findOne({
                where: {
                    entryDate: date,
                    employeeId: item.employeeId,
                },
            });

            const curWl = item.currentWorkload && item.currentWorkload !== '-' ? item.currentWorkload.trim() : null;
            const curSal = item.currentSalary !== undefined && item.currentSalary !== null && item.currentSalary !== '-' ? Number(item.currentSalary) : 0;

            if (record) {
                record.currentWorkload = curWl;
                record.currentSalary = curSal;
                record.wasteEfficiency = 0;
                record.target = '-';
                if (item.workloadMasterId) record.workloadMasterId = item.workloadMasterId;
                await record.save();
                savedCount++;
            } else {
                await WorkloadDailyEntry.create({
                    entryDate: date,
                    employeeId: item.employeeId,
                    workloadMasterId: item.workloadMasterId || null,
                    currentWorkload: curWl,
                    currentSalary: curSal,
                    wasteEfficiency: 0,
                    target: '-',
                });
                savedCount++;
            }
        }

        res.status(200).json({
            success: true,
            message: `Successfully saved ${savedCount} workload entry records for ${date}`,
            count: savedCount,
        });
    } catch (error) {
        console.error('Error saving workload entries:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while saving workload daily entries',
            error: error.message,
        });
    }
};

// Format date helper: DD-MM-YYYY
function formatDisplayDate(dateStr) {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
}

// @desc    Get workload department report data for a given date, reportType, and department
// @route   GET /api/workload-entries/report?toDate=YYYY-MM-DD&reportType=...&departmentId=all|123
exports.getWorkloadReport = async (req, res) => {
    try {
        const { toDate, reportType, departmentId } = req.query;

        if (!toDate) {
            return res.status(400).json({ success: false, message: 'toDate query parameter is required (YYYY-MM-DD)' });
        }
        if (!reportType) {
            return res.status(400).json({ success: false, message: 'reportType query parameter is required' });
        }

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

        const enrolledEmployees = await WorkloadEmployee.findAll({
            where: { status: 'Active' },
            include: [
                {
                    model: Employee,
                    as: 'employee',
                    where: Object.keys(empWhere).length ? empWhere : undefined,
                    required: true,
                    attributes: [
                        'id',
                        'curEmployeeCode',
                        'firstName',
                        'lastName',
                        'dateOfJoining',
                        'experience',
                        'isHostel',
                        'departmentId',
                        'employmentTypeId',
                    ],
                    include: [
                        {
                            model: Department,
                            as: 'department',
                            attributes: ['id', 'departmentname', 'acronym'],
                        },
                        {
                            model: EmploymentType,
                            as: 'employmentType',
                            attributes: ['id', 'name'],
                        },
                        {
                            model: Category,
                            as: 'category',
                            attributes: ['id', 'categoryName', 'categoryCode'],
                        },
                    ],
                },
            ],
            order: [['id', 'ASC']],
        });

        const employeeIds = enrolledEmployees.map((e) => e.employeeId);
        if (employeeIds.length === 0) {
            return res.status(200).json({
                success: true,
                reportType,
                isRevised: reportType.includes('Revised'),
                toDate,
                count: 0,
                data: [],
            });
        }

        // Entries on the selected toDate
        const currentEntries = await WorkloadDailyEntry.findAll({
            where: {
                entryDate: toDate,
                employeeId: { [Op.in]: employeeIds },
            },
            include: [
                {
                    model: WorkloadMaster,
                    as: 'workloadMaster',
                    attributes: ['id', 'workloadName', 'reportName', 'side', 'salary'],
                },
            ],
        });

        const currentMap = new Map();
        for (const entry of currentEntries) {
            currentMap.set(entry.employeeId, entry);
        }

        // Most recent prior entry strictly before toDate (determines New Join vs Revised)
        const priorEntries = await WorkloadDailyEntry.findAll({
            where: {
                employeeId: { [Op.in]: employeeIds },
                entryDate: { [Op.lt]: toDate },
            },
            include: [
                {
                    model: WorkloadMaster,
                    as: 'workloadMaster',
                    attributes: ['id', 'workloadName', 'reportName', 'side', 'salary'],
                },
            ],
            order: [['entryDate', 'DESC']],
        });

        const priorMap = new Map();
        for (const entry of priorEntries) {
            if (!priorMap.has(entry.employeeId)) {
                priorMap.set(entry.employeeId, entry);
            }
        }

        const isEmployeeList = reportType === 'WorkLoad Employee List';
        const isRevised = reportType.includes('Revised');
        const is100Only = reportType.includes('100%');
        const wantHostel = reportType.includes('(Hostel');
        const wantOutsider = reportType.includes('(Outsider');
        const wantStaff = reportType.includes('-Staff)');

        const formatWL = (entry) => {
            if (!entry) return '-';
            const m = entry.workloadMaster;
            if (m && Number(m.side) > 0) {
                return `${Number(m.side)}%`;
            }
            if (m && m.reportName && m.reportName !== '-') {
                return m.reportName;
            }
            return entry.currentWorkload || '-';
        };

        const rows = [];

        for (const item of enrolledEmployees) {
            const emp = item.employee;
            if (!emp) continue;

            const curEntry = currentMap.get(emp.id);
            const prvEntry = priorMap.get(emp.id);

            if (!isEmployeeList) {
                // Must have a workload entry on the selected toDate
                if (!curEntry || !curEntry.currentWorkload) continue;

                // Hostel vs Outsider filter
                const empIsHostel = Boolean(emp.isHostel);
                if (wantHostel && !empIsHostel) continue;
                if (wantOutsider && empIsHostel) continue;

                // Staff vs Worker filter
                const empTypeName = (emp.employmentType?.name || '').toLowerCase();
                const empIsStaff = empTypeName.includes('staff');
                if (wantStaff && !empIsStaff) continue;
                if (!wantStaff && empIsStaff) continue;

                // New Join (first-time entry) vs Revised (has prior entry)
                if (isRevised && !prvEntry) continue;
                if (!isRevised && prvEntry) continue;

                // 100% filter
                if (is100Only) {
                    const sideVal = Number(curEntry.workloadMaster?.side || 0);
                    const wlText = (curEntry.currentWorkload || '').toUpperCase();
                    if (sideVal !== 100 && !wlText.includes('100%')) continue;
                }
            }

            const dept = emp.department || {};
            const fullName = [emp.firstName, emp.lastName].filter(Boolean).join(' ').trim();
            const activeEntry = curEntry || prvEntry || null;

            rows.push({
                employeeId: emp.id,
                ticketNo: emp.curEmployeeCode || '-',
                empName: fullName || '-',
                dept: dept.acronym || dept.departmentname || '-',
                doj: formatDisplayDate(emp.dateOfJoining),
                experience: emp.experience || '-',
                category: emp.isHostel ? 'Hostel' : 'Outsider',
                employmentType: emp.employmentType?.name || '-',
                presentWL: formatWL(activeEntry),
                salary: activeEntry ? Number(activeEntry.currentSalary || 0) : 0,
                existingWL: formatWL(prvEntry),
                existingSalary: prvEntry ? Number(prvEntry.currentSalary || 0) : 0,
                revisedWL: formatWL(curEntry),
                revisedSalary: curEntry ? Number(curEntry.currentSalary || 0) : 0,
            });
        }

        const numberedRows = rows.map((row, idx) => ({
            slNo: idx + 1,
            ...row,
        }));

        res.status(200).json({
            success: true,
            reportType,
            isRevised,
            toDate,
            count: numberedRows.length,
            data: numberedRows,
        });
    } catch (error) {
        console.error('Error generating workload report:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while generating workload report',
            error: error.message,
        });
    }
};
