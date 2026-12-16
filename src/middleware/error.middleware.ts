import type { NextFunction, Request, Response } from 'express';
import { MulterError } from 'multer';
import mongoose from 'mongoose';

import { isProduction } from '@/config/env';
import { ApiError } from '@/utils/ApiError';
import { logger } from '@/utils/logger';

interface MongoServerErrorLike extends Error {
  code?: number;
  keyValue?: Record<string, unknown>;
}

// Multer's own fileFilter errors already go through as plain ApiError (see
// upload.middleware.ts), but size/count/field violations are raised by multer itself as a
// MulterError — unhandled, these fell through to a generic 500 "Internal server error" instead
// of a clear 400, e.g. a vendor document photo/PDF picked via the "File" option (no client-side
// compression, unlike the Camera option) that happens to exceed the 10MB limit.
const MULTER_ERROR_MESSAGES: Partial<Record<MulterError['code'], string>> = {
  LIMIT_FILE_SIZE: 'This file is too large — the maximum size is 10MB.',
  LIMIT_FILE_COUNT: 'Too many files were uploaded.',
  LIMIT_UNEXPECTED_FILE: 'An unexpected file field was uploaded.',
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(error: Error, req: Request, res: Response, _next: NextFunction): void {
  let statusCode = 500;
  let message = 'Internal server error';
  let fieldErrors: Record<string, string[]> | undefined;

  if (error instanceof ApiError) {
    statusCode = error.statusCode;
    message = error.message;
    fieldErrors = error.fieldErrors;
  } else if (error instanceof MulterError) {
    statusCode = 400;
    message = MULTER_ERROR_MESSAGES[error.code] ?? error.message;
  } else if (error instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    message = 'Validation failed';
    fieldErrors = Object.fromEntries(
      Object.entries(error.errors).map(([field, err]) => [field, [err.message]]),
    );
  } else if (error instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = `Invalid value for field "${error.path}"`;
  } else if ((error as MongoServerErrorLike).code === 11000) {
    statusCode = 409;
    const duplicateField = Object.keys((error as MongoServerErrorLike).keyValue ?? {})[0] ?? 'field';
    message = `Duplicate value for "${duplicateField}"`;
    fieldErrors = { [duplicateField]: [`This ${duplicateField} is already in use`] };
  } else if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Invalid or expired token';
  }

  if (statusCode === 500) {
    logger.error(`${req.method} ${req.originalUrl} -> ${error.message}`, error.stack);
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(fieldErrors ? { errors: fieldErrors } : {}),
    ...(!isProduction && statusCode === 500 ? { stack: error.stack } : {}),
  });
}
