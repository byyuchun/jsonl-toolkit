#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { parseJsonlText } from './jsonl.js';

export async function main(args: string[]): Promise<number> {
  const [command, inputPath] = args;
  if (command !== 'validate') {
    process.stderr.write('Usage: jolt validate [file]\n');
    return 2;
  }

  try {
    const input = inputPath ? await readFile(inputPath, 'utf8') : await readStdin();
    const records = parseJsonlText(input);
    process.stdout.write(`Valid JSONL: ${records.length} record(s)\n`);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    return 1;
  }
}

async function readStdin(): Promise<string> {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk.toString();
  }
  return input;
}

if (process.argv[1]?.endsWith('/cli.js')) {
  const exitCode = await main(process.argv.slice(2));
  process.exitCode = exitCode;
}
