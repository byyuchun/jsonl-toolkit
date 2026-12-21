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

function flattenObject(value: Record<string, unknown>, line: number): Record<string, unknown> {
  const flattened: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  const setValue = (path: string, entry: unknown): void => {
    if (Object.hasOwn(flattened, path)) {
      throw new JsonlParseError(line, `flatten path collision at ${JSON.stringify(path)}`);
    }
    flattened[path] = entry;
  };

  const visit = (prefix: string, entry: unknown): void => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      setValue(prefix, entry);
      return;
    }

    const fields = Object.entries(entry);
    if (fields.length === 0) {
      if (prefix !== '') setValue(prefix, entry);
      return;
    }
    for (const [key, child] of fields) {
      visit(prefix === '' ? key : `${prefix}.${key}`, child);
    }
  };

  visit('', value);
  return flattened;
}

export async function* flattenJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
): AsyncGenerator<string> {
  for await (const record of parseJsonlLines(lines)) {
    if (typeof record.value !== 'object' || record.value === null || Array.isArray(record.value)) {
      throw new JsonlParseError(record.line, 'flatten requires JSON object records');
    }
    yield JSON.stringify(flattenObject(record.value as Record<string, unknown>, record.line));
  }
}

function deleteObjectPath(value: Record<string, unknown>, path: string): void {
  const segments = path.split('.');
  let parent: unknown = value;
  for (const segment of segments.slice(0, -1)) {
    if (typeof parent !== 'object' || parent === null || Array.isArray(parent) || !Object.hasOwn(parent, segment)) {
      return;
    }
    parent = (parent as Record<string, unknown>)[segment];
  }
  const last = segments[segments.length - 1];
  if (typeof parent === 'object' && parent !== null && !Array.isArray(parent) && last !== undefined) {
    delete (parent as Record<string, unknown>)[last];
  }
}

export async function* omitJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
  paths: readonly string[],
): AsyncGenerator<string> {
  if (paths.length === 0 || paths.some((path) => path.split('.').some((segment) => segment === ''))) {
    throw new TypeError('omit requires one or more non-empty field paths');
  }

  for await (const record of parseJsonlLines(lines)) {
    if (typeof record.value !== 'object' || record.value === null || Array.isArray(record.value)) {
      throw new JsonlParseError(record.line, 'omit requires JSON object records');
    }
    const object = record.value as Record<string, unknown>;
    for (const path of paths) deleteObjectPath(object, path);
    yield JSON.stringify(object);
  }
}

export async function* uniqueJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
  path: string,
): AsyncGenerator<string> {
  if (path.split('.').some((segment) => segment === '')) {
    throw new TypeError('unique requires a non-empty field path');
  }
  const seen = new Set<string>();
  for await (const record of parseJsonlLines(lines)) {
    if (typeof record.value !== 'object' || record.value === null || Array.isArray(record.value)) {
      throw new JsonlParseError(record.line, 'unique requires JSON object records');
    }
    const result = findPath(record.value, path);
    if (!result.found) {
      yield JSON.stringify(record.value);
      continue;
    }
    if (typeof result.value === 'object' && result.value !== null) {
      throw new JsonlParseError(record.line, 'unique path must resolve to a scalar value');
    }
    const key = JSON.stringify([typeof result.value, result.value]);
    if (key === undefined) throw new JsonlParseError(record.line, 'unique path cannot be serialized');
    if (!seen.has(key)) {
      seen.add(key);
      yield JSON.stringify(record.value);
    }
  }
}

export async function* groupJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
  path: string,
): AsyncGenerator<string> {
  if (path.split('.').some((segment) => segment === '')) {
    throw new TypeError('group requires a non-empty field path');
  }
  const groups = new Map<string, { value: JsonScalar; count: number }>();
  for await (const record of parseJsonlLines(lines)) {
    if (typeof record.value !== 'object' || record.value === null || Array.isArray(record.value)) {
      throw new JsonlParseError(record.line, 'group requires JSON object records');
    }
    const result = findPath(record.value, path);
    if (!result.found) continue;
    if (
      result.value !== null &&
      typeof result.value !== 'string' &&
      typeof result.value !== 'number' &&
      typeof result.value !== 'boolean'
    ) {
      throw new JsonlParseError(record.line, 'group path must resolve to a scalar value');
    }
    const value = result.value;
    const key = JSON.stringify([typeof value, value]);
    if (key === undefined) throw new JsonlParseError(record.line, 'group path cannot be serialized');
    const existing = groups.get(key);
    if (existing) existing.count += 1;
    else groups.set(key, { value, count: 1 });
  }

  for (const group of groups.values()) yield JSON.stringify(group);
}

export type SortOrder = 'asc' | 'desc';

function compareScalar(left: JsonScalar, right: JsonScalar): number {
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  if (typeof left === 'string' && typeof right === 'string') return left < right ? -1 : left > right ? 1 : 0;
  if (typeof left === 'boolean' && typeof right === 'boolean') return Number(left) - Number(right);
  return 0;
}

export async function* sortJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
  path: string,
  order: SortOrder,
): AsyncGenerator<string> {
  if (path.split('.').some((segment) => segment === '')) {
    throw new TypeError('sort requires a non-empty field path');
  }
  if (order !== 'asc' && order !== 'desc') throw new TypeError('sort order must be asc or desc');

  const entries: { line: number; value: unknown; index: number; hasKey: boolean; key: JsonScalar }[] = [];
  let keyType: string | undefined;
  for await (const record of parseJsonlLines(lines)) {
    if (typeof record.value !== 'object' || record.value === null || Array.isArray(record.value)) {
      throw new JsonlParseError(record.line, 'sort requires JSON object records');
    }
    const result = findPath(record.value, path);
    if (!result.found) {
      entries.push({ line: record.line, value: record.value, index: entries.length, hasKey: false, key: null });
      continue;
    }
    const key = result.value;
    if (key !== null && typeof key !== 'string' && typeof key !== 'number' && typeof key !== 'boolean') {
      throw new JsonlParseError(record.line, 'sort path must resolve to a scalar value');
    }
    const currentType = key === null ? 'null' : typeof key;
    if (keyType !== undefined && keyType !== currentType) {
      throw new JsonlParseError(record.line, `sort path has mixed types (${keyType} and ${currentType})`);
    }
    keyType = currentType;
    entries.push({ line: record.line, value: record.value, index: entries.length, hasKey: true, key });
  }

  entries.sort((left, right) => {
    if (left.hasKey !== right.hasKey) return left.hasKey ? -1 : 1;
    if (!left.hasKey) return left.index - right.index;
    const comparison = compareScalar(left.key, right.key);
    const ordered = order === 'asc' ? comparison : -comparison;
    return ordered || left.index - right.index;
  });
  for (const entry of entries) yield JSON.stringify(entry.value);
}

export async function* renameJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
  from: string,
  to: string,
): AsyncGenerator<string> {
  if (from === '' || to === '') throw new TypeError('rename field names must not be empty');
  for await (const record of parseJsonlLines(lines)) {
    if (typeof record.value !== 'object' || record.value === null || Array.isArray(record.value)) {
      throw new JsonlParseError(record.line, 'rename requires JSON object records');
    }
    const object = record.value as Record<string, unknown>;
    if (from === to || !Object.hasOwn(object, from)) {
      yield JSON.stringify(object);
      continue;
    }
    if (Object.hasOwn(object, to)) {
      throw new JsonlParseError(record.line, `rename destination ${JSON.stringify(to)} already exists`);
    }
    const renamed: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const [key, value] of Object.entries(object)) renamed[key === from ? to : key] = value;
    yield JSON.stringify(renamed);
  }
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function csvValue(value: unknown): string {
  if (value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

export async function* csvJsonlLines(
  lines: AsyncIterable<string> | Iterable<string>,
  paths: readonly string[],
): AsyncGenerator<string> {
  if (paths.length === 0 || paths.some((path) => path.split('.').some((segment) => segment === ''))) {
    throw new TypeError('csv requires one or more non-empty field paths');
  }
  yield paths.map(csvCell).join(',');
  for await (const record of parseJsonlLines(lines)) {
    if (typeof record.value !== 'object' || record.value === null || Array.isArray(record.value)) {
      throw new JsonlParseError(record.line, 'csv requires JSON object records');
    }
    const cells = paths.map((path) => {
      const result = findPath(record.value, path);
      return csvCell(result.found ? csvValue(result.value) : '');
    });
    yield cells.join(',');
  }
}

export async function jsonlToJsonArray(
  lines: AsyncIterable<string> | Iterable<string>,
): Promise<string> {
  const values: unknown[] = [];
  for await (const record of parseJsonlLines(lines)) values.push(record.value);
  return `${JSON.stringify(values, null, 2)}\n`;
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
