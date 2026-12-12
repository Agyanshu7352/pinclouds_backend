// ============================================================================
// Pinclouds — CV & Ingestion Express Routes
// ============================================================================

import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../middleware/authenticate';
import { requireAccountType, requirePermission } from '../../middleware/authorize';
import {
  listAdminCvs,
  uploadCvBatch,
  getIngestionProgress,
  importBatch,
  searchCvs,
  getCvById,
  getDownloadUrl,
  downloadFile,
  getDossier,
  generateOutreach,
  jdSearch,
  getCvUploadInfo,
  submitCvUpload,
} from './cv.controller';

const router = Router();

// Multer: in-memory storage (CV files and spreadsheets)
const cvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 64 * 1024 * 1024 },
});

const spreadsheetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

// ---------------------------------------------------------------------------
// Admin — CV listing
// ---------------------------------------------------------------------------
router.get(
  '/admin/cvs',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  listAdminCvs
);

// ---------------------------------------------------------------------------
// Admin — CV batch upload
// ---------------------------------------------------------------------------
router.post(
  '/admin/cvs',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  cvUpload.array('files', 100),
  uploadCvBatch
);

// ---------------------------------------------------------------------------
// Admin — Ingestion progress
// ---------------------------------------------------------------------------
router.get(
  '/admin/ingestion/progress/:batchId',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  getIngestionProgress
);

// ---------------------------------------------------------------------------
// Admin — Excel import batch
// ---------------------------------------------------------------------------
router.post(
  '/admin/candidates/import-batch',
  authenticate,
  requireAccountType('PLATFORM_ADMIN'),
  spreadsheetUpload.single('file'),
  importBatch
);

// ---------------------------------------------------------------------------
// Recruiter — CV search
// ---------------------------------------------------------------------------
router.get(
  '/recruiter/cvs/search',
  authenticate,
  requirePermission('candidate:search'),
  searchCvs
);

// ---------------------------------------------------------------------------
// Recruiter — Get single CV
// ---------------------------------------------------------------------------
router.get(
  '/recruiter/cvs/:id',
  authenticate,
  requirePermission('candidate:view'),
  getCvById
);

// ---------------------------------------------------------------------------
// Recruiter — Generate download URL
// ---------------------------------------------------------------------------
router.post(
  '/recruiter/cvs/:id/download-url',
  authenticate,
  requirePermission('candidate:view'),
  getDownloadUrl
);

// ---------------------------------------------------------------------------
// Recruiter — Candidate dossier (GET + POST)
// ---------------------------------------------------------------------------
router.get(
  '/recruiter/candidates/:id/dossier',
  authenticate,
  requirePermission('candidate:view'),
  getDossier
);
router.post(
  '/recruiter/candidates/:id/dossier',
  authenticate,
  requirePermission('candidate:view'),
  getDossier
);

// ---------------------------------------------------------------------------
// Recruiter — Outreach generation
// ---------------------------------------------------------------------------
router.post(
  '/recruiter/candidates/:id/outreach',
  authenticate,
  requirePermission('candidate:contact'),
  generateOutreach
);

// ---------------------------------------------------------------------------
// Recruiter — JD-based search
// ---------------------------------------------------------------------------
router.post(
  '/recruiter/jd-search',
  authenticate,
  requirePermission('candidate:search'),
  jdSearch
);

// ---------------------------------------------------------------------------
// Files — Signed download proxy
// ---------------------------------------------------------------------------
router.get(
  '/files/download',
  authenticate,
  requirePermission('candidate:view'),
  downloadFile
);

// ---------------------------------------------------------------------------
// Public — CV upload via magic token
// ---------------------------------------------------------------------------
router.get('/public/upload-cv/:token', getCvUploadInfo);
router.post(
  '/public/upload-cv/:token',
  cvUpload.single('file'),
  submitCvUpload
);

export default router;
