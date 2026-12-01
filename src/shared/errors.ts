import { Schema } from "effect"

export class BadRequestError extends Schema.TaggedError<BadRequestError>()(
  "BadRequestError",
  {
    message: Schema.String
  },
  { httpApiStatus: 400 }
) {}

export class UnauthorizedError extends Schema.TaggedError<UnauthorizedError>()(
  "UnauthorizedError",
  {
    message: Schema.String,
    loginUrl: Schema.NullOr(Schema.String)
  },
  { httpApiStatus: 401 }
) {}

export class ForbiddenError extends Schema.TaggedError<ForbiddenError>()(
  "ForbiddenError",
  {
    message: Schema.String
  },
  { httpApiStatus: 403 }
) {}

export class NotFoundError extends Schema.TaggedError<NotFoundError>()(
  "NotFoundError",
  {
    message: Schema.String
  },
  { httpApiStatus: 404 }
) {}

export class ConflictError extends Schema.TaggedError<ConflictError>()(
  "ConflictError",
  {
    message: Schema.String
  },
  { httpApiStatus: 409 }
) {}

export class InternalError extends Schema.TaggedError<InternalError>()(
  "InternalError",
  {
    message: Schema.String
  },
  { httpApiStatus: 500 }
) {}
