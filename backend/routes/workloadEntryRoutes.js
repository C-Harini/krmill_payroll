const express = require('express');
const router = express.Router();
const {
    getWorkloadEntriesByDate,
    saveWorkloadEntries,
    getWorkloadEntryDates,
    getWorkloadReport,
} = require('../controllers/workloadEntryController');

router.get('/dates', getWorkloadEntryDates);
router.get('/report', getWorkloadReport);
router.get('/', getWorkloadEntriesByDate);
router.post('/save', saveWorkloadEntries);

module.exports = router;
