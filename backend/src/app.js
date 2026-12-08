const express = require('express');
const authRouter = require('./routes/auth');
const healthRouter = require('./routes/health');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.use(express.json());
app.use('/api/auth', authRouter);
app.use('/api', healthRouter);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
