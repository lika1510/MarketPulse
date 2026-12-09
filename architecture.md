# MarketPulse Architecture and Requirements

## Status and source

This document records requirements from `docs/reference/MarketPulse-Problem-Statement.docx`, approved architecture/database decisions, and current implementation status. The repository contains backend APIs and a React frontend for core CRM workflows, Campaigns, Admin User Management, Profile, the in-app Activity demo, dashboards, notifications, and audit history. Campaign attribution, Company assignment workflow, several notification recipient mappings, and other items listed as unresolved below remain incomplete. Source sections are cited by stable section/module labels.

## Approved high-level architecture

```text
React.js browser application
        │ REST requests and responses
        │ Socket.IO for authenticated real-time notifications
        ▼
Node.js + Express.js API
        │ Mongoose data access
        ▼
MongoDB
```

The approved stack is React.js/JavaScript, Node.js/Express.js, MongoDB/Mongoose, JWT/bcrypt authentication, Socket.IO notifications, and REST APIs. The frontend presents role-appropriate workflows. The backend owns authentication/authorization enforcement, business logic, data access, and API responses. Dashboard data is fetched from the backend; MongoDB aggregation is used where appropriate.

The source additionally names HTML5, CSS3, React Router, Axios or Fetch, and Recharts or Chart.js. Tailwind CSS or Bootstrap and MongoDB Atlas or local MongoDB are alternatives; none is selected by the approved architecture. Multer is suggested only where file uploads apply. Do not treat alternatives as decisions.

## Current verification status

The final verification run passed the backend test suite (133/133), frontend lint, and frontend production build. Vite reports that the generated JavaScript chunk exceeds 500 kB. Backend startup connected to MongoDB Atlas, and `GET /api/health` reported server `ok` and database `connected`; the live check required execution outside the restricted sandbox because its network policy blocked Atlas SRV DNS. These results do not represent manual end-to-end verification of every browser workflow. Automated route/model coverage commonly uses mocks, and live Resend email delivery remains unverified.

## Roles and authorization requirements

Source §5 specifies these responsibilities:

- **Admin:** complete application access; manage users; create, update, and delete user accounts; assign roles; view all companies, leads, and campaigns; access application-wide analytics; manage system settings.
- **Sales Manager:** view company accounts; manage sales representatives; assign companies and leads to representatives; monitor lead conversion; track sales performance; view sales analytics.
- **Sales Representative:** view assigned companies and their activities; manage assigned leads; update lead status; add follow-up tasks; record notes and interactions.
- **Marketing Manager:** create campaigns; define target audiences; select target companies; monitor campaign performance; view marketing analytics.

The application must restrict access to permitted functionality, protect frontend routes and backend APIs, validate authentication on the backend, and prevent unauthorized data modification. The source gives role responsibilities but not a complete resource-level permission matrix; that finer matrix remains unresolved.

## Approved collections and database decisions

The database has exactly nine approved collections:

1. **Users** — application users and roles.
2. **Companies** — target business accounts.
3. **Contacts** — people associated with companies.
4. **Leads** — potential sales opportunities.
5. **Activities** — website activity records.
6. **Campaigns** — marketing campaigns.
7. **CampaignAccounts** — companies associated with campaigns.
8. **Tasks** — follow-up tasks.
9. **Notifications** — user notifications.

Approved database rules:

- Archive companies rather than permanently deleting them. The source allows deleting or archiving companies; this approved decision selects archiving.
- Use unique activity-event identifiers to prevent accidental duplicate processing.
- Enforce uniqueness for each campaignId + companyId association in CampaignAccounts.
- Use only the one approved Buying Intent Score; do not add an Engagement Score.
- Calculate campaign analytics from related database records rather than duplicate analytics counters.
- Store `estimatedValue` on Leads. Revenue Pipeline is the sum for open Leads with statuses `New`, `Contacted`, `Qualified`, `Proposal`, and `Negotiation`; exclude `Converted` and `Lost`.
- Store optional `Companies.assignedSalesRepresentativeId` as a reference to `Users`; only a User with the Sales Representative role may be assigned. Do not use `assignedTo` as a Company field.
- Keep Company archive request and decision history embedded in Company history. Admins may archive directly; Sales Managers may submit justified requests; Admins approve or reject; only Admins may restore. Preserve related records and prohibit permanent Company deletion.
- An unassigned Company may remain unassigned for at most 48 hours. An overdue Company remains active and still requires assignment.

The source requires appropriate Mongoose schemas, references, validation, data types, timestamps, indexes for frequently queried fields, relationships, and avoiding unnecessary duplication. It asks for a database schema or ER diagram before complete backend development. These are design requirements; they do not define the full schema for every collection.

## Source-defined relationships and data requirements

### Functional relationships

The source specifies:

- A Company may have multiple Contacts; each Contact belongs to exactly one Company.
- Each Lead references exactly one Company and one Contact; the Contact must belong to that Company. Every Lead is assigned to exactly one Sales Representative.
- Sales Managers assign Companies and Leads to representatives; representatives view their assigned Companies and Leads.
- Activities are visible in the corresponding Company activity timeline.
- CampaignAccounts associate Companies with Campaigns; Campaigns are created by a user (the campaign information identifies the creator as the marketing manager).
- Tasks are assigned to Users and associated with Companies or Leads.
- Notifications are user notifications and are retained so users can view prior notifications.

The broader project functionality also requires Companies to have Contacts, Leads, and Activities; Contacts to be associated with Leads; Campaigns to contain CampaignAccounts; and Notifications to belong to Users. The functional links are requirements; precise stored references, cardinality, and field names are technical schema decisions unless a source field below names them.

### Companies

Module 2 defines these Company attributes: company name, website, industry, location (city or country), employee count, annual revenue (estimated annual revenue), company size, status, calculated intent score, and creation date. Company size values are **Small, Medium, Large**; account statuses are **Prospect, Customer, Inactive**. Annual revenue is a Company attribute and is distinct from Lead `estimatedValue`. Approved Company-size thresholds are Small (1–50 employees), Medium (51–500), and Large (above 500).

Planned Company operations include add, list, details, update, archive under the approved rule, search by name, filter by industry/location/size/status, sort by intent score/revenue, and paginate. A newly added Company is stored in MongoDB and becomes available in the listing. Query operations must use backend data.

Company assignment uses optional `assignedSalesRepresentativeId` referencing a User who must have the Sales Representative role. An unassigned Company must be assigned within 48 hours of creation; overdue unassigned Companies remain active and require assignment. Archive requests and decisions are embedded in Company history. Admins may archive directly; Sales Managers may submit requests with a reason; Admins approve or reject; only Admins may restore. Archive operations preserve related Contacts, Leads, Activities, CampaignAccounts, and historical relationships. Permanent Company deletion is prohibited.

### Contacts and Leads

Source Contact attributes (Module 3): first name, last name, email, phone, designation, associated Company ID, and creation timestamp. A Company can have multiple Contacts. Contact operations include add, edit, delete, list by Company, and search. Contacts are also associated with Leads.

Leads are associated with a Company and Contact, assigned to Sales Representatives, and support status changes, notes, follow-up scheduling, and conversion tracking. Required statuses: **New, Contacted, Qualified, Proposal, Negotiation, Converted, Lost**. A representative sees assigned leads and updates progress; a Sales Manager sees leads across their team. Each Lead has an `estimatedValue`; currency, precision, and validation remain unspecified. Revenue Pipeline is the sum of `estimatedValue` for Leads in open statuses **New, Contacted, Qualified, Proposal, Negotiation**, excluding **Converted** and **Lost**. No separate Opportunity collection is added.

### Website Activities and visitor identity

Module 4 requires a demonstration website for the fictional ERP software with Homepage, Product, Pricing, About, and Contact pages and a brochure download. It records and sends relevant events to the MarketPulse backend. Events are **Homepage Visit, Product Page Visit, Pricing Page Visit, Brochure Download, Contact Form Submission, Repeated Visit**. Use a browser-based `visitorId` reused across visits from the same browser and a `sessionIdentifier` that changes for each new session. Do not use IP-based identification or commercial visitor-enrichment services. Persistence and visitor-to-Company linking remain unresolved. Every genuine event receives a unique `eventId`; duplicate IDs must not be processed, while genuine repeated visits with different IDs are allowed.

Source Activity information includes a Company ID or associated visitor ID, event type, visited page, timestamp, session identifier, and optional event metadata. Tracked events appear in the related Company activity timeline. A contact enquiry records an activity and may optionally create a Lead. Visitor identities may be simulated or associated through a demonstration form; commercial-grade anonymous identification and IP-based company enrichment are not required.

Exact visitor/company linking, session and event identifier generation, metadata validation, and treatment of unknown visitors require technical decisions. Preserve the approved unique event identifier rule.

## Buying Intent Score

The source’s scoring contributions (Module 5) are:

| Activity | Points |
| --- | ---: |
| Homepage Visit | +5 |
| Product Page Visit | +10 |
| Pricing Page Visit | +20 |
| Brochure Download | +15 |
| Contact Form Submission | +30 |
| Repeated Website Visits | +10 |

Each Company starts at 0. Add qualifying activity points and cap the score at 100 using `min(previousScore + activityPoints, 100)`. The source labels classifications **Low Intent (0–39), Medium Intent (40–69), High Intent (70–100)**. The approved project wording is **Low (0–39), Medium (40–69), High (70–100)**. Do not add a second score.

Planned behavior: calculate on the backend when activities are recorded, update the Company score, classify companies, display the score in Company listings, show its breakdown in Company details, sort companies by score, and prevent duplicate event processing. Do not introduce a second score.

The qualifying repeat-visit definition/window remains unresolved. No score reset or decay behavior is approved.

## Campaigns and campaign analytics

Module 6 requires marketing managers to create/edit campaigns, define target audiences, review matching Companies, manually select target Companies, track campaign status, and view performance. Approved campaign lifecycle: archive campaigns rather than permanently delete them; archived campaigns are excluded from the default listing and retain historical associations and analytics. Campaign membership is fixed in CampaignAccounts; later Company changes do not silently change membership. Source Campaign attributes: campaign name, description, target industry, target location, minimum intent score, start date, end date, status, and creator. `targetIndustry`, `targetLocation`, and `minimumIntentScore` are required and each campaign has one industry and one location. Optional `targetCompanySizes` may contain one or more sizes; empty or omitted means no size restriction. Status values are **Draft, Active, Completed**.

Required campaign analytics:

- Total targeted companies
- Total contacts targeted
- Number of enquiries
- Number of converted leads
- Campaign conversion rate

Email delivery and advertising integrations are not mandatory; campaign engagement may be simulated or recorded through the demonstration website. Analytics must be calculated from related records; do not add duplicate counters. The exact relationships and definitions used to derive each metric still need schema/query design.

## Dashboards

Module 7 requires these metrics: total companies, total contacts, total leads, high-intent accounts, active campaigns, converted leads, conversion rate, and revenue pipeline. Revenue pipeline is described as the estimated value of open opportunities. Required charts: Leads by status, Companies by industry, Monthly lead generation, Campaign performance, High-intent companies, and Sales Representative performance.

Dashboard data must be fetched from backend APIs, reflect actual database records, update as underlying records change, and be filtered by authorization. Use MongoDB aggregation pipelines for relevant analytical queries. Revenue Pipeline is the sum of `estimatedValue` on open Leads (`New`, `Contacted`, `Qualified`, `Proposal`, `Negotiation`); Converted and Lost Leads are excluded. Currency, precision, and validation remain unspecified.

## Tasks and notifications

Module 8 requires tasks assigned to Users, associated with Companies or Leads, given due dates, updated, completed, and viewed as pending or overdue. Every Task is assigned to exactly one User and must reference a Company, a Lead, or both. If both are set, the Lead must belong to that Company. Persist only **Pending, In Progress, Completed**; display **Overdue** when the due date has passed and the Task is not Completed.

Notifications must be generated when:

- A high-intent Company is identified.
- A new Lead is assigned.
- A follow-up Task is approaching its due date.
- A Lead changes status.
- A Campaign reaches its target.

Notifications are persisted in MongoDB and delivered in real time over authenticated Socket.IO connections. `readAt: null` means unread; users can mark their own notifications as read. Supported notification types are high intent, new lead assigned, task due, lead status changed, and campaign target reached. Automatic event-to-recipient mapping remains unresolved: notification creation accepts an explicit User recipient, and business events do not infer one. Delivery guarantees, retries, and ordering remain unresolved.

## Audit history

The existing append-only AuditLog model and audit service support durable Admin audit history. The Admin-only history API supports search, filters, date ranges, and pagination; the frontend displays actor, action, affected record, timestamp, outcome, reason, and sanitized before/after values. Audit records have no application update or delete API, and model middleware blocks update and deletion operations. Admin user creation and Company, Contact, Lead, Task, and activity recording operations are audited; denied audit-history access and history viewing are also recorded. Snapshot sanitization removes password, token, and secret fields. Direct database access and audit-write atomicity remain outside these application-level controls.

## Pages, frontend, and non-functional requirements

Source §7 lists these application pages: Login, Register, Dashboard, Companies, Company Details, Contacts, Leads, Campaigns, Campaign Details, Tasks, Notifications, User Management, and Profile. The demonstration ERP website described in Module 4 is an additional visitor-facing experience. Navigation and page access must follow roles.

Source §10 frontend requirements: reusable components, React Router navigation, proper component structure, form validation, API integration, loading states, error handling, success/failure messages, responsive layouts, and appropriate state management. Tables support pagination; search uses debouncing where appropriate; forms show meaningful validation errors; protected pages validate authentication.

Source §11 non-functional requirements:

- **Performance:** avoid unnecessary API requests and React re-renders; use server-side pagination for large datasets; optimize frequent MongoDB queries.
- **Security:** hash passwords, protect private APIs, validate input on the backend, apply RBAC, avoid sensitive API response data, and store secrets in environment variables.
- **Reliability:** handle errors, invalid requests, invalid MongoDB ObjectIds, missing records, and unauthorized data modification.
- **Usability:** consistent interface, useful messages, responsive layouts, loading indicators, and clear navigation.

## Initial API endpoint references

Section 9 labels these as an **initial reference**, not a finalized API contract. Exact payloads, authorization, validation, error formats, and whether to adopt each reference remain to be decided.

| Method | Endpoint | Source-described purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Register user |
| POST | `/api/auth/login` | Login user |
| GET | `/api/users` | Get users |
| GET | `/api/companies` | Get companies |
| POST | `/api/companies` | Create company |
| GET | `/api/companies/:id` | Get company details |
| PUT | `/api/companies/:id` | Update company |
| DELETE | `/api/companies/:id` | Delete company (initial reference; approved company policy is archive rather than permanent deletion) |
| GET | `/api/contacts` | Get contacts |
| POST | `/api/contacts` | Create contact |
| GET | `/api/leads` | Get leads |
| POST | `/api/leads` | Create lead |
| PUT | `/api/leads/:id` | Update lead |
| GET | `/api/activities` | Get activities |
| POST | `/api/activities` | Record activity |
| GET | `/api/campaigns` | Get campaigns |
| POST | `/api/campaigns` | Create campaign |
| GET | `/api/tasks` | Get tasks |
| POST | `/api/tasks` | Create task |
| GET | `/api/notifications` | Get notifications |
| GET | `/api/analytics/dashboard` | Get dashboard analytics |

The source permits additional endpoints as needed, but this is not authorization to invent API behavior without requirements.

## Other source guidance and unresolved design

The source suggests separating backend business logic from routes, centralized error handling, and appropriate HTTP status codes. It gives an example backend folder layout (`config`, `models`, `controllers`, `routes`, `middleware`, `services`, `utils`, `app.js`, `server.js`); this is a suggestion, not an existing repository convention or approved required layout.

Resolve these before finalizing database implementation:

- Exact schema fields/types/validation/references/cardinality/timestamps/indexes for the nine collections.
- How repeated visits are identified, including the qualifying repeat-visit definition/window.
- Detailed role permission matrix beyond source responsibilities.
- Visitor ID persistence and visitor-to-Company linking, event/session identifier generation, and campaign-to-Lead attribution for analytics.
- Notification recipient mapping, delivery guarantees, retries, and ordering.
- Final API contracts and selected technology alternatives.
- Detailed Company archive-request, decision, restore, and filtering implementation contracts; the approved policy and embedded history representation remain fixed.
- Campaign archive storage mechanism and filtering implementation; the approved policy is archive rather than permanent deletion.

Do not silently resolve missing requirements by changing the approved architecture or adding collections/fields. Refer to the source problem statement and record unresolved decisions explicitly.
