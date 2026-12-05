import { Injectable } from '@nestjs/common';
import { PrismaClient, type Prisma } from '@prisma/client';

@Injectable()
export class Database extends PrismaClient {}

export type Transaction = Prisma.TransactionClient;
