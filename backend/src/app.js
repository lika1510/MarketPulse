const cors = require('cors');
const express = require('express');

const authRouter = require('./routes/auth');
const companyRouter = require('./routes/companies');
const contactRouter = require('./routes/contact');
const leadRouter = require('./routes/Leads');
const campaignRouter = require('./routes/campaigns');
const taskRouter = require('./routes/tasks');
const dashboardRouter = require('./routes/dashboard');
const healthRouter = require('./routes/health');
const activityRouter = require('./routes/activities');
const notificationRouter = require('./routes/notifications');
const auditLogRouter = require('./routes/auditLogs');

const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.use(express.json());

app.use(cors({
  origin: 'http://localhost:5173',
}));

app.use('/api/auth', authRouter);
app.use('/api/companies', companyRouter);
app.use('/api/contacts', contactRouter);
app.use('/api/leads', leadRouter);
app.use('/api/campaigns', campaignRouter);
app.use('/api/tasks', taskRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/activities', activityRouter);
app.use('/api/notifications', notificationRouter);
app.use('/api/audit-logs', auditLogRouter);
app.use('/api', healthRouter);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
