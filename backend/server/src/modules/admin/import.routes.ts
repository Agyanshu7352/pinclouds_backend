// ============================================================================
// Pinclouds — Platform Admin Bulk Candidate Import Routes
// ============================================================================

import { Router } from 'express';
import multer from 'multer';
import { importController } from './import.controller';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
});

// Download candidate spreadsheet template (.xlsx)
router.get('/template', importController.downloadTemplate);

// Upload Excel/CSV spreadsheet & inspect headers/sample rows
router.post('/upload', upload.single('file'), importController.uploadSpreadsheet);

// Map columns, validate candidate data & generate preview
router.post('/:id/validate', importController.validateMapping);

// Execute asynchronous candidate ingestion
router.post('/:id/execute', importController.executeImport);

// List import jobs
router.get('/', importController.listJobs);

// Get single import job status & progress
router.get('/:id', importController.getJob);

// Get failed records / row-level error report
router.get('/:id/errors', importController.getErrorReport);

// Download CSV error report
router.get('/:id/export-errors', importController.exportErrorReportCsv);

// Cancel ongoing import job
router.post('/:id/cancel', importController.cancelJob);

export default router;

