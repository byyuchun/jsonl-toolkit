import { describe, expect, it } from 'vitest';
import { formatJsonlLines, JsonlParseError, parseJsonlLines, parseJsonlText } from '../src/jsonl.js';

describe('parseJsonlText', () => {
  it('parses one JSON value per non-empty line', () => {
    expect(parseJsonlText('{"id":1}\n\n[2,3]\n')).toEqual([
      { line: 1, value: { id: 1 } },
      { line: 3, value: [2, 3] },
    ]);
  });

  it('reports the source line of malformed JSON', () => {
    expect(() => parseJsonlText('{"ok":true}\nnot-json')).toThrow(JsonlParseError);
    expect(() => parseJsonlText('{"ok":true}\nnot-json')).toThrow('line 2:');
  });

  it('accepts JSON scalar records and empty input', () => {
    expect(parseJsonlText('42\n"text"\nnull')).toEqual([
      { line: 1, value: 42 },
      { line: 2, value: 'text' },
      { line: 3, value: null },
    ]);
    expect(parseJsonlText('')).toEqual([]);
  });

  it('parses async line sources and preserves blank line numbers', async () => {
    async function* lines(): AsyncGenerator<string> {
      yield '{"id":1}';
      yield '';
      yield '{"id":2}';
    }

    const records = [];
    for await (const record of parseJsonlLines(lines())) records.push(record);
    expect(records).toEqual([
      { line: 1, value: { id: 1 } },
      { line: 3, value: { id: 2 } },
    ]);
  });

  it('reports malformed async records with their original line', async () => {
    async function* lines(): AsyncGenerator<string> {
      yield '';
      yield 'broken';
    }

    await expect(async () => {
      const records = [];
      for await (const record of parseJsonlLines(lines())) records.push(record);
    }).rejects.toThrow('line 2:');
  });
});

describe('formatJsonlLines', () => {
  it('writes compact one-record-per-line JSON and removes blank lines', async () => {
    const formatted = [];
    for await (const line of formatJsonlLines([' { "a" : 1 } ', '', '"two"', 'null'])) {
      formatted.push(line);
    }
    expect(formatted).toEqual(['{"a":1}', '"two"', 'null']);
  });

  it('preserves input record order', async () => {
    const formatted = [];
    for await (const line of formatJsonlLines(['3', '1', '2'])) formatted.push(line);
    expect(formatted).toEqual(['3', '1', '2']);
  });
});
