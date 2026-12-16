import { MulterError } from 'multer';
import type { Request, Response } from 'express';

import { errorHandler } from '@/middleware/error.middleware';
import { ApiError } from '@/utils/ApiError';

function mockResponse() {
  const res = {} as Response;
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
}

describe('errorHandler', () => {
  it('maps a MulterError LIMIT_FILE_SIZE to a 400 with a clear message, not a generic 500', () => {
    const res = mockResponse();
    const error = new MulterError('LIMIT_FILE_SIZE');

    errorHandler(error, {} as Request, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, message: expect.stringContaining('too large') }),
    );
  });

  it('still returns a plain ApiError as its own statusCode/message', () => {
    const res = mockResponse();
    const error = ApiError.conflict('Already exists');

    errorHandler(error, {} as Request, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, message: 'Already exists' }));
  });

  it('falls back to a generic 500 for a genuinely unexpected error', () => {
    const res = mockResponse();
    const error = new Error('boom');

    errorHandler(error, {} as Request, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, message: 'Internal server error' }));
  });
});
