import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma.service.js';

const RETRYABLE_CODES = ['P2034', 'P2002'];
const RETRYABLE_ADAPTER_KINDS = [
  'TransactionWriteConflict',
  'UniqueConstraintViolation',
];

// Prisma 7 driver adapters report conflicts in two shapes: errors raised by a query
// are mapped to PrismaClientKnownRequestError (P2034/P2002), but errors raised while
// committing go through the transaction manager and arrive as a raw DriverAdapterError
// whose cause.kind names the conflict (Postgres 40001 -> TransactionWriteConflict).
export function isRetryableConflict(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError)
    return RETRYABLE_CODES.includes(error.code);
  if (!(error instanceof Error) || error.name !== 'DriverAdapterError')
    return false;
  const kind = (error.cause as { kind?: unknown } | undefined)?.kind;
  return typeof kind === 'string' && RETRYABLE_ADAPTER_KINDS.includes(kind);
}

// Retry only transactions whose entire callback is database-local and safe to replay.
export async function serializable<T>(
  db: PrismaService,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(work, {
        isolationLevel: 'Serializable',
        maxWait: 5000,
        timeout: 20000,
      });
    } catch (error) {
      if (!isRetryableConflict(error)) throw error;
      if (attempt >= 2)
        throw new ConflictException('Concurrent update; reload and retry');
      // Short jittered pause so identical concurrent requests do not collide again.
      await new Promise((resolve) =>
        setTimeout(resolve, 20 * (attempt + 1) + Math.random() * 30),
      );
    }
  }
}
