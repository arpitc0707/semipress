// An error that already knows its HTTP status, for messages meant for the author.
export class StudioError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}
