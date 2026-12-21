#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { formatJsonlLines, parseJsonlLines } from './jsonl.js';

export async function main(args: string[]): Promise<number> {
  const [command, inputPath] = args;
  if (command !== 'validate' && command !== 'format') {
    process.stderr.write('Usage: jolt <validate|format> [file]\n');
    return 2;
  }

  try {
    const input = inputPath ? createReadStream(inputPath, { encoding: 'utf8' }) : process.stdin;
    const lines = createInterface({ input, crlfDelay: Infinity });
    if (command === 'format') {
      for await (const record of formatJsonlLines(lines)) {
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
