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
