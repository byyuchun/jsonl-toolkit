# jsonl-toolkit

`jolt` is a small Node.js command line toolkit for validating and transforming JSON Lines files.

## Install

```sh
npm install -g @byyuchun/jsonl-toolkit
```

## Validate JSONL

Read from a file:

```sh
jolt validate events.jsonl
```

Or from a pipe:

```sh
cat events.jsonl | jolt validate
```

The validator skips blank lines, accepts any valid JSON value per record, and reports the line number for malformed JSON.

## Development

```sh
npm install
npm run check
```

Requires Node.js 20 or later.
