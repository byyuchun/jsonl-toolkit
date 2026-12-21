import { describe, expect, it } from 'vitest';
import {
  countJsonlLines,
  csvJsonlLines,
  filterJsonlLines,
  flattenJsonlLines,
  formatJsonlLines,
  groupJsonlLines,
  jsonlToJsonArray,
  JsonlParseError,
  omitJsonlLines,
  parseJsonScalar,
  parseJsonlLines,
  parseJsonlText,
  renameJsonlLines,
  selectJsonlLines,
  sliceJsonlLines,
  sortJsonlLines,
  uniqueJsonlLines,
} from '../src/jsonl.js';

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

describe('selectJsonlLines', () => {
  it('projects top-level and dotted paths and omits missing values', async () => {
    const selected = [];
    for await (const line of selectJsonlLines(
      ['{"id":7,"user":{"name":"Ada"}}', '{"id":8,"user":{}}'],
      ['id', 'user.name', 'missing'],
    )) {
      selected.push(JSON.parse(line) as unknown);
    }
    expect(selected).toEqual([{ id: 7, 'user.name': 'Ada' }, { id: 8 }]);
  });

  it('reports when a record is not an object', async () => {
    await expect(async () => {
      const records = [];
      for await (const line of selectJsonlLines(['null'], ['id'])) records.push(line);
    }).rejects.toThrow('line 1: select requires JSON object records');
  });

  it('rejects empty and malformed paths before reading input', async () => {
    await expect(async () => {
      const records = [];
      for await (const line of selectJsonlLines(['{}'], ['user..name'])) records.push(line);
    }).rejects.toThrow('non-empty field paths');
  });
});

describe('filterJsonlLines', () => {
  it('matches exact JSON scalar values on dotted paths', async () => {
    const filtered = [];
    for await (const line of filterJsonlLines(
      ['{"user":{"active":true}}', '{"user":{"active":false}}', '{"user":{}}'],
      'user.active',
      'eq',
      true,
    )) {
      filtered.push(JSON.parse(line) as unknown);
    }
    expect(filtered).toEqual([{ user: { active: true } }]);
  });

  it('does not match missing fields for inequality', async () => {
    const filtered = [];
    for await (const line of filterJsonlLines(['{"score":1}', '{}'], 'score', 'ne', 1)) {
      filtered.push(JSON.parse(line) as unknown);
    }
    expect(filtered).toEqual([]);
  });

  it('accepts JSON scalars and rejects arrays or objects', () => {
    expect(parseJsonScalar('"Ada"')).toBe('Ada');
    expect(parseJsonScalar('false')).toBe(false);
    expect(() => parseJsonScalar('[1]')).toThrow('JSON scalar');
  });
});

describe('sliceJsonlLines', () => {
  it('skips records and emits a bounded window in source order', async () => {
    const output = [];
    for await (const line of sliceJsonlLines(['1', '2', '3', '4'], 1, 2)) output.push(line);
    expect(output).toEqual(['2', '3']);
  });

  it('emits nothing for a zero limit and rejects invalid bounds', async () => {
    const output = [];
    for await (const line of sliceJsonlLines(['1'], 0, 0)) output.push(line);
    expect(output).toEqual([]);
    await expect(async () => {
      for await (const line of sliceJsonlLines(['1'], -1, 1)) output.push(line);
    }).rejects.toThrow('non-negative safe integer');
  });
});

describe('countJsonlLines', () => {
  it('counts JSONL records and ignores blank lines', async () => {
    await expect(countJsonlLines(['{"id":1}', '', 'null', '  '])).resolves.toBe(2);
  });

  it('rejects malformed records rather than returning a partial count', async () => {
    await expect(countJsonlLines(['1', 'bad'])).rejects.toThrow('line 2:');
  });
});

describe('flattenJsonlLines', () => {
  it('flattens nested objects while keeping arrays and empty objects intact', async () => {
    const output = [];
    for await (const line of flattenJsonlLines([
      '{"user":{"name":"Ada","meta":{}},"tags":["reader"]}',
    ])) {
      output.push(JSON.parse(line) as unknown);
    }
    expect(output).toEqual([{ 'user.name': 'Ada', 'user.meta': {}, tags: ['reader'] }]);
  });

  it('rejects records that would overwrite a flattened path', async () => {
    await expect(async () => {
      const output = [];
      for await (const line of flattenJsonlLines(['{"a.b":1,"a":{"b":2}}'])) output.push(line);
    }).rejects.toThrow('flatten path collision');
  });

  it('rejects non-object records', async () => {
    await expect(async () => {
      const output = [];
      for await (const line of flattenJsonlLines(['[]'])) output.push(line);
    }).rejects.toThrow('line 1: flatten requires JSON object records');
  });
});

describe('omitJsonlLines', () => {
  it('removes selected nested fields and leaves arrays intact', async () => {
    const output = [];
    for await (const line of omitJsonlLines(
      ['{"id":1,"user":{"name":"Ada","age":3},"tags":["reader"]}'],
      ['id', 'user.name', 'missing'],
    )) {
      output.push(JSON.parse(line) as unknown);
    }
    expect(output).toEqual([{ user: { age: 3 }, tags: ['reader'] }]);
  });

  it('reports when a record is not an object', async () => {
    await expect(async () => {
      const output = [];
      for await (const line of omitJsonlLines(['[]'], ['id'])) output.push(line);
    }).rejects.toThrow('line 1: omit requires JSON object records');
  });
});

describe('uniqueJsonlLines', () => {
  it('keeps the first record for each scalar key and preserves missing keys', async () => {
    const output = [];
    for await (const line of uniqueJsonlLines(
      ['{"id":1,"v":"first"}', '{"id":1,"v":"duplicate"}', '{"id":2}', '{}'],
      'id',
    )) {
      output.push(JSON.parse(line) as unknown);
    }
    expect(output).toEqual([{ id: 1, v: 'first' }, { id: 2 }, {}]);
  });

  it('rejects object and array key values', async () => {
    await expect(async () => {
      const output = [];
      for await (const line of uniqueJsonlLines(['{"id":[]}'], 'id')) output.push(line);
    }).rejects.toThrow('line 1: unique path must resolve to a scalar value');
  });
});

describe('groupJsonlLines', () => {
  it('counts scalar keys in first-seen order and skips missing paths', async () => {
    const output = [];
    for await (const line of groupJsonlLines(
      ['{"kind":"a"}', '{"kind":"b"}', '{"kind":"a"}', '{}'],
      'kind',
    )) {
      output.push(JSON.parse(line) as unknown);
    }
    expect(output).toEqual([{ value: 'a', count: 2 }, { value: 'b', count: 1 }]);
  });

  it('rejects non-scalar group keys with line context', async () => {
    await expect(async () => {
      const output = [];
      for await (const line of groupJsonlLines(['{"kind":{}}'], 'kind')) output.push(line);
    }).rejects.toThrow('line 1: group path must resolve to a scalar value');
  });
});

describe('sortJsonlLines', () => {
  it('sorts scalar keys stably and keeps missing keys last', async () => {
    const output = [];
    for await (const line of sortJsonlLines(
      ['{"rank":2,"id":"b"}', '{"rank":1,"id":"a"}', '{"rank":2,"id":"c"}', '{"id":"missing"}'],
      'rank',
      'asc',
    )) {
      output.push(JSON.parse(line) as unknown);
    }
    expect(output).toEqual([
      { rank: 1, id: 'a' },
      { rank: 2, id: 'b' },
      { rank: 2, id: 'c' },
      { id: 'missing' },
    ]);
  });

  it('rejects mixed scalar key types', async () => {
    await expect(async () => {
      const output = [];
      for await (const line of sortJsonlLines(['{"rank":1}', '{"rank":"2"}'], 'rank', 'asc')) output.push(line);
    }).rejects.toThrow('line 2: sort path has mixed types');
  });
});

describe('renameJsonlLines', () => {
  it('renames a top-level key and preserves records without the source key', async () => {
    const output = [];
    for await (const line of renameJsonlLines(['{"old":1,"keep":true}', '{"keep":false}'], 'old', 'new')) {
      output.push(JSON.parse(line) as unknown);
    }
    expect(output).toEqual([{ new: 1, keep: true }, { keep: false }]);
  });

  it('rejects a destination key that already exists', async () => {
    await expect(async () => {
      const output = [];
      for await (const line of renameJsonlLines(['{"old":1,"new":2}'], 'old', 'new')) output.push(line);
    }).rejects.toThrow('line 1: rename destination');
  });
});

describe('csvJsonlLines', () => {
  it('writes selected paths as escaped CSV cells', async () => {
    const output = [];
    for await (const line of csvJsonlLines(
      [JSON.stringify({ user: { name: 'Ada, A.', active: true }, note: 'said "hi"' }), '{}'],
      ['user.name', 'user.active', 'note', 'missing'],
    )) {
      output.push(line);
    }
    expect(output).toEqual([
      'user.name,user.active,note,missing',
      '"Ada, A.",true,"said ""hi""",',
      ',,,',
    ]);
  });

  it('keeps structured values as compact JSON text', async () => {
    const output = [];
    for await (const line of csvJsonlLines(['{"payload":{"id":1}}'], ['payload'])) output.push(line);
    expect(output).toEqual(['payload', '"{""id"":1}"']);
  });
});

describe('jsonlToJsonArray', () => {
  it('converts records to a pretty JSON array in source order', async () => {
    await expect(jsonlToJsonArray(['{"id":1}', '"two"', 'null'])).resolves.toBe('[\n  {\n    "id": 1\n  },\n  "two",\n  null\n]\n');
  });

  it('writes empty input as an empty array', async () => {
    await expect(jsonlToJsonArray([])).resolves.toBe('[]\n');
  });
});
