import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma.service.js';
import { isRetryableConflict, serializable } from './transaction.js';

// Same shape as @prisma/driver-adapter-utils DriverAdapterError, which Prisma 7
// throws unwrapped when a serializable transaction fails at commit time.
function adapterError(kind: string) {
  return Object.assign(new Error(kind), {
    name: 'DriverAdapterError',
    cause: { originalCode: '40001', kind },
  });
}
function knownError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('conflict', {
    code,
    clientVersion: 'test',
  });
}
function dbFailing(...errors: unknown[]) {
  const $transaction = vi.fn(async () => {
    const next = errors.shift();
    if (next) throw next;
    return 'done';
  });
  return { db: { $transaction } as unknown as PrismaService, $transaction };
}

describe('isRetryableConflict', () => {
  it('accepts mapped Prisma conflict codes', () => {
    expect(isRetryableConflict(knownError('P2034'))).toBe(true);
    expect(isRetryableConflict(knownError('P2002'))).toBe(true);
    expect(isRetryableConflict(knownError('P2025'))).toBe(false);
  });
  it('accepts raw driver adapter conflicts raised at commit', () => {
    expect(isRetryableConflict(adapterError('TransactionWriteConflict'))).toBe(
      true,
    );
    expect(isRetryableConflict(adapterError('UniqueConstraintViolation'))).toBe(
      true,
    );
    expect(isRetryableConflict(adapterError('TableDoesNotExist'))).toBe(false);
  });
  it('rejects unrelated errors', () => {
    expect(isRetryableConflict(new Error('TransactionWriteConflict'))).toBe(
      false,
    );
    expect(isRetryableConflict(null)).toBe(false);
  });
});

describe('serializable', () => {
  it('replays the transaction after a commit-time write conflict', async () => {
    const { db, $transaction } = dbFailing(
      adapterError('TransactionWriteConflict'),
    );
    await expect(serializable(db, async () => 'unused')).resolves.toBe('done');
    expect($transaction).toHaveBeenCalledTimes(2);
  });
  it('returns 409 after three conflicting attempts', async () => {
    const { db, $transaction } = dbFailing(
      adapterError('TransactionWriteConflict'),
      knownError('P2034'),
      adapterError('TransactionWriteConflict'),
    );
    await expect(serializable(db, async () => 'unused')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect($transaction).toHaveBeenCalledTimes(3);
  });
  it('does not retry other failures', async () => {
    const failure = new Error('boom');
    const { db, $transaction } = dbFailing(failure);
    await expect(serializable(db, async () => 'unused')).rejects.toBe(failure);
    expect($transaction).toHaveBeenCalledTimes(1);
  });
});
