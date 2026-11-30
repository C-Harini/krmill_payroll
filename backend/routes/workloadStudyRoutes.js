const express = require('express');
const router = express.Router();
const {
    getStudyEntryList,
    getStudyEntryDetails,
    saveStudyEntry,
    getStudyMonthlyAbstractReport,
} = require('../controllers/workloadStudyController');

router.get('/report/monthly-abstract', getStudyMonthlyAbstractReport);
router.get('/:studyType', getStudyEntryList);
router.get('/:studyType/details', getStudyEntryDetails);
router.post('/:studyType/save', saveStudyEntry);

module.exports = router;
