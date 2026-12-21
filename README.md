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
Input is read as a stream, so large files do not need to fit in memory.

Normalize JSONL to compact, one-value-per-line output:

```sh
jolt format events.jsonl > compact.jsonl
```

The formatter removes blank lines and insignificant JSON whitespace while preserving record order.

Project fields from object records with comma-separated names. Nested values use dotted paths:

```sh
jolt select id,user.name events.jsonl
```

Missing paths are omitted from the output object. Each selected key keeps the path text as its output key.

Filter records by an exact scalar value without evaluating expressions:

```sh
jolt where user.active eq true events.jsonl
jolt where status ne "archived" events.jsonl
```

Comparison values use JSON scalar syntax, so string values need double quotes. Records with a missing path do not match either operator.

Take a window from a large stream without buffering records:

```sh
jolt slice 100 25 events.jsonl
```

The first number is the count of records to skip, and the second is the maximum number of records to emit.

Count valid records while checking the whole stream:

```sh
jolt count events.jsonl
```

The command prints the number of non-empty JSONL records to stdout.

Flatten nested object values into dotted keys while keeping arrays intact:

```sh
jolt flatten events.jsonl
```

If two source paths flatten to the same dotted key, the command reports an error instead of overwriting a value.

Remove top-level or nested object fields while preserving array contents:

```sh
jolt omit token,user.email events.jsonl
```

Paths that do not exist are ignored. Dotted paths traverse objects only, so array elements are left intact.

Keep only the first record for each scalar key:

```sh
jolt unique event.id events.jsonl
```

Records missing the key pass through unchanged. The command stores seen keys in memory, so memory use grows with the number of distinct keys.

Count records by a scalar field value:

```sh
jolt group event.type events.jsonl
```

Each output line contains a distinct `value` and its `count`, in first-seen order. Records without the field are skipped, and memory grows with the number of distinct values.

Sort records by a scalar field:

```sh
jolt sort timestamp asc events.jsonl
```

Sorting is stable, missing fields remain at the end in either direction, and all present keys must use the same JSON scalar type. The command buffers the full input before writing sorted records.

Rename a top-level object key:

```sh
jolt rename oldName newName events.jsonl
```

Records without the source key pass through. If both source and destination keys exist, the command reports the record line rather than overwriting data.

Export selected fields to CSV with a header row:

```sh
jolt csv id,user.name events.jsonl > events.csv
```

CSV quoting follows the standard doubled-quote rule. Missing and null values become empty cells; arrays and objects are written as compact JSON text.

Convert JSONL to a formatted JSON array:

```sh
jolt to-json events.jsonl > events.json
```

Record order is preserved. This command buffers all values in memory to produce a valid JSON array; empty input becomes `[]`.

## Development

```sh
npm install
npm run check
```

Requires Node.js 20 or later.
