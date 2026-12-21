#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import {
  countJsonlLines,
  csvJsonlLines,
  filterJsonlLines,
  flattenJsonlLines,
  formatJsonlLines,
  groupJsonlLines,
  jsonlToJsonArray,
  omitJsonlLines,
  parseJsonScalar,
  parseJsonlLines,
  renameJsonlLines,
  selectJsonlLines,
  sliceJsonlLines,
  sortJsonlLines,
  uniqueJsonlLines,
} from './jsonl.js';

export async function main(args: string[]): Promise<number> {
  const [command, firstArg, secondArg, thirdArg, fourthArg] = args;
  const inputPath =
    command === 'select' || command === 'omit' || command === 'unique' || command === 'csv'
      ? secondArg
      : command === 'where'
        ? fourthArg
        : command === 'sort'
          ? thirdArg
        : command === 'rename'
          ? thirdArg
        : command === 'slice'
          ? thirdArg
          : firstArg;
  if (
    command !== 'validate' &&
    command !== 'format' &&
    command !== 'select' &&
    command !== 'where' &&
    command !== 'slice' &&
    command !== 'flatten' &&
    command !== 'omit' &&
    command !== 'unique' &&
    command !== 'group' &&
    command !== 'sort' &&
    command !== 'rename' &&
    command !== 'csv' &&
    command !== 'to-json' &&
    command !== 'count'
  ) {
    process.stderr.write('Usage: jolt <validate|format|select|omit|where|slice|flatten|unique|group|sort|rename|csv|to-json|count> ...\n');
    return 2;
  }
  if (command === 'select' && !firstArg) {
    process.stderr.write('Usage: jolt select <field[,field...]> [file]\n');
    return 2;
  }
  if (command === 'csv' && !firstArg) {
    process.stderr.write('Usage: jolt csv <field[,field...]> [file]\n');
    return 2;
  }
  if (command === 'omit' && !firstArg) {
    process.stderr.write('Usage: jolt omit <field[,field...]> [file]\n');
    return 2;
  }
  if (command === 'unique' && !firstArg) {
    process.stderr.write('Usage: jolt unique <path> [file]\n');
    return 2;
  }
  if (command === 'group' && !firstArg) {
    process.stderr.write('Usage: jolt group <path> [file]\n');
    return 2;
  }
  if (command === 'sort' && (!firstArg || !secondArg)) {
    process.stderr.write('Usage: jolt sort <path> <asc|desc> [file]\n');
    return 2;
  }
  if (command === 'sort' && secondArg !== 'asc' && secondArg !== 'desc') {
    process.stderr.write('sort order must be asc or desc\n');
    return 2;
  }
  if (command === 'rename' && (!firstArg || !secondArg)) {
    process.stderr.write('Usage: jolt rename <from> <to> [file]\n');
    return 2;
  }
  if (command === 'where' && (!firstArg || !secondArg || !thirdArg)) {
    process.stderr.write('Usage: jolt where <path> <eq|ne> <json-scalar> [file]\n');
    return 2;
  }
  if (command === 'where' && secondArg !== 'eq' && secondArg !== 'ne') {
    process.stderr.write('where operator must be eq or ne\n');
    return 2;
  }
  if (command === 'slice' && (!firstArg || !secondArg)) {
    process.stderr.write('Usage: jolt slice <offset> <limit> [file]\n');
    return 2;
  }

  try {
    const input = inputPath ? createReadStream(inputPath, { encoding: 'utf8' }) : process.stdin;
    const lines = createInterface({ input, crlfDelay: Infinity });
    if (command === 'format') {
      for await (const record of formatJsonlLines(lines)) {
        process.stdout.write(`${record}\n`);
      }
    } else if (command === 'select') {
      for await (const record of selectJsonlLines(lines, firstArg?.split(',') ?? [])) {
        process.stdout.write(`${record}\n`);
      }
    } else if (command === 'omit') {
      for await (const record of omitJsonlLines(lines, firstArg?.split(',') ?? [])) {
        process.stdout.write(`${record}\n`);
      }
    } else if (command === 'unique') {
      for await (const record of uniqueJsonlLines(lines, firstArg ?? '')) {
        process.stdout.write(`${record}\n`);
      }
    } else if (command === 'group') {
      for await (const record of groupJsonlLines(lines, firstArg ?? '')) {
        process.stdout.write(`${record}\n`);
      }
    } else if (command === 'sort') {
      for await (const record of sortJsonlLines(lines, firstArg ?? '', secondArg === 'desc' ? 'desc' : 'asc')) {
        process.stdout.write(`${record}\n`);
      }
    } else if (command === 'rename') {
      for await (const record of renameJsonlLines(lines, firstArg ?? '', secondArg ?? '')) {
        process.stdout.write(`${record}\n`);
      }
    } else if (command === 'csv') {
      for await (const record of csvJsonlLines(lines, firstArg?.split(',') ?? [])) {
        process.stdout.write(`${record}\n`);
      }
    } else if (command === 'to-json') {
      process.stdout.write(await jsonlToJsonArray(lines));
    } else if (command === 'where') {
      const expected = parseJsonScalar(thirdArg ?? '');
      for await (const record of filterJsonlLines(
        lines,
        firstArg ?? '',
        secondArg === 'ne' ? 'ne' : 'eq',
        expected,
      )) {
        process.stdout.write(`${record}\n`);
      }
    } else if (command === 'slice') {
      const offset = Number(firstArg);
      const limit = Number(secondArg);
      for await (const record of sliceJsonlLines(lines, offset, limit)) {
        process.stdout.write(`${record}\n`);
      }
    } else if (command === 'count') {
      const count = await countJsonlLines(lines);
      process.stdout.write(`${count}\n`);
    } else if (command === 'flatten') {
      for await (const record of flattenJsonlLines(lines)) {
        process.stdout.write(`${record}\n`);
      }
    } else {
      let count = 0;
      for await (const record of parseJsonlLines(lines)) {
        if (record) count += 1;
      }
      process.stdout.write(`Valid JSONL: ${count} record(s)\n`);
    }
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    return 1;
  }
}

if (process.argv[1]?.endsWith('/cli.js')) {
  const exitCode = await main(process.argv.slice(2));
  process.exitCode = exitCode;
}
