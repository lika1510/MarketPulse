const assert = require('node:assert/strict');
const test = require('node:test');
const errorHandler = require('../src/middleware/errorHandler');

function invokeErrorHandler(error, headersSent = false) {
  const res = {
    headersSent,
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  let nextError;
  errorHandler(error, {}, res, (nextValue) => {
    nextError = nextValue;
  });

  return { res, nextError };
}

test('returns the supplied client error status and message', () => {
  const { res } = invokeErrorHandler({
    status: 400,
    message: 'Invalid request body',
  });

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error.message, 'Invalid request body');
});

test('hides internal server error details', () => {
  const { res } = invokeErrorHandler({
    statusCode: 500,
    message: 'Sensitive database information',
  });

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.error.message, 'Internal server error');
});

test('uses 500 for an invalid status code', () => {
  const { res } = invokeErrorHandler({
    statusCode: 200,
    message: 'Unexpected status',
  });

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.error.message, 'Internal server error');
});

test('passes errors onward when response headers were already sent', () => {
  const error = new Error('Late error');
  const { res, nextError } = invokeErrorHandler(error, true);

  assert.equal(res.statusCode, null);
  assert.equal(nextError, error);
});
