import crypto from 'crypto';
import { AppError } from '../../middleware/errorHandler';

export type SupportedDocumentFormat = 'PDF' | 'DOCX' | 'DOC';

export interface FileValidationResult {
  valid: boolean;
  detectedFormat: SupportedDocumentFormat;
  mimeType: string;
  hasActiveContent?: boolean;
  securityFlags: string[];
}

export class FileSecurityService {
  private signedUrlSecret = process.env.SIGNED_URL_SECRET!;

  /**
   * 1. Magic-Byte Inspection (File Signature Verification)
   * Never trust client-provided Content-Type or file extension.
   */
  validateFileSignature(buffer: Buffer): FileValidationResult {
    if (!buffer || buffer.length < 8) {
      throw new AppError(400, 'File is empty or truncated', 'INVALID_FILE_SIZE');
    }

    const headerHex = buffer.subarray(0, 8).toString('hex').toUpperCase();
    const securityFlags: string[] = [];

    // 1. Prohibited Executable / Script Check
    // MZ (Windows PE / DLL / EXE)
    if (headerHex.startsWith('4D5A')) {
      throw new AppError(400, 'Malicious executable file signature detected', 'EXECUTABLE_PROHIBITED');
    }
    // #! (Shell script)
    if (headerHex.startsWith('2321')) {
      throw new AppError(400, 'Script file signature detected', 'SCRIPT_PROHIBITED');
    }
    // ELF (Linux executable)
    if (headerHex.startsWith('7F454C46')) {
      throw new AppError(400, 'Linux binary file signature detected', 'BINARY_PROHIBITED');
    }

    // 2. Validate Allowed Formats
    // PDF: %PDF- (0x25 0x50 0x44 0x46)
    if (headerHex.startsWith('25504446')) {
      const activeContent = this.inspectPdfActiveContent(buffer);
      if (activeContent.hasActiveContent) {
        securityFlags.push(...activeContent.flags);
      }

      return {
        valid: true,
        detectedFormat: 'PDF',
        mimeType: 'application/pdf',
        hasActiveContent: activeContent.hasActiveContent,
        securityFlags,
      };
    }

    // DOCX / Office Open XML: PK.. (0x50 0x4B 0x03 0x04)
    if (headerHex.startsWith('504B0304')) {
      return {
        valid: true,
        detectedFormat: 'DOCX',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        securityFlags,
      };
    }

    // Legacy DOC: D0 CF 11 E0 A1 B1 1A E1 (OLECF)
    if (headerHex.startsWith('D0CF11E0A1B11AE1')) {
      return {
        valid: true,
        detectedFormat: 'DOC',
        mimeType: 'application/msword',
        securityFlags,
      };
    }

    throw new AppError(
      400,
      'Unsupported document format. Only valid PDF, DOCX, and DOC documents are allowed.',
      'UNSUPPORTED_DOCUMENT_FORMAT'
    );
  }

  /**
   * 2. PDF Active Content & Exploit Inspection
   * Scans for JavaScript directives, Launch actions, and embedded files in PDF buffer.
   */
  inspectPdfActiveContent(buffer: Buffer): { hasActiveContent: boolean; flags: string[] } {
    const content = buffer.toString('latin1');
    const flags: string[] = [];

    if (content.includes('/JavaScript') || content.includes('/JS ')) {
      flags.push('EMBEDDED_JAVASCRIPT_DETECTED');
    }
    if (content.includes('/Launch')) {
      flags.push('LAUNCH_ACTION_DETECTED');
    }
    if (content.includes('/EmbeddedFiles')) {
      flags.push('EMBEDDED_FILES_DETECTED');
    }

    return {
      hasActiveContent: flags.length > 0,
      flags,
    };
  }

  /**
   * 3. Short-Lived HMAC Signed URL Generator (60-second TTL)
   */
  generateSignedDownloadUrl(documentId: string, ttlSeconds = 60): {
    signedUrl: string;
    expiresAt: number;
    signature: string;
  } {
    const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
    const dataToSign = `doc:${documentId}:exp:${expiresAt}`;
    const signature = crypto
      .createHmac('sha256', this.signedUrlSecret)
      .update(dataToSign)
      .digest('hex');

    const signedUrl = `/api/cv/${documentId}/stream?sig=${signature}&exp=${expiresAt}`;
    return {
      signedUrl,
      expiresAt,
      signature,
    };
  }

  /**
   * 4. Verify Signed URL Signature and Expiration
   */
  verifySignedDownloadUrl(documentId: string, signature: string, expiresAt: number): boolean {
    const now = Math.floor(Date.now() / 1000);
    if (now > expiresAt) {
      return false; // Expired
    }

    const dataToSign = `doc:${documentId}:exp:${expiresAt}`;
    const expected = crypto
      .createHmac('sha256', this.signedUrlSecret)
      .update(dataToSign)
      .digest('hex');

    try {
      return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
    } catch {
      return false;
    }
  }
}

export const fileSecurityService = new FileSecurityService();
