import { describe, expect, it } from 'vitest';
import { JsonlParseError, parseJsonlText } from '../src/jsonl.js';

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
});
