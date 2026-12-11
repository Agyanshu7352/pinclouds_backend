// ============================================================================
// Pinclouds — Platform Admin Bulk Candidate Import Controller
// ============================================================================

import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { importService } from './services/import.service';
import { AppError } from '../../middleware/errorHandler';
import { createAuditLog } from '../../utils/audit';

export const importController = {
  /**
   * Download Candidate Import Template (.xlsx)
   */
  async downloadTemplate(_req: Request, res: Response, next: NextFunction) {
    try {
      const buffer = importService.generateTemplateBuffer();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="pinclouds_candidate_import_template.xlsx"'
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  },

  /**
   * Step 1: Upload Excel/CSV spreadsheet & Inspect Structure
   */
  async uploadSpreadsheet(req: Request, res: Response, next: NextFunction) {
    try {
      const file = req.file;
      if (!file) {
        throw new AppError(400, 'Please upload a spreadsheet file (.xlsx, .xls, .csv)');
      }

      const ext = path.extname(file.originalname).toLowerCase();
      if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
        throw new AppError(400, 'Invalid file format. Only .xlsx, .xls, and .csv files are supported');
      }

      // Parse headers, rows, and auto-mapping
      const parseResult = importService.parseUploadedFile(file.buffer, file.originalname);

      // Save file to vault storage for durable asynchronous reference
      const storageDir = path.join(process.cwd(), 'vault-storage', 'imports');
      if (!fs.existsSync(storageDir)) {
        fs.mkdirSync(storageDir, { recursive: true });
      }

      const tempId = path.parse(file.originalname).name + '-' + Date.now();
      const storagePath = path.join(storageDir, `${tempId}${ext}`);
      fs.writeFileSync(storagePath, file.buffer);

      // Create import job record
      const job = await importService.createImportJob({
        sourceType: ext === '.csv' ? 'CSV' : 'EXCEL',
        originalFilename: file.originalname,
        storagePath,
        createdById: req.auth!.userId,
      });

      // Save raw parsed rows in a temporary file associated with the job
      const rowsCachePath = path.join(storageDir, `${job.id}.rows.json`);
      fs.writeFileSync(rowsCachePath, JSON.stringify(parseResult.rawRows));

      res.status(201).json({
        importJobId: job.id,
        originalFilename: file.originalname,
        fileSizeBytes: file.size,
        totalRows: parseResult.totalRows,
        headers: parseResult.headers,
        suggestedMappings: parseResult.suggestedMappings,
        sampleRows: parseResult.sampleRows,
      });
    } catch (err) {
      next(err);
    }
  },

  /**
   * Step 2 & 3: Map Columns & Validate / Preview
   */
  async validateMapping(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { fieldMappings, rows: suppliedRows } = req.body;

      if (!fieldMappings || typeof fieldMappings !== 'object') {
        throw new AppError(400, 'Field mappings object is required');
      }

      let rowsToValidate = suppliedRows;
      if (!rowsToValidate || rowsToValidate.length === 0) {
        // Read cached parsed rows from disk
        const rowsCachePath = path.join(process.cwd(), 'vault-storage', 'imports', `${id}.rows.json`);
        if (fs.existsSync(rowsCachePath)) {
          const rawRows = JSON.parse(fs.readFileSync(rowsCachePath, 'utf8'));
          rowsToValidate = rawRows.map((r: any) => importService.mapRawRow(r, fieldMappings));
        } else {
          throw new AppError(400, 'Import rows not found. Please upload file again');
        }
      }

      const validationResult = await importService.validateImportRows(id, rowsToValidate);

      res.json(validationResult);
    } catch (err) {
      next(err);
    }
  },

  /**
   * Step 4 & 5: Execute Asynchronous Import
   */
  async executeImport(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const { dedupStrategy = 'SKIP_EXISTING', fieldMappings, rows: suppliedRows } = req.body;

      let rowsToProcess = suppliedRows;
      if (!rowsToProcess || rowsToProcess.length === 0) {
        const rowsCachePath = path.join(process.cwd(), 'vault-storage', 'imports', `${id}.rows.json`);
        if (fs.existsSync(rowsCachePath)) {
          const rawRows = JSON.parse(fs.readFileSync(rowsCachePath, 'utf8'));
          rowsToProcess = rawRows.map((r: any) =>
            fieldMappings ? importService.mapRawRow(r, fieldMappings) : r
          );
        } else {
          throw new AppError(400, 'Import rows not found. Please re-upload spreadsheet');
        }
      }

      const result = await importService.executeImportJob(id, {
        dedupStrategy,
        fieldMappings,
        rows: rowsToProcess,
        adminId: req.auth!.userId,
        adminIp: req.ip,
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  /**
   * List past import jobs
   */
  async listJobs(req: Request, res: Response, next: NextFunction) {
    try {
      const page = Number(req.query.page) || 1;
      const limit = Number(req.query.limit) || 20;
      const status = req.query.status as string;

      const result = await importService.listImportJobs({ page, limit, status });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  /**
   * Get single import job status and statistics
   */
  async getJob(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const job = await importService.getImportJob(id);
      res.json(job);
    } catch (err) {
      next(err);
    }
  },

  /**
   * Get failed rows and validation errors
   */
  async getErrorReport(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const report = await importService.getErrorReport(id);
      res.json(report);
    } catch (err) {
      next(err);
    }
  },

  /**
   * Download CSV error report
   */
  async exportErrorReportCsv(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const csvContent = await importService.generateErrorReportCsv(id);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="import_errors_${id}.csv"`);
      res.send(csvContent);
    } catch (err) {
      next(err);
    }
  },

  /**
   * Cancel an ongoing import job
   */
  async cancelJob(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;
      const cancelled = await importService.cancelImportJob(id, req.auth!.userId, req.ip);
      res.json(cancelled);
    } catch (err) {
      next(err);
    }
  },
};

