
const express = require('express');

const authRouter = require('./routes/auth');
const companyRouter = require('./routes/companies');
const contactRouter = require('./routes/contact');
const leadRouter = require('./routes/Leads');
const dashboardRouter = require('./routes/dashboard');
const healthRouter = require('./routes/health');
const activityRouter = require('./routes/activities');

const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.use(express.json());

app.use('/api/auth', authRouter);
app.use('/api/companies', companyRouter);
app.use('/api/contacts', contactRouter);
app.use('/api/leads', leadRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/activities', activityRouter);
app.use('/api', healthRouter);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
