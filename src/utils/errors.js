// Common error classes
class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.statusCode = 400;
    this.name = "ValidationError";
  }
}

class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.statusCode = 404;
    this.name = "NotFoundError";
  }
}

class ConflictError extends Error {
  constructor(message) {
    super(message);
    this.statusCode = 409;
    this.name = "ConflictError";
  }
}

class ServiceUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.statusCode = 503;
    this.name = "ServiceUnavailableError";
  }
}

// Global error handler middleware
const errorHandler = (err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  const message = err.message || "Internal Server Error";

  console.error(`[${err.name}] ${message}`);

  res.status(statusCode).json({
    error: {
      message,
      type: err.name,
    },
  });
};

module.exports = {
  ValidationError,
  NotFoundError,
  ConflictError,
  ServiceUnavailableError,
  errorHandler,
};
