/** Small stand-in for http-errors: throw new HttpError(404, '...') → 404 (httpErrorHandler reads statusCode) */
export class HttpError extends Error {
  readonly statusCode: number;
  /** httpErrorHandler turns a 5xx error into a plain 500, unless the error says its status is for the client */
  readonly expose = true;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

/**
 * 400: what is wrong with the request, one message per problem. The client gets them as a list,
 * {"errors": ["uploadId: Invalid UUID", "Unrecognized key: \"sub\""]}, so it can show each one
 */
export class ValidationError extends HttpError {
  readonly errors: string[];

  constructor(errors: string[]) {
    super(400, errors.join('; '));
    this.name = 'ValidationError';
    this.errors = errors;
  }
}

export const BadRequest = (...errors: string[]): ValidationError => new ValidationError(errors);
export const NotFound = (message: string): HttpError => new HttpError(404, message);
export const Conflict = (message: string): HttpError => new HttpError(409, message);
/** The request is valid, but what it carries can't be processed */
export const Unprocessable = (message: string): HttpError => new HttpError(422, message);
/** A service that this one calls did not answer or answered with an error */
export const BadGateway = (message: string): HttpError => new HttpError(502, message);
