interface DbError { code?: string; message: string }

/** PostgREST and Postgres codes for "that column does not exist". */
const MISSING_COLUMN = new Set(['PGRST204', '42703'])

/**
 * Writes a row that includes newer columns. If the database has not been
 * migrated yet, writes the same row without them instead of losing the data.
 */
export async function writeWithOptional<T>(
  required: Record<string, unknown>,
  optional: Record<string, unknown>,
  write: (row: Record<string, unknown>) => PromiseLike<{ data: T; error: DbError | null }>,
): Promise<{ data: T; error: DbError | null }> {
  const result = await write({ ...required, ...optional })
  if (result.error?.code && MISSING_COLUMN.has(result.error.code)) return write(required)
  return result
}
