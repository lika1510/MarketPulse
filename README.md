# MarketPulse

## 1. Introduction

MarketPulse is a student-built web application for managing business-to-business (B2B) sales and marketing work. It is designed for a fictional company that sells ERP software to jewellery manufacturers, wholesalers, and retailers.

The application brings company accounts, contacts, sales leads, website activity, buying intent, campaigns, follow-up tasks, notifications, and dashboards into one workspace. Employees sign in with one of four roles: Admin, Sales Manager, Sales Representative, or Marketing Manager.

This README describes the code that is in this repository today. A feature described as a requirement or future improvement is not necessarily implemented. See [Current limitations](#26-current-limitations) before presenting the project.

> **Project scope:** MarketPulse is for the company’s own employees. It does not have a customer login, customer role, or customer dashboard. The “ERP demonstration website” is an authenticated testing page inside the employee application.

## 2. What problem MarketPulse addresses

A sales team may keep prospect details in separate spreadsheets, email inboxes, and notes. That makes it difficult to answer questions such as:

- Which jewellery businesses might be interested in the ERP product?
- Who is the right contact at each business?
- Which sales representative is following up?
- What has a prospect done on the demonstration website?
- Which leads need attention, and what is their estimated value?
- Which companies match a marketing campaign’s targeting rules?

MarketPulse provides shared records and role-appropriate views for those activities. It helps staff organize their work and prioritize follow-up. It does not automatically identify anonymous website visitors as real-world companies, and it does not use a machine-learning service to predict intent. Buying Intent is calculated using the explicit point rules documented below.

## 3. Business scenario

Imagine a fictional software company selling an ERP system to the jewellery trade.

A jewellery manufacturer, wholesaler, or retailer may become a **Company** record in MarketPulse. People who work there are stored as **Contacts**. When a potential sales opportunity is identified, an employee creates a **Lead** linked to one Company and one Contact, and assigns it to a Sales Representative.

The Company’s Buying Intent Score can increase when a user records qualifying website activity for it. Sales staff can track the Lead and create follow-up Tasks. Marketing staff can create Campaigns and manually select Companies that match the Campaign criteria.

The scenario is a demonstration for an educational project. The ERP shown in the demo is fictional; its pages do not claim that a real ERP product is connected to MarketPulse.

## 4. Objectives and key features

The implemented application provides:

- Login, protected employee pages, JWT authentication, and role checks.
- Admin-managed user accounts for the four approved roles.
- Company, Contact, Lead, and Task records linked in MongoDB.
- Company archiving and restoration instead of permanent Company deletion.
- Activity recording through an authenticated ERP demonstration page.
- One rule-based Buying Intent Score per Company.
- Campaign setup, targeting criteria, and manual Company selection.
- Backend-generated dashboards and charts based on stored records.
- Per-user Notifications, including an automatic notification when a Lead is assigned.
- Admin Audit History for supported administrative and business operations.
- Forgot-password and reset-password flows that can send email through Resend when configured.

These are not all complete product requirements. For example, Campaign attribution, automatic Company assignment, and several notification triggers still need decisions or implementation. Limitations are listed later in this document.

## 5. Technology stack

| Technology | Where it is used | In simple terms |
| --- | --- | --- |
| JavaScript | Frontend and backend | The programming language used to implement the application. |
| React | Frontend | Builds the screens from reusable UI components. |
| React Router | Frontend | Chooses which page to show for a URL such as `/leads`. |
| Axios | Frontend | Sends HTTP requests from pages to the backend API. |
| Recharts | Frontend | Draws dashboard charts from data returned by the API. |
| CSS | Frontend | Controls layout, colors, spacing, and responsive presentation. |
| Vite | Frontend development and builds | Runs the local React development server and creates the production bundle. |
| Node.js | Backend runtime | Runs JavaScript on the server. |
| Express | Backend | Defines API routes, middleware, and HTTP responses. |
| MongoDB | Database | Stores application records as documents in collections. Atlas is supported through the connection string. |
| Mongoose | Backend data layer | Defines document shapes, references, validation, indexes, and database queries. |
| bcrypt | Backend authentication | Hashes passwords so the original password is not stored. |
| JSON Web Token (JWT) | Authentication | Carries a signed identity token with authenticated API requests. |
| Socket.IO | Backend and frontend | Delivers persisted notifications to the signed-in user in real time. |
| Resend | Password reset email | Sends reset email when its API key and sender settings are configured. |
| Node.js `node:test` and `node:assert` | Backend tests | Run automated checks without adding a separate test framework. |

There is no AI/ML model or AI API integration in the current code. Buying Intent uses a transparent, fixed point calculation.

## 6. System architecture and request flow

The browser does not connect directly to MongoDB. It sends requests to the Express API, and the backend reads or writes the database.

```text
Employee using a browser
          │
          ▼
React pages ── Axios HTTP request with JWT ──► Express API
  │                                             │
  │ React Router                                ├─ Authentication and role middleware
  │ Recharts                                    ├─ Validation and route logic
  │ CSS                                         ├─ Mongoose models and queries
  │                                             │
  ◄──────────── JSON response ──────────────────┤
                                                ▼
                                             MongoDB
                                                │
                     ┌──────────────────────────┴───────────────────┐
                     │                                              │
              Socket.IO notification                         Resend email
              to authenticated user                          for password reset
```

A typical request works like this:

1. A user signs in. The backend checks the normalized email and compares the submitted password with the stored bcrypt hash.
2. The backend returns a signed JWT and safe user details. The frontend stores that session in browser local storage.
3. An authenticated page sends the JWT in the `Authorization: Bearer <token>` header.
4. Authentication middleware verifies the token and checks that the user still exists. A role check or record filter then decides what that user may do.
5. An Express route validates request data and uses a Mongoose model to read or update MongoDB.
6. The backend returns JSON. The page displays the result or a useful error message.
7. When an explicitly addressed Notification is created, it is saved to MongoDB and then sent to the matching Socket.IO user room.

The backend connects to MongoDB before opening its HTTP port. If the initial connection fails, the server does not begin accepting requests. `GET /api/health` reports server and database status separately.

## 7. Folder structure

The repository has separate backend and frontend applications. There is no root-level package file; install dependencies in each application folder.

```text
Marketpulse/
├── README.md                         # This project and setup guide
├── AGENTS.md                         # Instructions for coding agents
├── architecture.md                   # Architecture, requirements, and design status
├── project.md                        # Product context and approved decisions
├── docs/
│   ├── database-schema-proposal.md   # Proposed schema documentation
│   ├── database-er-diagram.md        # Proposed relationship diagram
│   └── reference/
│       └── MarketPulse-Problem-Statement.docx
├── backend/
│   ├── .env.example                  # Safe environment-variable template
│   ├── package.json                  # Backend scripts and dependencies
│   ├── package-lock.json
│   ├── scripts/
│   │   └── seedAdmin.js              # One-time initial Admin seed
│   ├── src/
│   │   ├── app.js                    # Express configuration and route mounts
│   │   ├── server.js                 # MongoDB startup and HTTP/Socket.IO server
│   │   ├── config/
│   │   │   ├── database.js           # Mongoose connection
│   │   │   └── jwt.js                # JWT issuer, audience, and validation
│   │   ├── middleware/
│   │   │   ├── authenticate.js       # HTTP JWT authentication
│   │   │   ├── authenticateSocket.js  # Socket.IO JWT authentication
│   │   │   ├── authorizeRoles.js     # Reusable role gate
│   │   │   ├── auditUserCreation.js  # Audit before user creation
│   │   │   ├── notFound.js           # API 404 handling
│   │   │   └── errorHandler.js       # Central Express error responses
│   │   ├── models/                   # Mongoose schemas and models
│   │   ├── routes/                   # HTTP route handlers and validation
│   │   └── services/                 # Audit, email, and Socket.IO helpers
│   └── test/                         # Built-in Node.js automated tests
└── frontend/
    ├── index.html                    # Vite HTML entry point
    ├── package.json                 # Frontend scripts and dependencies
    ├── package-lock.json
    ├── vite.config.js
    ├── public/                      # Public static assets
    └── src/
        ├── main.jsx                 # React application entry point
        ├── App.jsx                  # Login, routing, session, dashboard
        ├── App.css
        ├── index.css                # Shared visual styles
        ├── components/
        │   └── Sidebar.jsx          # Role-aware navigation
        └── pages/                   # CRM, marketing, and account pages
```

There is no separate backend `controllers/` directory: route files contain the Express handlers and validation. There is no shared frontend API-service directory: pages create Axios clients with the configured API base URL and the current JWT.

The main source files are:

- **Models:** Activity.js, AuditLog.js, Campaign.js, CampaignAccount.js, Company.js, Lead.js, Notification.js, Task.js, User.js, and contacts.js.
- **Routes:** Leads.js, activities.js, auditLogs.js, auth.js, campaigns.js, companies.js, contact.js, dashboard.js, health.js, notifications.js, and tasks.js.
- **Middleware:** auditUserCreation.js, authenticate.js, authenticateSocket.js, authorizeRoles.js, errorHandler.js, notFound.js.
- **Services:** auditService.js, notificationService.js, passwordResetEmail.js, socketService.js.
- **Frontend pages:** AuditHistoryPage, CampaignsPage, CompaniesPage, ContactsPage, DemoWebsitePage, ForgotPasswordPage, LeadsPage, NotificationsPage, ProfilePage, ResetPasswordPage, TasksPage, and UserManagementPage. The dashboard is currently defined in App.jsx.
- **Backend tests:** test files cover activities, app route mounts, audit logging, authentication/authorization, campaigns, companies, contacts, dashboard, errors, health, leads, notifications, password reset, tasks, and user management.

## 8. The four employee roles

The backend enforces permissions. Hiding a link in the sidebar is not the security boundary.

| Role | What the current application allows | Main restrictions |
| --- | --- | --- |
| **Admin** | Manage Users and roles; view Companies, Contacts, Leads, Campaigns, Tasks, Notifications, dashboards, and Audit History; create/update most CRM records; approve archive requests; archive and restore Companies; create and manage Campaigns. | Cannot remove or demote the last Admin. User deletion is refused when stored records refer to that User. Company records cannot be permanently deleted. |
| **Sales Manager** | Create and update Companies; submit Company archive requests with a reason; manage Contacts and Leads; assign/reassign Leads; view team-wide Leads; manage Tasks assigned to Sales Representatives; view dashboard and CRM records. | Cannot directly archive or restore a Company. There is no Company assignment workflow. Task visibility covers Tasks assigned to Sales Representatives because no separate team-membership data is modeled. |
| **Sales Representative** | View assigned Companies, their Contacts and buying activity; view and update assigned Leads; create Tasks for themselves and manage their Tasks; use the dashboard and Notifications. | Cannot see another representative’s restricted Companies or Leads, reassign Leads, create Leads, archive/restore Companies, or access Admin pages. |
| **Marketing Manager** | View Companies, Contacts, Leads, dashboards, Campaigns, and Notifications; create and edit Campaigns and select matching Companies for audiences. | Leads are view-only. Tasks are not accessible. The campaign performance metrics that need attribution are not reported as campaign results. |

All roles use authenticated sessions. The UI exposes some pages only to relevant roles; the API also checks permissions and record access.

## 9. Authentication and authorization

### Login

- Public login is `POST /api/auth/login`.
- Emails are trimmed and normalized to lowercase.
- Passwords are hashed with bcrypt. Login compares the submitted password with the stored hash.
- A successful login returns a JWT and safe user details. The password hash is excluded.
- Tokens are signed using HS256, an issuer, an audience, and the configured expiration (the example is one hour).
- The frontend stores the current token and user details under `marketpulse_session` in local storage.

### Protected API routes

For protected requests, the browser sends:

```http
Authorization: Bearer <JWT>
```

The `authenticate` middleware verifies signature, algorithm, issuer, audience, and expiration, then checks the current User in MongoDB. A missing, expired, malformed, or stale token returns **401 Unauthorized**. A signed-in user with a disallowed role receives **403 Forbidden**.

`authorizeRoles(...)` is a reusable role-checking middleware. Routes also filter database queries by the current user where needed, such as restricting a Sales Representative to assigned Leads and Companies.

### Account creation and password reset

- Public self-registration is disabled. Admins create accounts through User Management.
- The one-time seed script can create the initial Admin from environment variables; it does not hardcode credentials.
- Forgot password responds without confirming whether an email exists. A random reset token is emailed; only its hash is stored on the User.
- Reset tokens expire after 30 minutes and are consumed when a password is reset.
- Resend delivery requires a working API key and verified sender configuration.
- Logout removes the browser’s stored session. JWTs are stateless; there is no logout endpoint, token blacklist, or refresh-token flow. A copied token remains usable until expiry or until its account is removed.

## 10. Companies and company management

A Company represents a prospect or customer organization. Current model fields include:

- `companyName`, `website`, `industry`, and `location` with optional `city`, `state`, and `country`.
- `employeeCount`, `annualRevenue`, derived `companySize`, and `status`.
- One Buying Intent field, `intentScore`, from 0 to 100.
- Optional `assignedSalesRepresentativeId` and the 48-hour `assignmentDueAt`.
- Archive timestamp, Admin reference, embedded archive request/decision history, and Mongoose timestamps.

Company sizes are calculated from employee count: **Small** is 1–50, **Medium** is 51–500, and **Large** is over 500. Status values are **Prospect**, **Customer**, and **Inactive**.

The Companies page supports search, industry/size filters, sorting, pagination, details, and create/edit operations. Sales Managers can submit a justified archive request. An Admin can approve or reject it, archive a Company directly, and restore an archived Company. Archiving preserves related records; it does not cascade-delete Contacts, Leads, Activities, or Campaign membership.

The field for Sales Representative assignment exists and affects access filtering. An API/UI workflow for assigning a Company has not been implemented, so staff cannot complete Company assignment through the current interface. Overdue unassigned Companies remain active; no assignment scheduler is running.

## 11. Contacts and Leads

### Contacts

Each Contact belongs to exactly one Company. Current fields are first name, last name, email, optional phone and designation, Company reference, and creation timestamp. Contact email is normalized and format-checked; duplicate emails within the same Company are prevented by a compound index.

The Contacts page can search and filter, show details, and create, edit, or delete a Contact. Only Admins and Sales Managers may change Contacts. A Contact cannot be moved to another Company while Leads reference it, and deletion is blocked while a Lead references it. Sales Representatives only see Contacts at assigned Companies.

### Leads

A Lead is a sales opportunity linked to exactly one active Company and exactly one Contact at that same Company. It is assigned to exactly one Sales Representative and includes `estimatedValue` and `status`.

Allowed statuses are:

`New` → `Contacted` → `Qualified` → `Proposal` → `Negotiation` → `Converted`

A Lead can also become `Lost`.

Admins and Sales Managers create, view, update, assign, and reassign Leads. Sales Representatives see and update only assigned Leads; they cannot change the Company, Contact, or assignment. Marketing Managers have view-only access. Server-side validation checks Company, Contact, and assignee references, including that the Contact belongs to the selected Company and the assignee has the Sales Representative role.

The Leads page supports search and filters, detail views, forms, status changes, assignment selection, and an estimated-value/pipeline view. The pipeline includes open statuses **New, Contacted, Qualified, Proposal, Negotiation**, and excludes **Converted** and **Lost**.

## 12. Website activity and the ERP demonstration website

The **Demo website** page is an authenticated employee tool that imitates a small ERP website journey. It contains Home, Product, Pricing, About, and Contact pages, plus a downloadable text overview.

Before starting a journey, the employee explicitly selects an accessible real Company from the backend. This is only a test choice; it does not claim that an anonymous visitor actually belongs to that Company. Selecting “Submit enquiry” records an Activity only. It does not create a Contact or Lead.

The page sends activity records to `POST /api/activities` with a unique event ID, selected Company ID, browser visitor ID, session ID, and event type. A backend authorization check still applies. Company activity can be viewed as a timeline.

## 13. Buying Intent Score

Each Company has **one** Buying Intent Score. The initial value is 0. Qualifying event contributions are:

| Event | Points |
| --- | ---: |
| Homepage Visit (`HomepageView`) | +5 |
| Product Page Visit (`ProductView`) | +10 |
| Pricing Page Visit (`PricingView`) | +20 |
| Brochure Download | +15 |
| Contact Form Submission | +30 |
| Repeated Website Visits (`RepeatedVisit`) | +10 when a qualifying repeat rule is approved |

The score is capped at **100**. Classifications are **Low: 0–39**, **Medium: 40–69**, and **High: 70–100**. The dashboard counts a Company as high intent at 70 or above.

### How a score update works

1. The authenticated user submits an Activity for a Company they may access.
2. The API validates the event and Company. A Sales Representative may submit only for an assigned Company.
3. The unique `eventId` prevents the same event from being processed twice.
4. When MongoDB transactions are available, the Activity insert and capped Company score update run in one transaction.
5. If transactions are unavailable, the backend saves the unique Activity and recalculates the score from stored events. Retrying after a partial failure is safe because the score comes from the unique event records.
6. A duplicate event is acknowledged without awarding points again.

**RepeatedVisit is not currently accepted from clients.** Its +10 contribution is documented, but repeat identity and time-window rules have not been approved. The system does not invent a repeat rule. There is no separate Engagement Score.

Company details show the actual activity history and contribution breakdown. Visitor-to-Company attribution beyond the explicit demo selection is not implemented.

## 14. Campaign management and analytics

Campaigns include a name, description, target industry, target location, minimum Buying Intent score, optional target company sizes, optional dates, status, creator, and archive timestamp. Statuses are **Draft**, **Active**, and **Completed**.

Admins and Marketing Managers can create/update Campaigns, review matching active Companies, manually select the audience, inspect Campaign details, and archive a Campaign. The API permits authenticated roles to read Campaigns, but the frontend Campaign page is shown to Admins and Marketing Managers. Each selected Company is stored in `CampaignAccounts`; a unique compound index prevents adding the same Company to one Campaign twice.

Target matching checks the selected industry, whether the selected location exactly matches a Company city/state/country value, the minimum intent score, and optional company-size values. Audience selection is manual; later Company data changes do not silently change the saved membership.

The Campaign page reports targeted Companies and their related Contacts. It can also show related enquiry Activity and Converted Lead counts as **contextual counts only**. Those enquiries and Leads are not proven to have come from that Campaign. The source-required Campaign conversion rate and Campaign performance chart are therefore not calculated or shown. Campaigns are archived, not permanently deleted; Admins can include archived Campaigns in the list, but archived Campaign detail retrieval is not available through the current API.

## 15. Dashboards, metrics, and charts

The dashboard is loaded from `GET /api/dashboard`; values are calculated from MongoDB records, not hardcoded example metrics.

### Metrics

- Total active Companies.
- Total Contacts at active Companies.
- Total Leads.
- High-intent Companies (score at least 70).
- Active Campaigns.
- Converted Leads.
- Conversion rate: converted Lead count divided by total Lead count, expressed as a percentage.
- Revenue Pipeline: sum of `estimatedValue` for Leads in **New**, **Contacted**, **Qualified**, **Proposal**, and **Negotiation**. **Converted** and **Lost** are excluded.

### Charts and lists

The backend returns data for:

- Leads by status.
- Companies by industry.
- Monthly Lead generation.
- High-intent Companies.
- Sales Representative performance, including lead counts, converted Lead counts, and pipeline amounts.

A Campaign performance chart is not included because Campaign-to-enquiry and Campaign-to-Lead attribution is undefined. Dashboards show empty states when no chart data is available.

Sales Representatives’ dashboard data is filtered to their assigned Companies and Leads. Other roles currently receive dashboard data across active Companies and Leads allowed by their API role. MongoDB aggregation is used for the charts and pipeline.

## 16. Tasks and Notifications

### Tasks

A Task is assigned to exactly one existing User and refers to a Company, a Lead, or both. If both are selected, the Lead must belong to the selected Company. The due date is optional. Persisted statuses are **Pending**, **In Progress**, and **Completed**. **Overdue** is derived from due date and completion state; it is not stored as a separate status. The current Task schema does not define a title field.

- Admins can manage all Tasks and assign them to Users.
- Sales Managers can manage Tasks assigned to Sales Representatives.
- Sales Representatives can create Tasks for themselves and manage their own Tasks; they cannot reassign an existing Task.
- Marketing Managers cannot access Tasks.

### Notifications

Notifications are saved in MongoDB per recipient and have one of the approved types: High Intent, New Lead Assigned, Task Due, Lead Status Changed, or Campaign Target Reached. `readAt: null` means unread; a timestamp means read. Users can only view and mark their own notifications as read. Authenticated Socket.IO connections join a user-specific room for real-time delivery.

The current automatic trigger is **New Lead Assigned**: the explicitly assigned Sales Representative is notified on Lead creation and reassignment. Recipient mappings/triggers for High Intent, Task Due, Lead Status Changed, and Campaign Target Reached are not implemented because the mapping/timing rules remain unresolved. There is no Task due-date scheduler.

## 17. Audit History

Audit History is available to Admins. Audit records include actor and role, action, resource type and ID, outcome, time, and optional before/after values, reason, and request details. The history page supports search, filters, date ranges, and pagination.

The audit service sanitizes sensitive fields such as passwords, tokens, and secrets. The AuditLog model prevents application-level updates or deletions; records are append-only through the application. Actions on Users, Companies, Contacts, Leads, Tasks, Campaigns, Activities, and Audit History are integrated with audit logging where the corresponding routes implement it.

This protection is at the application/model layer. A person with unrestricted direct database access could still change database records. Full transaction-level atomicity between every business change and its audit record is not guaranteed.

## 18. Database collections and relationships

The project requirements define nine main business collections. The implemented audit module also stores technical audit records in an AuditLog collection; it is documented separately rather than counted as a business collection.

| Collection/model | What it stores | Important links |
| --- | --- | --- |
| **Users** | Normalized email, password hash, role, timestamps, and private hashed password-reset token/expiry fields. | Referenced by Company and Lead assignments, Campaign creator, Task assignee, Notification recipient, archive history, and audit records. |
| **Companies** | Company name, website, industry, location, employee count, annual revenue, size, status, one intent score, optional Sales Representative assignment, assignment deadline, and archive history. | Parent of Contacts, Leads, and Activities; linked to Campaigns through CampaignAccounts; referenced by Tasks. |
| **Contacts** | First/last name, email, optional phone/designation, Company reference, and creation time. | Each Contact belongs to one Company and may be referenced by Leads. |
| **Leads** | Company, Contact, assigned Sales Representative, estimated value, status, and timestamps. | Each Lead links one Company and one Contact; Task may refer to it. |
| **Activities** | Unique event ID, Company, visitor/session identifiers, event type, occurrence time, and timestamps. | Belongs to a Company; updates that Company’s intent score. |
| **Campaigns** | Campaign criteria, dates, status, creator, archive marker, and timestamps. | Created by a User and linked to Companies through CampaignAccounts. |
| **CampaignAccounts** | One Campaign-to-Company membership record. | Connects a Campaign and a Company; unique on the pair `campaignId + companyId`. |
| **Tasks** | Assignee, optional Company and/or Lead, optional due date, status, and timestamps. | Belongs to one User and at least one Company or Lead. |
| **Notifications** | Recipient User, type, read timestamp, and timestamps. | Belongs to one User. |
| **AuditLog** (technical) | Append-only user/system activity history, result, and optional context/snapshots. | Actor is a User for employee actions; may be a System actor. |

### Relationship summary

- One Company can have many Contacts, Leads, Activities, and CampaignAccount links.
- Every Contact belongs to one Company. A Lead must reference a Contact at its own Company.
- Every Lead belongs to one Company and is assigned to one Sales Representative.
- CampaignAccounts connect Campaigns and Companies and prevent duplicate pairs.
- A Task belongs to one assigned User and may refer to a Company, a Lead, or both.
- A Notification belongs to one User.
- A Campaign records the User who created it.
- Company-to-Sales Representative assignment is stored as an optional User reference, but the workflow to assign a Company is not implemented.

The schema proposal and ER diagram in `docs/` are design references. The running models in `backend/src/models/` define the current code behavior.

## 19. Backend API endpoints

Except for the health, login, forgot-password, and reset-password endpoints, APIs below require a valid Bearer JWT unless noted otherwise. Server-side permissions apply even when a frontend link is hidden.

| Module | Method and endpoint | Purpose | Access |
| --- | --- | --- | --- |
| Health | `GET /api/health` | Return server and MongoDB status separately. | Public |
| Authentication | `POST /api/auth/login` | Check credentials and issue JWT. | Public |
| Authentication | `POST /api/auth/forgot-password` | Request a password reset without revealing whether the email exists. | Public |
| Authentication | `POST /api/auth/reset-password` | Set a new password with a valid one-time reset token. | Public |
| User admin | `GET /api/auth/users` | List safe User fields. | Admin |
| User admin | `POST /api/auth/users` | Create a User and hash the password. | Admin |
| User admin | `PATCH /api/auth/users/:id` | Change permitted email/role fields. | Admin |
| User admin | `DELETE /api/auth/users/:id` | Delete an unreferenced User, subject to last-Admin protections. | Admin |
| Assignment choices | `GET /api/auth/users/sales-representatives` | Get safe Sales Representative choices. | Admin, Sales Manager |
| Assignment choices | `GET /api/auth/users/task-assignees` | Get Task assignee choices. | Admin, Sales Manager |
| Companies | `GET /api/companies` | List visible, non-archived Companies. | All roles; Sales Representatives see assigned Companies only |
| Companies | `GET /api/companies/:id` | Get Company details. | All roles; Sales Representatives see assigned Companies only |
| Companies | `POST /api/companies` | Create a Company. | Admin, Sales Manager |
| Companies | `PATCH /api/companies/:id` | Update a Company. | Admin, Sales Manager |
| Company archive | `GET /api/companies/archived` | List Companies available for restoration. | Admin |
| Company archive | `POST /api/companies/:id/archive-requests` | Submit a reasoned archive request. | Sales Manager |
| Company archive | `GET /api/companies/archive-requests/mine` | View own archive request history. | Sales Manager |
| Company archive | `PATCH /api/companies/:id/archive-requests/:requestId` | Approve or reject a request. | Admin |
| Company archive | `POST /api/companies/:id/archive` | Archive directly. | Admin |
| Company archive | `POST /api/companies/:id/restore` | Restore an archived Company. | Admin |
| Contacts | `GET /api/contacts`, `GET /api/contacts/:id` | List or view Contacts at visible Companies. | All roles; Sales Representatives see assigned Companies |
| Contacts | `POST /api/contacts`, `PATCH /api/contacts/:id`, `DELETE /api/contacts/:id` | Create, update, or safely delete Contacts. | Admin, Sales Manager |
| Leads | `GET /api/leads`, `GET /api/leads/:id` | List or view Leads. | All roles; Sales Representatives see assigned Leads |
| Leads | `POST /api/leads` | Create a Lead with validated Company, Contact, and assignee. | Admin, Sales Manager |
| Leads | `PATCH /api/leads/:id` | Update Lead fields/status or reassignment. | Admin, Sales Manager; Sales Representative only for assigned Lead and permitted fields |
| Activities | `GET /api/activities?companyId=:id` | Read a Company activity timeline. | Authenticated roles; Sales Representatives only for assigned Company |
| Activities | `POST /api/activities` | Record an event and update the Company score. | Authenticated roles; Sales Representatives only for assigned Company |
| Campaigns | `GET /api/campaigns`, `GET /api/campaigns/:id` | List or view Campaigns and related records. | Authenticated roles |
| Campaigns | `POST /api/campaigns`, `PATCH /api/campaigns/:id` | Create or update a Campaign. | Admin, Marketing Manager |
| Campaign audience | `POST /api/campaigns/:id/audience` | Replace selected Company memberships. | Admin, Marketing Manager |
| Campaign archive | `POST /api/campaigns/:id/archive` | Archive a Campaign. | Admin, Marketing Manager |
| Tasks | `GET /api/tasks`, `GET /api/tasks/:id` | List or view Tasks. | Admin, Sales Manager, Sales Representative; record-scoped |
| Tasks | `POST /api/tasks`, `PATCH /api/tasks/:id` | Create or update Tasks. | Admin, Sales Manager, Sales Representative; record-scoped |
| Dashboard | `GET /api/dashboard` | Return calculated metrics and chart data. | All four roles; Sales Representative data is scoped |
| Notifications | `GET /api/notifications` | List the signed-in User’s Notifications. | Authenticated; own records only |
| Notifications | `PATCH /api/notifications/:id/read` | Mark own Notification as read. | Authenticated; own records only |
| Audit History | `GET /api/audit-logs` | Search/filter append-only Audit History. | Admin |

The source problem statement also listed initial API references. The table above describes endpoints found in the current code, not a claim that every source-proposed endpoint was implemented. For example, public `POST /api/auth/register` is unavailable and permanent Company deletion is intentionally not offered.

## 20. Frontend pages and navigation

React Router maps URLs to pages. A signed-in user receives a role-aware sidebar:

- **Overview** — dashboard at `/`.
- **Companies / My Accounts / Accounts** — all roles, with records filtered by backend permissions.
- **Contacts** and **Leads** — role-appropriate data and actions.
- **Campaigns** — Admin and Marketing Manager.
- **Demo website** — authenticated activity testing tool.
- **Tasks** — Admin, Sales Manager, and Sales Representative.
- **Notifications** — each user’s own notification list.
- **User management** and **Audit history** — Admin only.
- **Profile** — read-only email, role, and account creation date.

Signed-out pages are `/login`, `/forgot-password`, and `/reset-password`. Company Details and Campaign Details are opened from their list pages rather than separate URL routes. There is no Register page.

The interface uses a forest-green sidebar, lime-green accents, off-white backgrounds, white cards, and responsive CSS layouts. Responsive styling is in the page CSS and shared `index.css`; it is not a claim that every screen size has had manual device/browser testing.

## 21. Setup and installation

### Requirements

Install a supported Node.js release that can run the versions specified in the package files, and npm. You also need access to MongoDB, either a local MongoDB service or MongoDB Atlas. The backend will not start without a valid `MONGODB_URI`.

There is no single root install command. Backend and frontend packages are installed separately because each has its own `package.json` and lock file.

### macOS, Linux, or another Bash-like terminal

From the repository root:

```bash
if [ ! -e backend/.env ]; then cp backend/.env.example backend/.env; else echo "backend/.env already exists; leaving it unchanged."; fi
```

If backend/.env already exists, leave it in place and do not overwrite it. Otherwise, copy the template using the command above. Edit backend/.env using your editor. The example points to a local MongoDB database; replace it with your own Atlas connection string if you use Atlas. Do not paste credentials into this README or commit your local .env.

Install backend dependencies:

```bash
cd backend
npm install
```

Install frontend dependencies from the repository root in a second terminal (or after returning to the root):

```bash
cd frontend
npm install
```

### Windows PowerShell

From the repository root, copy the environment template:

```powershell
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env } else { Write-Host "backend/.env already exists; leaving it unchanged." }
```

Edit `backend/.env` with a text editor, then install packages:

```powershell
Set-Location backend
npm install
Set-Location ../frontend
npm install
```

The shell commands differ, but the project runs with the same Node.js and npm scripts on macOS, Linux, and Windows.

### Create the first Admin

Only if the database does not already contain an Admin, set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` in the local `backend/.env`, then run:

```bash
cd backend
npm run seed:admin
```

The script hashes the password with bcrypt and exits without changing an existing Admin account. Never place a real password in source code or documentation.

## 22. Environment variables

Copy the template and enter your own local values. The placeholders below are examples only:

| Variable | Used by | Purpose |
| --- | --- | --- |
| `PORT` | Backend | HTTP port. The server defaults to 5001 when this is not set. |
| `MONGODB_URI` | Backend | MongoDB connection string. Required before the server listens. Use your own local or Atlas URI. |
| `JWT_SECRET` | Backend | Signs/verifies JWTs. Configure at least 32 bytes of secret material. Keep it private. |
| `JWT_EXPIRES_IN` | Backend | Token lifetime, for example `1h`. The code accepts durations such as `15m`, `1h`, or `7d`. |
| `INITIAL_ADMIN_EMAIL` | Seed script only | Email for the first Admin created by `npm run seed:admin`. |
| `INITIAL_ADMIN_PASSWORD` | Seed script only | Password for that initial Admin; it is bcrypt-hashed before storage. |
| `RESEND_API_KEY` | Password reset email | Resend API credential. Required for live email delivery. |
| `RESEND_FROM_EMAIL` | Password reset email | Verified sender address configured with Resend. |
| `FRONTEND_URL` | Password reset email | Base URL used to construct the reset link. The example is `http://localhost:5173`. |
| `VITE_API_URL` | Frontend (optional) | API base URL used by the pages. Defaults in code to `http://localhost:5001`. |

The first nine variables are listed in `backend/.env.example`. `VITE_API_URL` is optional and can be put in a local `frontend/.env.local` if the API is hosted somewhere other than the default. Vite reads that value when the frontend starts/builds. Local `.env` files are excluded by `.gitignore`; the checked-in `.env.example` contains placeholders, not credentials.

Never display or commit `backend/.env`, an Atlas URI, JWT secret, Admin password, Resend key, or reset token.

## 23. Running the applications

Run backend and frontend in separate terminal windows.

### Backend

```bash
cd backend
npm start
```

The backend loads `backend/.env`, connects to MongoDB, and only then listens on the configured port (5001 by default). The health check is:

```text
http://localhost:5001/api/health
```

The development script restarts Node when backend files change:

```bash
cd backend
npm run dev
```

### Frontend

```bash
cd frontend
npm run dev
```

Vite prints the local address (normally `http://localhost:5173`). The frontend uses `VITE_API_URL` if supplied; otherwise its API base URL is `http://localhost:5001`.

## 24. Tests and checks

Run backend tests from the backend directory:

```bash
cd backend
npm test
```

The project uses `node --test`. The current tests cover authentication and JWT errors, role checks, user administration, Company validation and archiving, Contact/Lead relationships, Lead permissions and statuses, activity scoring/idempotency/transaction recovery, Campaign criteria and unique audience links, Tasks and their permissions, dashboards, notifications, password reset, audit-log immutability, health status, and Express route mounts. Most route tests use mocks. They do not prove every browser-to-live-database workflow.

Run frontend static checks and production build from the frontend directory:

```bash
cd frontend
npm run lint
npm run build
```

There is no frontend test script in `frontend/package.json`. A successful production build verifies compilation/bundling; it does not simulate a person using every page. The build may report that the bundled JavaScript exceeds Vite’s 500 kB warning threshold.

## 25. Example business workflows

### From a prospect to a converted Lead

1. An Admin or Sales Manager creates a Company record with business details.
2. A Contact who works at that Company is added.
3. An Admin or Sales Manager creates a Lead and selects that Company, a Contact at the same Company, an estimated value, a status, and a Sales Representative.
4. The Sales Representative sees the assigned Lead. They can update permitted fields/status but cannot transfer ownership.
5. A Task can be assigned for follow-up and linked to the Company, Lead, or both. The backend checks that a selected Lead belongs to a selected Company.
6. Staff can use the authenticated Demo website, explicitly select a Company they are allowed to access, and record supported activity events. The backend stores each unique event and updates the Company’s Buying Intent Score.
7. The Sales Representative progresses the Lead through its statuses. When it becomes **Converted**, it is counted as converted and excluded from the open Revenue Pipeline.
8. Dashboard metrics and charts are recalculated from current database records.

### A marketing campaign

1. An Admin or Marketing Manager creates a Campaign with an industry, location, minimum intent score, and optional size criteria.
2. The API returns real active Companies that match those criteria.
3. The manager manually selects Companies for the audience. CampaignAccounts stores the chosen links.
4. Target Company/Contact counts can be inspected. Related enquiries and conversions are contextual counts only until attribution rules exist.

### Company archive

1. A Sales Manager submits a Company archive request with a mandatory reason.
2. An Admin reviews the embedded request history and approves or rejects it.
3. On approval, the Company is archived without deleting its Contacts, Leads, Activities, or Campaign history.
4. Only an Admin can restore it.

## 26. Current limitations

These limitations are important to state during a project presentation:

- **Company assignment workflow:** the Company model stores an optional Sales Representative reference and the API uses it for access filtering, but no Company assignment API or UI workflow exists. The assignment permission/workflow remains undecided.
- **Repeat visits:** client-submitted `RepeatedVisit` is rejected until visitor identity and the qualifying time window are approved. The required +10 business contribution remains documented but is not currently awarded from client events.
- **Visitor attribution:** the in-app demo requires an employee to explicitly select a Company. The system does not infer which real-world Company an anonymous website visitor represents.
- **Activity permission policy:** the current API accepts activity submissions from all authenticated roles; it specifically restricts Sales Representatives to assigned Companies. A more detailed activity-creation permission matrix remains unresolved.
- **Campaign analytics:** target Company and related Contact counts are available. Enquiries and converted Leads are only contextual related-record counts; campaign conversion rate and Campaign performance chart are not calculated without attribution rules.
- **Notifications:** the new-Lead-assigned trigger goes to the Lead’s explicitly assigned Sales Representative. Other notification triggers and recipient/timing rules are not implemented; there is no due-date scheduler.
- **Campaign archive details:** Admins can include archived Campaigns in the list, but the detail API currently retrieves only non-archived Campaigns.
- **Profile:** the page is read-only; users cannot edit profile fields or change passwords through Profile.
- **Password reset email:** live Resend delivery depends on account configuration, a verified sender, and valid local variables. Automated tests do not verify the external service.
- **Audit storage:** application-level append-only protection does not prevent direct database edits by a privileged database operator. Business updates and audit writes are not universally transactionally atomic.
- **Testing scope:** backend automated route tests mostly mock database calls. The suite does not replace manual end-to-end testing with real accounts and real records.
- **Revenue formatting:** the project defines which Lead statuses contribute to Revenue Pipeline, but currency, precision, and Company annual-revenue conventions are not defined.
- **Public access:** registration is disabled. There is no customer login, customer role, or customer dashboard.

## 27. Future improvements

These are possible next steps, not features that should be described as implemented:

1. Decide and then build an authorized Company-to-Sales Representative assignment workflow.
2. Approve repeat-visit identity and time-window rules before enabling RepeatedVisit scoring.
3. Define Campaign attribution before adding Campaign conversion rates or a Campaign performance chart.
4. Approve recipients and timing for the remaining notification triggers before automating them.
5. Add integration tests against a dedicated test database and browser-level workflow tests.
6. Review the responsive layout on physical or emulated mobile/tablet sizes.
7. Reduce the production JavaScript bundle size through code splitting if needed.

## 28. Glossary

| Term | Beginner-friendly meaning |
| --- | --- |
| **API** | A set of URLs and rules that lets the frontend ask the backend to read or change data. |
| **Authentication** | Checking who a person is, usually by signing in. |
| **Authorization** | Checking what that signed-in person is allowed to do. |
| **B2B** | Business-to-business; one business sells to another business. |
| **bcrypt** | A password-hashing tool that stores a one-way protected value instead of the password itself. |
| **Campaign** | A marketing activity that selects a target group of Companies. |
| **Collection** | A MongoDB group of related documents, similar to a database table. |
| **CRUD** | Create, Read, Update, and Delete: common operations on records. |
| **Document** | One MongoDB record, stored in a JSON-like format. |
| **ERP** | Enterprise Resource Planning software; business software that helps an organization manage operations. |
| **Foreign-key/reference** | An ID stored in one record that points to another record, such as a Contact’s Company ID. |
| **Hash** | A one-way transformation used here to store passwords and reset tokens more safely. |
| **HTTP status** | A number returned by an API to indicate success or an issue, such as 200, 401, or 404. |
| **Idempotency** | A safety property where retrying the same event does not apply its effect twice. |
| **Index** | A database structure that speeds up searches or enforces uniqueness. |
| **JWT** | A signed token the frontend sends to prove a user has authenticated. |
| **Middleware** | Backend code that runs between receiving a request and handling it, for example to check a JWT. |
| **Mongoose model/schema** | The backend definition used to create, validate, and query a MongoDB document type. |
| **MongoDB aggregation** | A database query that groups or summarizes records, such as summing open Lead values. |
| **RBAC** | Role-based access control: permissions are checked using roles such as Admin or Sales Representative. |
| **REST API** | An API that uses HTTP methods such as GET, POST, PATCH, and DELETE to work with resources. |
| **Route** | A method and URL combination handled by the backend, such as `GET /api/leads`. |
| **Soft archive** | Marking a record archived so it is hidden from normal work but preserved in the database. |
| **Socket.IO** | A connection that can deliver new messages to the browser without waiting for the browser to ask again. |
| **Transaction** | A group of database changes treated as one unit; either all succeed or none do. |
| **Visitor attribution** | Determining which real-world Company a website visitor represents; this remains unresolved outside explicit demo selection. |
| **Open Lead** | A Lead in New, Contacted, Qualified, Proposal, or Negotiation status that still contributes to Revenue Pipeline. |
