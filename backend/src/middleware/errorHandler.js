function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  const candidateStatus = error.statusCode || error.status;
  const statusCode =
    Number.isInteger(candidateStatus) &&
    candidateStatus >= 400 &&
    candidateStatus <= 599
      ? candidateStatus
      : 500;

  const message =
    statusCode >= 500
      ? 'Internal server error'
      : error.message || 'Request failed';

  if (statusCode >= 500) {
    console.error(error);
  }

  return res.status(statusCode).json({
    error: { message },
  });
}

module.exports = errorHandler;
