import crypto from 'crypto';
import { config } from '../config';

const MESS_QR_DOMAIN = 'HMS_MESS_QR_V2';
export const MESS_QR_PASS_TYPE = 'MESS_VERIFICATION_PASS';

export interface MessQrSignInput {
  studentId: string;
  jntuNo: string;
  passToken: string;
  issuedAt: string;
  validUntil: string;
}

export interface MessQrPayload extends MessQrSignInput {
  version: string;
  type: string;
  studentName?: string;
  roomNumber?: string;
  blockName?: string;
  signature: string;
}

export interface MessQrVerifyResult {
  valid: boolean;
  payload?: MessQrPayload;
  errorCode?: 'INVALID_FORMAT' | 'UNSUPPORTED_TYPE' | 'MISSING_SIGNATURE' | 'EXPIRED' | 'INVALID_SIGNATURE';
  message?: string;
}

function getSigningKey(): Buffer {
  return crypto.createHmac('sha256', config.jwtSecret).update(MESS_QR_DOMAIN).digest();
}

function canonicalMessage(input: MessQrSignInput): string {
  return `${input.studentId}|${input.jntuNo}|${input.passToken}|${input.issuedAt}|${input.validUntil}`;
}

/**
 * Generates an HMAC-SHA256 signature for a student's dynamic mess verification QR pass.
 */
export function signMessQrPass(input: MessQrSignInput): string {
  const key = getSigningKey();
  return crypto.createHmac('sha256', key).update(canonicalMessage(input)).digest('hex');
}

/**
 * Parses and cryptographically verifies a scanned mess QR pass payload.
 * Enforces payload type, required fields, expiration window, and timing-safe HMAC signature.
 */
export function verifyMessQrPayload(rawInput: string, nowMs: number = Date.now()): MessQrVerifyResult {
  let parsed: any;
  try {
    parsed = JSON.parse(rawInput);
  } catch {
    return {
      valid: false,
      errorCode: 'INVALID_FORMAT',
      message: 'Unauthenticated QR format. Please scan a live HMS Mess Pass QR.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      valid: false,
      errorCode: 'INVALID_FORMAT',
      message: 'Invalid QR payload. Please scan a live HMS Mess Pass QR.',
    };
  }

  if (parsed.type !== MESS_QR_PASS_TYPE) {
    return {
      valid: false,
      errorCode: 'UNSUPPORTED_TYPE',
      message: 'Unsupported QR pass type. Please scan an active HMS Mess Verification Pass.',
    };
  }

  const { studentId, jntuNo, passToken, issuedAt, validUntil, signature } = parsed;
  if (
    typeof studentId !== 'string' || !studentId.trim() ||
    typeof jntuNo !== 'string' || !jntuNo.trim() ||
    typeof passToken !== 'string' || !passToken.trim() ||
    typeof issuedAt !== 'string' || !issuedAt.trim() ||
    typeof validUntil !== 'string' || !validUntil.trim()
  ) {
    return {
      valid: false,
      errorCode: 'INVALID_FORMAT',
      message: 'Incomplete QR pass metadata. Ask the student to refresh their Mess Pass QR.',
    };
  }

  if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature.trim())) {
    return {
      valid: false,
      errorCode: 'MISSING_SIGNATURE',
      message: 'QR pass is missing a valid cryptographic signature.',
    };
  }

  const validUntilMs = Date.parse(validUntil);
  if (Number.isNaN(validUntilMs) || nowMs > validUntilMs) {
    return {
      valid: false,
      errorCode: 'EXPIRED',
      message: 'QR pass has expired. Please ask the student to refresh their Mess Pass QR.',
    };
  }

  const expectedSig = signMessQrPass({
    studentId,
    jntuNo,
    passToken,
    issuedAt,
    validUntil,
  });

  const providedBuf = Buffer.from(signature.trim().toLowerCase(), 'utf8');
  const expectedBuf = Buffer.from(expectedSig.toLowerCase(), 'utf8');

  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return {
      valid: false,
      errorCode: 'INVALID_SIGNATURE',
      message: 'QR authentication failed: invalid or tampered pass signature.',
    };
  }

  return {
    valid: true,
    payload: parsed as MessQrPayload,
  };
}
