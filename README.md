# MarketPulse

MarketPulse is an educational B2B sales and marketing intelligence platform for a fictional company that sells ERP software to jewellery manufacturers, wholesalers, and retailers.

## Problem statement

The project brings company and contact records, sales leads and activities, marketing campaigns, follow-up tasks, notifications, role-based dashboards, and one Buying Intent Score into an educational platform. The detailed source problem statement is not present in this repository; requirements provided for this project are documented here as planned functionality, with missing implementation details called out separately.

## Objectives

- Support the sales and marketing work described in the project problem statement.
- Provide role-appropriate access for Admin, Sales Manager, Sales Representative, and Marketing Manager users.
- Use the approved React, Node/Express, MongoDB/Mongoose, JWT/bcrypt, Socket.IO, and REST architecture.
- Calculate buying intent using the one approved score and derive campaign analytics from related records.

These are project objectives; none is implemented in this repository yet.

## User roles

- **Admin** — role is approved; specific permissions and administrative workflows remain to be defined.
- **Sales Manager** — role is approved; specific permissions and sales workflows remain to be defined.
- **Sales Representative** — role is approved; specific permissions and sales workflows remain to be defined.
- **Marketing Manager** — role is approved; specific permissions and marketing workflows remain to be defined.

Role names do not by themselves define authorization rules. See [architecture.md](architecture.md#unresolved-design-questions).

## Functional modules

The following are planned requirements. None is implemented in this repository:

- Authentication and role-based access for Admin, Sales Manager, Sales Representative, and Marketing Manager.
- Company management, including archiving rather than permanent deletion.
- Contact and lead management. Lead statuses are **New, Contacted, Qualified, Proposal, Negotiation, Converted,** and **Lost**.
- Website activity tracking and the single approved Buying Intent Score.
- Campaign management and analytics. Campaign statuses are **Draft, Active,** and **Completed**. Analytics are calculated from related records.
- Role-based dashboards and analytics. Dashboard metrics: total companies, total contacts, total leads, high-intent companies/accounts, active campaigns, converted leads, conversion rate, and revenue pipeline. Dashboard charts: leads by status, companies by industry, monthly lead generation, campaign performance, high-intent companies, and Sales Representative performance. Dashboard data is planned to be retrieved from the backend, use MongoDB aggregation where appropriate, and respect role-based access. Revenue-pipeline calculation remains unresolved; no calculation or Lead field is implied.
- Tasks and notifications, including real-time notification delivery via Socket.IO. Task statuses are **Pending, In Progress, Completed,** and **Overdue**.

## Approved technology stack

| Area | Technology |
| --- | --- |
| Frontend | React.js, JavaScript |
| Backend | Node.js, Express.js |
| Database | MongoDB with Mongoose |
| Authentication | JWT and bcrypt |
| Real-time notifications | Socket.IO |
| API architecture | REST |

This is the approved target stack, not a report of installed or verified dependencies.

## Database collections

The approved database design has nine collections:

| Collection | Planned purpose |
| --- | --- |
| Users | User accounts and role information; exact fields and permissions are unresolved. |
| Companies | Business accounts, including jewellery manufacturers, wholesalers, and retailers. Companies are archived instead of permanently deleted. |
| Contacts | People associated with business records; exact relationship and fields are unresolved. |
| Leads | Sales leads; do not add an `estimatedValue` field without approval. |
| Activities | Sales or customer activity events; event identifiers prevent duplicate processing. |
| Campaigns | Marketing campaign records. |
| CampaignAccounts | Associations between campaigns and companies; each `campaignId` + `companyId` pair is unique. |
| Tasks | Follow-up or work items; ownership and lifecycle details are unresolved. |
| Notifications | User notifications, with planned real-time delivery via Socket.IO. |

See [architecture.md](architecture.md) for the approved decisions, scoring rules, and unresolved schema questions.

## Planned application pages

No page inventory has been implemented. Based on the planned modules, these are candidate page areas:

- Sign-in
- Role-specific dashboard
- Companies and company details
- Contacts
- Leads and lead details
- Activities
- Campaigns, campaign details, and campaign-company associations
- Tasks
- Notifications
- User and role administration

Navigation, page access by role, and any additional pages are unresolved.

## Installation and execution

No installation or execution instructions are available yet. The repository currently contains documentation only: there are no application source files, package manifests, or verified scripts. Do not assume setup commands or runtime configuration until implementation is added.

## Environment variables

No environment variables have been verified or defined in this repository.

## Implementation status

**Not implemented.** At inspection time, this repository directory was empty. This documentation records the approved target context; it does not indicate that any application modules, dependencies, APIs, database models, or pages exist.

## Pending work

- Add and review the detailed project problem statement and workflows.
- Resolve the design questions listed in [architecture.md](architecture.md#unresolved-design-questions).
- Approve role permissions, schemas, page scope, API contracts, and configuration before implementing them.
- Build and verify the application in the approved architecture.
