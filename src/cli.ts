#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { formatJsonlLines, parseJsonlLines, selectJsonlLines } from './jsonl.js';

export async function main(args: string[]): Promise<number> {
  const [command, firstArg, secondArg] = args;
  const inputPath = command === 'select' ? secondArg : firstArg;
  if (command !== 'validate' && command !== 'format' && command !== 'select') {
    process.stderr.write('Usage: jolt <validate|format|select> [fields] [file]\n');
    return 2;
  }
  if (command === 'select' && !firstArg) {
    process.stderr.write('Usage: jolt select <field[,field...]> [file]\n');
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
