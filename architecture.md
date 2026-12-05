# MarketPulse Architecture

## Status and scope

This document records approved target architecture decisions for the educational MarketPulse B2B sales and marketing intelligence platform. It is not evidence of an existing implementation. The repository was empty when inspected; detailed source requirements, schemas, and API contracts are not present.

## High-level system architecture

```text
React.js browser application
        │ REST requests and responses
        │ Socket.IO connection for real-time notifications (planned)
        ▼
Node.js + Express.js API
        │ Mongoose data access
        ▼
MongoDB
```

The browser application presents role-appropriate workflows. The Express API is responsible for request handling, authentication and authorization enforcement, business rules, and persistence orchestration. MongoDB stores the nine approved collection types through Mongoose. Socket.IO is the approved mechanism for real-time notifications; event names, delivery guarantees, and connection authorization remain unspecified.

## Technology responsibilities

- **Frontend:** React.js with JavaScript; render the planned user interface and communicate with the API. No frontend conventions or build setup have been verified.
- **Backend:** Node.js and Express.js; expose the REST API and enforce server-side application rules. No routes or endpoint contracts have been approved in this repository.
- **Database:** MongoDB with Mongoose; persist records in the approved collections. The exact schemas and indexes beyond explicitly approved uniqueness constraints require confirmation.
- **Authentication:** JWT and bcrypt. Password handling and token issuance/validation belong to the backend. Token lifetime, claims, refresh behavior, password policy, and secret configuration are unresolved.
- **Real-time notifications:** Socket.IO for notification delivery. The REST/Socket.IO division and event protocol are unresolved.

## Communication

The frontend is planned to call the backend using REST. Socket.IO is planned for real-time notification delivery. The backend accesses MongoDB through Mongoose. No endpoint paths, request/response formats, CORS rules, error format, API versioning, or deployment topology are specified; do not infer them from this diagram.

## Authentication and authorization

The approved authentication technologies are JWT and bcrypt. The application must support four roles: Admin, Sales Manager, Sales Representative, and Marketing Manager. Authorization must be enforced by the backend as well as reflected in the user interface, but the permission matrix and resource-level rules have not been supplied. Do not assume role capabilities based only on role names.

## Collections and relationships

The approved database contains exactly these nine collection types:

1. **Users** — user accounts with one of the four approved roles; technical fields and account lifecycle need schema approval.
2. **Companies** — business accounts. Archive companies instead of permanently deleting them.
3. **Contacts** — contact records.
4. **Leads** — lead records. Do not introduce `estimatedValue` without approval.
5. **Activities** — activity events. Give each event a unique identifier so duplicate events can be rejected or safely handled.
6. **Campaigns** — marketing campaigns.
7. **CampaignAccounts** — association records contained by campaigns that connect a campaign and a company. Enforce uniqueness for each `campaignId` + `companyId` pair.
8. **Tasks** — task records.
9. **Notifications** — notification records.

### Functional relationships described by the project

The project functionality describes these relationships:

- Companies have Contacts, Leads, and Activities.
- Contacts are associated with Leads.
- Leads are assigned to Sales Representatives.
- Campaigns contain CampaignAccounts; each CampaignAccount connects a Campaign and a Company.
- Tasks can be associated with Companies and Leads, and are assigned to Users.
- Notifications belong to Users.
- Campaigns are created by Users.

These are functional relationship requirements. Implementing them may require references or other schema structures, but the exact fields, cardinality, validation, and indexes are not defined here and require schema approval. In particular, the way company assignment to Sales Representatives is stored remains unresolved. Do not add an `assignedTo` field on Companies or otherwise alter the approved schema without approval. The stated unique activity-event identifier and campaign/company association constraint remain required.

## Approved database and scoring decisions

- Archive companies instead of permanently deleting them.
- Use unique activity-event identifiers to prevent accidental duplicate processing.
- Enforce uniqueness for each campaign/company association (`campaignId` + `companyId`).
- Use one Buying Intent Score only. Do not add a separate Engagement Score.
- Calculate campaign analytics from related database records; do not introduce duplicate analytics counters.
- Do not add unapproved schema fields. If a requirement cannot be represented by the approved schema, record it as a design question and request a decision.

### Buying Intent Score

Approved event contributions:

| Event | Points |
| --- | ---: |
| Homepage Visit | +5 |
| Product Page Visit | +10 |
| Pricing Page Visit | +20 |
| Brochure Download | +15 |
| Contact Form Submission | +30 |
| Repeated Website Visits | +10 |

The approved business rule is to normalize the score to a 0–100 scale and classify it as:

| Normalized score | Intent classification |
| --- | --- |
| 0–39 | Low |
| 40–69 | Medium |
| 70–100 | High |

The event contributions, normalization to 0–100, and classification bands above are approved business rules. Technical implementation details still to be decided include the exact normalization formula and how repeated visits are identified. Score reset/decay behavior and event deduplication interaction also need specification. Do not create a second score.

## Dashboards and analytics

Role-based dashboards and analytics are planned functionality, not implemented. The required dashboard metrics are:

- Total companies
- Total contacts
- Total leads
- High-intent companies/accounts
- Active campaigns
- Converted leads
- Conversion rate
- Revenue pipeline

The required dashboard charts are:

- Leads by status
- Companies by industry
- Monthly lead generation
- Campaign performance
- High-intent companies
- Sales Representative performance

Dashboard data must be retrieved from the backend and respect role-based access. Use MongoDB aggregation where appropriate. The source does not define how revenue pipeline is calculated; keep that calculation unresolved and do not add `estimatedValue` to Leads. Campaign analytics must be calculated from related database records rather than duplicate analytics counters.

## Folder structure

No application folder structure is proposed here. The repository contained no application files to support a layout recommendation. Choose a structure when implementation requirements and repository conventions are established.

## Unresolved design questions

- How is company assignment to Sales Representatives stored? Do not add `assignedTo` to Companies without approval.
- How is revenue pipeline calculated? The source requirements do not define a field or calculation; do not introduce `estimatedValue` on Leads.
- What is the exact Buying Intent normalization formula, and how are repeated visits identified? What are the event windows, reset/decay behavior, and event deduplication interactions?
- What is the detailed role permission matrix, including record-level access and administrative actions?
- What detailed schema validation rules and API contracts are required?
- What are the authoritative detailed workflows for each role?
- What fields and validation rules belong to each of the nine collections? The functional relationships are listed above, but their technical representation and cardinality need schema approval.
- How are companies archived, restored, excluded from workflows, and retained for reporting?
- What constitutes an activity event's unique identifier, and how should duplicate submissions be handled?
- How are website events collected and linked to a company, contact, or lead?
- Which campaign analytics are required, and which related records define each metric?
- How is revenue pipeline calculated? The required dashboard metric is specified, but its calculation is not.
- What are the required pages and navigation for each role?
- What REST endpoints and payloads are required? What are the API versioning and error conventions?
- How are JWTs issued, validated, expired, and refreshed? What password policy and secret configuration apply?
- Which notifications are persisted, which are sent over Socket.IO, and what are their authorization and delivery semantics?
- What are the task assignment and ownership rules beyond the stated relationship to Users? Do not assume an `assignedTo` field on Companies.
- What environments, package scripts, installation steps, and environment variables should be documented once implementation exists?
