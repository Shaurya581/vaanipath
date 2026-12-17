import type { ErrorRequestHandler } from 'express';
import multer from 'multer';
import { HttpError } from './upload.js';

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({ error: 'Uploaded file exceeds the maximum allowed size.' });
      return;
    }
    res.status(400).json({ error: 'Invalid file upload request.' });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }

  // Never leak internal error details, stack traces, or credentials to clients
  res.status(500).json({ error: 'Internal server error' });
};
