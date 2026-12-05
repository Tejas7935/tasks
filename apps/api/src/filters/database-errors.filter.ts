import { type ArgumentsHost, Catch, type ExceptionFilter } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

@Catch(Prisma.PrismaClientKnownRequestError)
export class DatabaseErrors implements ExceptionFilter {
  catch(error: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const mapped = error.code === 'P2002'
      ? { statusCode: 409, code: 'CONFLICT', message: 'This name or record is already in use.' }
      : error.code === 'P2025'
        ? { statusCode: 404, code: 'NOT_FOUND', message: 'Record unavailable.' }
        : error.code === 'P2003'
          ? { statusCode: 400, code: 'INVALID_REFERENCE', message: 'Referenced record does not exist.' }
          : { statusCode: 500, code: 'INTERNAL_ERROR', message: 'The database operation failed.' };
    if (mapped.statusCode === 500) console.error(error);
    res.status(mapped.statusCode).json(mapped);
  }
}
