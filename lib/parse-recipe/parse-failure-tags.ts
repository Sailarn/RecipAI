/**
 * Sentry tags on every parse failure that reaches Sentry, whichever path it
 * took (the queue, a direct photo or text parse). The "Parse failures spike"
 * metric monitor in Sentry counts events with `flow:parse`; keep the value in
 * step with it.
 */
export const PARSE_FAILURE_TAGS = { flow: "parse" } as const;
