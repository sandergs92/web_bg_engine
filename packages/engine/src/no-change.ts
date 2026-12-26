const errorConstructor = Error as ErrorConstructor & { stackTraceLimit?: number | undefined };

/**
 * A primitive move that is valid but would change nothing. Players' moves
 * reject it; effects skip it. Never used for any other failure.
 */
export class NoChangeError extends Error {
  constructor(message?: string) {
    const stackTraceLimit = errorConstructor.stackTraceLimit;
    errorConstructor.stackTraceLimit = 0;
    try { super(message); } finally { errorConstructor.stackTraceLimit = stackTraceLimit; }
  }
}
