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

export function parseJsonlText(input: string): JsonlRecord[] {
  const records: JsonlRecord[] = [];

  input.split(/\r?\n/).forEach((line, index) => {
    if (line.trim() === '') return;

    try {
      records.push({ line: index + 1, value: JSON.parse(line) as unknown });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'invalid JSON';
      throw new JsonlParseError(index + 1, message);
    }
  });

  return records;
}
