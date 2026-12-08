# MarketPulse

MarketPulse is an educational B2B sales and marketing intelligence platform for a fictional company selling ERP software to jewellery manufacturers, wholesalers, and retailers. It brings together company accounts, contacts, leads, website activity, buying intent, marketing campaigns, tasks, notifications, and analytics.

This document records requirements from `docs/reference/MarketPulse-Problem-Statement.docx` and approved project decisions. The repository currently has a partial backend foundation, authentication APIs, User and Company models, Company CRUD APIs, an audit logging foundation, and automated tests. The remaining product modules and frontend are planned, not implemented.

## Objectives

- Manage potential customer companies, contacts, and sales leads.
- Record website activity and calculate one Buying Intent Score.
- Let marketing managers target companies through campaigns and review campaign results.
- Give users role-appropriate dashboards, tasks, and notifications.
- Provide secure, responsive web application workflows.

## Roles and responsibilities

The source requirements define these responsibilities. Implemented Company API permissions are documented in the Companies section below. Other module-specific permissions will be implemented as those modules are developed.

- **Admin:** complete application access; manage users, create/update/delete user accounts, assign roles, view all companies, leads, and campaigns, access application-wide analytics, and manage system settings.
- **Sales Manager:** view company accounts, manage sales representatives, assign companies and leads to representatives, monitor lead conversion, track sales performance, and view sales analytics.
- **Sales Representative:** view assigned companies and their activities, manage assigned leads, update lead status, add follow-up tasks, and record notes and interactions.
- **Marketing Manager:** create campaigns, define target audiences, select target companies, monitor campaign performance, and view marketing analytics.

## Planned functional modules

### Authentication and user management

Implemented authentication features include login, bcrypt password hashing, JWT authentication, protected APIs, and role-based authorization. Public self-registration is disabled. Only Admins can create user accounts through the protected `POST /api/auth/users` endpoint. The initial Admin is created through the one-time seed script. Logout, user profile management, password changes, and frontend authentication flows remain planned.

### Companies and accounts

Implemented Company API operations:

- `GET /api/companies` — list non-archived companies.
- `GET /api/companies/:id` — retrieve a single non-archived company.
- `POST /api/companies` — create a company.
- `PATCH /api/companies/:id` — update an existing company.

Current Company API permissions:

- **Admin:** view all non-archived companies, create and update companies.
- **Sales Manager:** view all non-archived companies, create and update companies.
- **Marketing Manager:** view all non-archived companies.
- **Sales Representative:** view only companies assigned to them.

Company creation and updates include audit-event recording. Search, filtering, sorting, pagination, assignment workflows, and archive/restore API workflows remain planned.

Source-defined Company attributes are:

- Company name, website, industry, location (city or country), employee count, annual revenue (estimated annual revenue), company size, status, calculated intent score, and creation time.
- Company size values: **Small, Medium, Large**.
- Account status values: **Prospect, Customer, Inactive**.

Approved implementation decisions include an optional `assignedSalesRepresentativeId` reference to a User, which may refer only to a Sales Representative, and a maximum 48-hour period for an unassigned Company. An overdue unassigned Company remains active and still requires assignment.

Company size is derived from employee count: **Small** for 1–50 employees, **Medium** for 51–500, and **Large** above 500. Archive requests and decisions are embedded in Company history. Admins may archive directly; Sales Managers may submit archive requests with a reason; Admins approve or reject requests; only Admins may restore archived Companies. Archiving preserves Contacts, Leads, Activities, CampaignAccounts, and historical relationships. Permanent deletion is prohibited.

The Company model includes validation for required fields, employee count, company size, intent score, assigned Sales Representative, location, and archive-related metadata. Company records are archived rather than permanently deleted under the approved database decision.

Company annual revenue is distinct from Lead `estimatedValue`.

### Contacts and leads

A company may have multiple contacts. Each Contact belongs to exactly one Company through a required `companyId`. Source-defined Contact attributes are first name, last name, email, phone, designation, associated Company ID, and creation time. Planned contact operations include add, edit, delete, view by company, and search.

Leads reference exactly one Company and one Contact; both references are required, and the Contact must belong to the same Company. Each Lead is assigned to exactly one Sales Representative. Leads support status updates, notes, follow-up scheduling, and conversion tracking. Required lead statuses are **New, Contacted, Qualified, Proposal, Negotiation, Converted, Lost**. Each Lead has an `estimatedValue` representing its estimated opportunity value. Who may assign or reassign Leads remains unresolved.

### Website activity and visitor tracking

A planned demonstration website for the fictional ERP business includes a Homepage, Product page, Pricing page, About page, Contact page, and brochure download. It sends tracked events to the MarketPulse backend. Event types are **Homepage Visit, Product Page Visit, Pricing Page Visit, Brochure Download, Contact Form Submission, Repeated Visit**.

Source activity information includes a Company ID or associated visitor ID, event type, visited page, timestamp, session identifier, and additional event metadata where needed. Tracked activity appears in the corresponding company activity timeline. A contact enquiry records activity and may optionally create a lead. Use a browser-based `visitorId`, reused for visits from the same browser, and a `sessionIdentifier` that changes for a new session. Do not use IP-based identification or commercial visitor-enrichment services. The persistence mechanism and visitor-to-company linking process remain unresolved. Every genuine event has a unique `eventId`; prevent processing duplicate IDs, but allow genuine repeated visits with different event IDs.

### Buying Intent Score

The single approved score uses these event contributions:

| Activity | Points |
| --- | ---: |
| Homepage Visit | +5 |
| Product Page Visit | +10 |
| Pricing Page Visit | +20 |
| Brochure Download | +15 |
| Contact Form Submission | +30 |
| Repeated Website Visits | +10 |

Each Company starts with a score of **0**. Add qualifying activity points and cap the result at 100 using `min(previousScore + activityPoints, 100)`. Approved classification labels are **Low (0–39), Medium (40–69), High (70–100)**. Planned behavior: calculate and update scores on the backend when activities are recorded, prevent duplicate event processing, classify companies, display scores in company listings, show the score breakdown on company details, and allow sorting by score. Do not introduce a separate Engagement Score.

The source uses the labels “Low Intent,” “Medium Intent,” and “High Intent”; the approved project decision uses “Low,” “Medium,” and “High.” The latter remains the project convention unless changed through approval.

### Marketing campaigns and analytics

Planned operations include creating and editing campaigns, defining target audiences, reviewing matching companies, manually selecting campaign members, tracking status, and viewing performance. Campaign membership is a fixed selection stored in CampaignAccounts; changes to a Company do not silently add or remove it. Campaigns are archived rather than permanently deleted; archived campaigns are excluded from the default listing and retain historical associations and analytics. Source campaign attributes include name, description, target industry, target location, minimum intent score, start/end dates, status, and creator. `targetIndustry`, `targetLocation`, and `minimumIntentScore` are required; a campaign has one industry and one location. `targetCompanySizes` is optional; an omitted or empty list means no size restriction. Statuses: **Draft, Active, Completed**.

Required campaign analytics, calculated from related records:

- Total targeted companies
- Total contacts targeted
- Number of enquiries
- Number of converted leads
- Campaign conversion rate

Email delivery and advertising integrations are not mandatory; campaign engagement may be simulated or recorded through the demonstration website. Do not add duplicate analytics counters.

### Dashboards and analytics

Planned dashboard metrics: total companies, total contacts, total leads, high-intent companies/accounts, active campaigns, converted leads, conversion rate, and revenue pipeline. Required charts: leads by status, companies by industry, monthly lead generation, campaign performance, high-intent companies, and Sales Representative performance.

Dashboard data must come from backend APIs, reflect database records, update as underlying records change, and respect role-based access. Use MongoDB aggregation where appropriate. Revenue Pipeline is the sum of `estimatedValue` for Leads in open statuses **New, Contacted, Qualified, Proposal, Negotiation**. Exclude **Converted** and **Lost** Leads. This is a planned calculation; do not create a separate Opportunity collection.

### Tasks and notifications

Every Task is assigned to exactly one User and references a Company, a Lead, or both. At least one of `companyId` and `leadId` is required; when both are set, the Lead must belong to that Company. Persist only **Pending, In Progress, Completed**. Display **Overdue** when the due date has passed and the Task is not Completed; do not persist Overdue as a separate status.

Generate notifications when a high-intent company is identified, a new lead is assigned, a follow-up task is approaching its due date, a lead changes status, or a campaign reaches its target. Persist notification records in MongoDB and provide real-time delivery with Socket.IO so users can view notification history. An optional `readAt` timestamp tracks read state (`null` means unread); users can mark notifications as read. Recipient mapping remains on hold.

## Audit logging

An append-only audit logging foundation is implemented through the `AuditLogs` collection, `AuditLog` model, and audit service.

The approved audit requirements include:

- Record the actor, role, action, affected resource, outcome, and timestamp.
- Capture relevant before/after snapshots and reasons where applicable.
- Distinguish successful actions, failures, denied actions, and attempts.
- Never intentionally store passwords, JWTs, or secrets in audit snapshots.
- Prevent application-level modification and deletion of existing audit records.
- Block business operations when the required initial audit write fails.

Audit logging is currently integrated with Admin user creation and Company creation/update operations. Structured snapshots are sanitized before storage. Mongoose-level update and deletion operations on audit records are blocked.

A dedicated audit-history retrieval API and complete audit coverage across future modules remain pending. Application-level restrictions do not protect against direct database or unrestricted server access. Database transactions and full atomicity between business changes and audit writes have not been established.

## Planned application pages

Planned application pages include Login, Dashboard, Companies, Company Details, Contacts, Leads, Campaigns, Campaign Details, Tasks, Notifications, User Management, and Profile. Public registration is not part of the approved design; user accounts are created by Admins through User Management. The demonstration ERP website is also planned as a separate visitor-facing experience. Navigation and access must follow role authorization.

## Approved technology architecture

| Area | Approved technology |
| --- | --- |
| Frontend | React.js, JavaScript |
| Backend | Node.js, Express.js |
| Database | MongoDB with Mongoose |
| Authentication | JWT and bcrypt |
| Real-time notifications | Socket.IO |
| API architecture | REST |

The source also names HTML5, CSS3, React Router, Axios or Fetch, and Recharts or Chart.js, and offers Tailwind CSS or Bootstrap and MongoDB Atlas or local MongoDB as alternatives. These alternatives are not selected by the approved architecture. Multer is conditional (“where applicable”).

## Database collections

The approved design contains exactly nine core business collections: **Users, Companies, Contacts, Leads, Activities, Campaigns, CampaignAccounts, Tasks, and Notifications**.

The implementation also introduces a technical **AuditLogs** collection for append-only audit history. This is an additional technical collection and is not one of the nine core business collections.

See [architecture.md](architecture.md) for relationship requirements and approved database rules.

## API references

The source's endpoints are initial references, not finalized API contracts. Currently implemented authentication endpoints and Company API operations are documented in the relevant sections above. See [architecture.md](architecture.md#initial-api-endpoint-references) for the initial endpoint references. Do not assume planned endpoints are implemented.

## Frontend and non-functional requirements

Planned frontend requirements include reusable components, React Router navigation, appropriate component structure, validated forms, backend API integration, loading and error states, success/failure messages, responsive layouts, and appropriate application state. Tables should support pagination; search should debounce where appropriate; validation errors should be meaningful; protected pages should validate authentication.

Performance requirements include avoiding unnecessary API requests and React re-renders, server-side pagination for large datasets, and query optimization. Security requirements include protected private APIs, backend input validation, role-based access control, no sensitive response data, and secrets in environment variables. Reliability requirements include centralized/appropriate error handling, invalid request and ObjectId handling, missing-record handling, and prevention of unauthorized modifications. Usability requirements include consistent design, clear navigation, useful messages, and loading indicators.

## Planned testing requirements

The source requires testing account creation and login, unauthorized access and role permissions, company changes, contact and lead management, activity recording, intent calculation, campaign creation/filtering, dashboard analytics, task creation/completion, and notification generation. Under the approved authentication decision, account creation is Admin-only and public self-registration is disabled. It recommends Postman for API testing and checking that the frontend handles failed API requests.

The current backend automated test suite contains **54 passing tests**. Run the suite from the `backend` directory using:

```bash
npm test
```

## Implementation status and setup

**Partially implemented.**

The backend currently includes:

- MongoDB connection and health handling.
- Login, bcrypt password hashing, JWT authentication and verification.
- Admin-only user creation; public self-registration is disabled.
- Role authorization middleware.
- Initial Admin seed script.
- User and Company models.
- Centralized error handling.
- Automated tests.
- Append-only audit logging foundation.
- Company listing, company details, company creation, and company updating APIs.

The Company API enforces role-based access restrictions. Admins and Sales Managers can create and update companies; Admins, Sales Managers, and Marketing Managers can view all non-archived companies; Sales Representatives can view only companies assigned to them.

The Company model includes an initial Buying Intent Score of 0, score validation, company-size calculation, assignment validation, and archive-related model rules.

The audit logging foundation records user-creation and Company API audit events. It supports sanitized structured snapshots and application-level restrictions against modifying or deleting existing audit records.

The automated test suite currently has **54 passing tests**.

The following features remain planned or incomplete:

- Company assignment workflows and archive/restore API workflows.
- Audit-history retrieval API and complete audit coverage across all modules.
- Contacts and Leads.
- Activities and website visitor tracking.
- Buying Intent Score updates based on recorded activities.
- Campaigns and CampaignAccounts.
- Tasks and Notifications.
- Dashboard analytics.
- Socket.IO notification delivery.
- React frontend and application pages.
- Search, filtering, sorting, and pagination APIs.

See the source code and tests for the current implementation.

## Unresolved design questions

- How repeated visits are identified, including the qualifying repeat-visit definition/window.
- Detailed permissions and record-level rules for modules not yet implemented.
- Remaining detailed schemas, data types, validation, timestamps, and indexes for the nine core business collections.
- Revenue currency, precision, and validation rules for Lead `estimatedValue` and Company `annualRevenue`.
- Activity visitor/company association and event/session identifier mechanics.
- Campaign enquiry definition and campaign-to-lead attribution for analytics.
- Notification recipient mapping, delivery guarantees, retries, and ordering.
- Final API contracts and selection among source-listed technology alternatives.