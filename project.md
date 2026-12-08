# MarketPulse --- Project Context for Codex

## 1. Project purpose

I am building **MarketPulse --- an AI-Powered B2B Sales & Marketing
Intelligence Platform** as an educational full-stack project. The
project is inspired by the problem statement supplied for this work. It
is intended to demonstrate the required B2B sales and marketing
workflows; it is not a commercial clone of Demandbase.

The business scenario is a company selling ERP software to jewellery
manufacturers, wholesalers, and retailers. The platform addresses the
lack of a central prospect-company database, difficulty tracking
interested companies, weak lead prioritisation, limited marketing
targeting, and insufficient sales/marketing analytics.

The supplied problem statement is the primary source for product
requirements. Do not invent requirements or expand scope without my
approval.

## 2. Development stack

The approved stack is:

-   Frontend: React, JavaScript, HTML/CSS, Tailwind CSS or Bootstrap,
    React Router, Axios or Fetch, and Recharts or Chart.js.
-   Backend: Node.js, Express, REST APIs, JWT authentication, and bcrypt
    password hashing.
-   Database: MongoDB with Mongoose.
-   Real-time functionality: Socket.IO for notifications.
-   Supporting tools: Git/GitHub and Postman. Multer may be used where
    the approved requirements need file uploads.

Do not introduce additional technologies, dependencies, services, or
architectural complexity without explaining the reason and getting my
approval.

## 3. Required roles

The system has four roles:

-   **Admin:** manages users and roles; can view companies, leads,
    campaigns, and application-wide analytics.
-   **Sales Manager:** views company accounts, manages sales
    representatives, assigns companies and leads to representatives, and
    monitors conversion and sales performance.
-   **Sales Representative:** works with assigned companies and leads,
    records company activities, updates lead statuses, manages follow-up
    tasks, and records notes/interactions.
-   **Marketing Manager:** creates and manages campaigns, defines target
    audiences, selects companies for campaigns, and reviews campaign
    performance and marketing analytics.

Approved Company assignment storage is optional
`assignedSalesRepresentativeId`, referencing a User whose role is Sales
Representative. Do not add another collection or use `assignedTo` on
Companies. An unassigned Company must be assigned within 48 hours of
creation. An overdue Company remains active and still requires
assignment.

## 4. Core functional scope

### 4.1 Authentication and access control

-   Registration, login, and logout.
-   Hash passwords with bcrypt.
-   Use JWT authentication.
-   Protect frontend routes and backend endpoints.
-   Enforce role-based authorization.
-   Support profile and password changes.

### 4.2 Company management

Company records include the source-defined information:

-   Company name, website, industry, location.
-   Employee count, annual revenue, and company size.
-   Company status: `Prospect`, `Customer`, or `Inactive`.
-   Buying Intent Score and creation timestamp.

Company sizes are `Small`, `Medium`, and `Large`.

Users need to add, view, inspect, update, archive, search, filter, sort,
and paginate company records as required by the problem statement.

**Approved archive policy:** archive companies rather than permanently
deleting them. Archive requests and decisions are embedded in Company
history. Admins may archive directly; Sales Managers may submit a
request with a mandatory reason; Admins approve or reject requests; only
Admins may restore archived Companies. Preserve Contacts, Leads,
Activities, CampaignAccounts, and historical relationships when
archiving or restoring. Permanent Company deletion is prohibited.

### 4.3 Contacts and leads

Contacts belong to companies. Contact information includes first name,
last name, email, phone, designation, company reference, and creation
timestamp.

Lead statuses are:

`New`, `Contacted`, `Qualified`, `Proposal`, `Negotiation`, `Converted`,
and `Lost`.

Approved relationships and rules:

-   Each Contact belongs to exactly one Company; its `companyId`
    reference is required.
-   Each Lead belongs to exactly one Company and references exactly one
    Contact; both references are required.
-   The Contact referenced by a Lead must belong to the same Company as
    that Lead. Enforce this in backend validation.
-   Every Lead is assigned to exactly one Sales Representative.
-   The proposed `Leads.salesRepresentativeId` reference points to a
    User, and the referenced User must have the `Sales Representative`
    role.
-   Permissions for who can assign or reassign Leads are not yet
    finalised.

**Approved Revenue Pipeline design:**

-   Add `estimatedValue` to each Lead. It represents the estimated
    monetary value of that lead's opportunity.
-   Open Lead statuses are `New`, `Contacted`, `Qualified`, `Proposal`,
    and `Negotiation`.
-   Exclude `Converted` and `Lost`.
-   Revenue Pipeline is the sum of `estimatedValue` for Leads in the
    open statuses.
-   Do not create a separate Opportunity collection.

### 4.4 Website activity tracking

The demo website includes homepage, product, pricing, about, and contact
pages, plus a brochure download. Track the source-defined events:

-   Homepage Visit: +5
-   Product Page Visit: +10
-   Pricing Page Visit: +20
-   Brochure Download: +15
-   Contact Form Submission: +30
-   Repeated Website Visits: +10

Activity records may contain a company reference or visitor identity,
event type, page, timestamp, session identifier, and optional metadata.

Approved visitor approach:

-   Generate a browser-based `visitorId`.
-   Reuse the same `visitorId` across visits from the same browser.
-   Use a `sessionIdentifier` to identify an individual browsing
    session; it changes for a new session.
-   Do not use IP-based identification or commercial visitor-enrichment
    services.
-   The exact persistence mechanism and visitor-to-company linking
    process remain unresolved.
-   Do not add a Visitors collection unless I approve it.

Approved event deduplication:

-   Every genuine event receives a unique `eventId`.
-   Reject or prevent processing a duplicate `eventId` more than once.
-   Genuine repeated visits are allowed when they have different event
    IDs.
-   Never deduplicate solely by `visitorId`, event type, or page.

### 4.5 Buying Intent Score

Use **one Buying Intent Score only**. A separate Engagement Score was
considered and explicitly rejected.

-   Every company starts with a score of `0`.
-   Add the exact event contributions listed in Section 4.4.
-   Cap the score at 100 using
    `min(previousScore + activityPoints, 100)`.
-   Classify scores as:
    -   Low: 0--39
    -   Medium: 40--69
    -   High: 70--100
-   Update the company's score when a qualifying activity is processed.
-   Prevent accidental duplicate event processing using the approved
    `eventId` rule.

The repeat-visit identification window/definition is not yet finalised.
Do not invent one.

### 4.6 Campaign management

Campaign information includes campaign name, description, target
industry, target location, minimum intent score, start date, end date,
status, and creator.

Campaign statuses are `Draft`, `Active`, and `Completed`.

Approved campaign targeting design:

-   `targetIndustry` is required and contains one industry.
-   `targetLocation` is required and contains one location.
-   `minimumIntentScore` is required.
-   `targetCompanySizes` is an optional array. Allowed values are
    `Small`, `Medium`, and `Large`; one or multiple sizes may be
    selected. An omitted or empty array means no company-size
    restriction.
-   Supporting company-size targeting is a required platform capability,
    but an individual campaign does not have to apply that filter.

Approved audience-selection workflow:

1.  Use the campaign criteria to identify matching companies.
2.  Let the Marketing Manager review the matching companies.
3.  The Marketing Manager manually selects which companies to add.
4.  Store selected companies in the existing `CampaignAccounts`
    collection.
5.  Treat campaign membership as a fixed selection. Changes to company
    data do not silently add or remove companies from an existing
    campaign.

Approved `CampaignAccounts` rule: enforce a unique compound constraint
on `campaignId + companyId`, so the same company cannot be added to the
same campaign more than once.

Approved campaign lifecycle:

-   Keep the three statuses `Draft`, `Active`, and `Completed`.
-   Archive campaigns rather than permanently deleting them.
-   Archiving is separate from campaign status.
-   Archived campaigns are excluded from the default campaign listing.
-   Preserve historical campaign associations and analytics.
-   Do not permanently delete archived campaigns.

Required campaign analytics:

-   Total target companies.
-   Total target contacts.
-   Enquiries.
-   Converted leads.
-   Conversion rate.

Approved analytics approach: calculate these metrics from existing
database records rather than storing manually maintained counters in
`Campaigns`. Exact definitions of enquiries and campaign-to-lead
attribution still need to be decided. Do not assume every lead
associated with a target company originated from that campaign.

### 4.7 Dashboard and analytics

The problem statement requires these dashboard metrics:

-   Total companies.
-   Total contacts.
-   Total leads.
-   High-intent accounts.
-   Active campaigns.
-   Converted leads.
-   Conversion rate.
-   Revenue Pipeline.

It also calls for charts covering leads by status, companies by
industry, monthly lead generation, campaign performance, high-intent
companies, and representative performance.

Dashboard data must come from the backend/database and respect
role-based access. Use MongoDB aggregation where appropriate. Metrics
should reflect current records rather than hardcoded sample values.

### 4.8 Tasks and notifications

Tasks include assignment, company/lead association, due dates, and
status.

Approved Task rules:

-   Every Task is assigned to exactly one User.
-   A Task may reference a Company, a Lead, or both.
-   `companyId` and `leadId` are individually optional, but at least one
    must be present.
-   If both references are present, the Lead must belong to the
    referenced Company.
-   Enforce these rules in backend validation.
-   Persist only `Pending`, `In Progress`, and `Completed`.
-   Derive/display `Overdue` when the due date has passed and the Task
    is not Completed. Do not persist `Overdue` as a separate database
    status.

The problem statement specifies notifications for:

-   High-intent company detected.
-   New lead assigned.
-   Task due date approaching.
-   Lead status changed.
-   Campaign target reached.

Notifications must be persisted in MongoDB and support real-time
delivery using Socket.IO.

Approved notification read-state design:

-   Add an optional `readAt` timestamp.
-   `readAt: null` means unread.
-   A timestamp means read.
-   Users can mark notifications as read.
-   Do not add extra notification-management features without approval.

Notification recipient rules were discussed but **put on hold before
approval**. Do not implement recipient mapping until I explicitly
approve it. Other notification lifecycle details, including retries and
delivery ordering, also remain unresolved.

## 5. Required database collections

The problem statement specifies these nine collections. Do not add
collections without approval:

1.  `Users`
2.  `Companies`
3.  `Contacts`
4.  `Leads`
5.  `Activities`
6.  `Campaigns`
7.  `CampaignAccounts`
8.  `Tasks`
9.  `Notifications`

The database schema proposal and ER diagram are design documents, not
blanket approval to implement every proposed field. Follow the
explicitly approved decisions in this file and check unresolved items
before implementation.

## 6. Pages in scope

The problem statement identifies these pages:

-   Login and registration.
-   Dashboard.
-   Companies list and company details.
-   Contacts.
-   Leads.
-   Campaigns and campaign details.
-   Tasks.
-   Notifications.
-   User management.
-   Profile.

Do not add unrelated pages or features without approval.

## 7. Project workflow and decision ownership

I use ChatGPT for planning, task decomposition, Codex prompt
preparation, and review. I use Codex in VS Code to inspect the
repository, implement approved tasks, and run checks. ChatGPT then helps
me review Codex's changes and verify whether they meet the requirements.

I am still learning, so give me clear, beginner-friendly instructions
and exact terminal commands when needed. Work in small, focused steps.

### Before making changes

1.  Read this `project.md`.
2.  Read `AGENTS.md`.
3.  Read `README.md`, `architecture.md`, and the relevant design
    documents.
4.  Read the supplied problem statement at
    `docs/reference/MarketPulse-Problem-Statement.docx` when source
    requirements need checking.
5.  Inspect the existing repository and current implementation before
    proposing changes.
6.  Identify verified facts, approved decisions, recommendations,
    assumptions, and unresolved questions separately.
7.  Explain the proposed task, affected files, and acceptance criteria.
8.  Wait for my approval before implementation when the task involves a
    material decision or change in scope.

### While implementing

-   Follow the source problem statement and my approved decisions.
-   Do not silently make product or architecture decisions for me.
-   Do not invent requirements, fields, relationships, APIs,
    credentials, external-service behavior, or test results.
-   Do not introduce unapproved collections, dependencies, or features.
-   Do not modify unrelated files.
-   Preserve existing functionality unless a change is approved.
-   Explain important implementation decisions in understandable
    language.
-   Keep changes small enough for me to review and explain.

### After implementing

-   Run relevant tests and checks where possible.
-   Report exactly which files changed and which commands were run.
-   Separate passing checks from checks not run or not verified.
-   Report failures and limitations honestly.
-   Explain what I should inspect or understand before moving to the
    next task.

I retain decision-making authority. Codex may recommend alternatives and
explain trade-offs, but must not independently finalise major
requirements, architecture, or scope changes.

## 8. Documentation policy

The repository currently contains `README.md`, `architecture.md`,
`AGENTS.md`, `docs/database-schema-proposal.md`, and
`docs/database-er-diagram.md`.

I have deliberately deferred the broader documentation audit/update
until approximately halfway through implementation. At that point,
review and update all relevant documentation to reflect the actual
approved design and implementation, including the files above where
appropriate.

Until then:

-   Do not perform a broad documentation rewrite.
-   Do not treat deferred documentation as permission to ignore the
    existing instructions in `AGENTS.md`.
-   Update documentation earlier only when a specific implementation
    task genuinely requires it, and explain why before making that
    change.

## 9. Source-of-truth and accuracy rules

Use this priority order:

1.  The supplied MarketPulse problem statement for source requirements.
2.  Explicit decisions I have approved in our project discussions and
    this file.
3.  Existing repository code and tests for what is currently
    implemented.
4.  `AGENTS.md`, `README.md`, `architecture.md`, and the database design
    documents, while respecting their status as current project
    documentation/design proposals.
5.  External sources only when current public information is actually
    needed.

Clearly distinguish:

-   **Source requirement:** explicitly stated in the problem statement.
-   **Approved decision:** a design choice I have explicitly accepted.
-   **Recommendation:** a proposed approach that I have not approved.
-   **Unresolved:** a question that must not be silently decided.
-   **Implemented/verified:** supported by repository inspection or test
    output.

If sources conflict, identify the conflict and ask me when it affects
implementation. Never claim a feature works or a test passes without
evidence.

## 10. Current unresolved decisions

These items must not be silently finalised during implementation:

-   Permissions for assigning/reassigning companies and leads.
-   Exact repeat-visit definition/window for the
    `Repeated Website Visits` event.
-   Visitor ID persistence and visitor-to-company linking.
-   Campaign enquiry definition and campaign-to-lead attribution.
-   Notification recipient mapping (explicitly on hold), plus
    notification delivery ordering/retries.
-   Remaining schema field requiredness, validation, and API contracts
    not explicitly approved.
-   Any additional design choice not covered by the source requirements
    or approved decisions.

## 11. First action when opening this repository

Do not start coding immediately.

First read this file and `AGENTS.md`, inspect the repository without
modifying it, and report:

1.  The repository's current structure, stack, and implementation
    status, based on actual files.
2.  Which required modules/features already exist and which do not.
3.  Any conflicts between the source problem statement, approved
    decisions, design documents, and current code.
4.  The unresolved decisions that block the next implementation task.
5.  A recommendation for one small next step, with affected files and
    acceptance criteria.

Then wait for my approval.
