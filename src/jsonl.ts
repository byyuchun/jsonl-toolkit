export interface JsonlRecord {
  line: number;
  value: unknown;
}

export class JsonlParseError extends Error {
  constructor(
    readonly line: number,
    message: string,
  ) {
    super(`line ${line}: ${message}`);
    this.name = 'JsonlParseError';
  }
}

function parseRecord(line: string, lineNumber: number): JsonlRecord | undefined {
  if (line.trim() === '') return undefined;

  try {
    return { line: lineNumber, value: JSON.parse(line) as unknown };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'invalid JSON';
    throw new JsonlParseError(lineNumber, message);
  }
}

export function parseJsonlText(input: string): JsonlRecord[] {
  const records: JsonlRecord[] = [];

  input.split(/\r?\n/).forEach((line, index) => {
    const record = parseRecord(line, index + 1);
    if (record) records.push(record);
  });

  return records;
}

export async function* parseJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
): AsyncGenerator<JsonlRecord> {
  let lineNumber = 0;
  for await (const line of lines) {
    lineNumber += 1;
    const record = parseRecord(line, lineNumber);
    if (record) yield record;
  }
}

export async function* formatJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
): AsyncGenerator<string> {
  for await (const record of parseJsonlLines(lines)) {
    const value = JSON.stringify(record.value);
    if (value === undefined) throw new TypeError(`line ${record.line}: value cannot be serialized as JSON`);
    yield value;
  }
}

function findPath(value: unknown, path: string): { found: boolean; value?: unknown } {
  let current: unknown = value;
  for (const segment of path.split('.')) {
    if (typeof current !== 'object' || current === null || !Object.hasOwn(current, segment)) {
      return { found: false };
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return { found: true, value: current };
}

export type JsonScalar = string | number | boolean | null;
export type ComparisonOperator = 'eq' | 'ne';

export function parseJsonScalar(input: string): JsonScalar {
  let value: unknown;
  try {
    value = JSON.parse(input) as unknown;
  } catch {
    throw new TypeError('comparison value must be a JSON scalar');
  }
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  throw new TypeError('comparison value must be a JSON scalar');
}

export async function* filterJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
  path: string,
  operator: ComparisonOperator,
  expected: JsonScalar,
): AsyncGenerator<string> {
  if (path.split('.').some((segment) => segment === '')) {
    throw new TypeError('where requires a non-empty field path');
  }
  if (operator !== 'eq' && operator !== 'ne') {
    throw new TypeError('where operator must be eq or ne');
  }

  for await (const record of parseJsonlLines(lines)) {
    if (typeof record.value !== 'object' || record.value === null || Array.isArray(record.value)) {
      throw new JsonlParseError(record.line, 'where requires JSON object records');
    }
    const result = findPath(record.value, path);
    if (!result.found) continue;
    const equal = Object.is(result.value, expected);
    if (operator === 'eq' ? equal : !equal) yield JSON.stringify(record.value);
  }
}

export async function* sliceJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
  offset: number,
  limit: number,
): AsyncGenerator<string> {
  if (!Number.isSafeInteger(offset) || offset < 0) {
    throw new RangeError('slice offset must be a non-negative safe integer');
  }
  if (!Number.isSafeInteger(limit) || limit < 0) {
    throw new RangeError('slice limit must be a non-negative safe integer');
  }
  if (limit === 0) return;

  let skipped = 0;
  let emitted = 0;
  for await (const record of parseJsonlLines(lines)) {
    if (skipped < offset) {
      skipped += 1;
      continue;
    }
    yield JSON.stringify(record.value);
    emitted += 1;
    if (emitted === limit) return;
  }
}

export async function countJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
): Promise<number> {
  let count = 0;
  for await (const record of parseJsonlLines(lines)) {
    if (record.value !== undefined) count += 1;
  }
  return count;
}

export async function* selectJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
  paths: readonly string[],
): AsyncGenerator<string> {
  if (paths.length === 0 || paths.some((path) => path.split('.').some((segment) => segment === ''))) {
    throw new TypeError('select requires one or more non-empty field paths');
  }

  for await (const record of parseJsonlLines(lines)) {
    if (typeof record.value !== 'object' || record.value === null || Array.isArray(record.value)) {
      throw new JsonlParseError(record.line, 'select requires JSON object records');
    }

    const selected: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const path of paths) {
      const result = findPath(record.value, path);
      if (result.found) selected[path] = result.value;
    }
    yield JSON.stringify(selected);
  }
}
