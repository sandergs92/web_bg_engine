/**
 * A primitive move that is valid but would change nothing. Players' moves
 * reject it; effects skip it. Never used for any other failure.
 */
export class NoChangeError extends Error {}
