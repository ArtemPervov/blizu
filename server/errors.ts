export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: { code: string; reason?: string },
  ) {
    super(message);
  }
}
