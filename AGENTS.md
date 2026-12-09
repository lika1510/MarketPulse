# Instructions for coding agents

These instructions apply to work in this repository.

## Before making changes

- Act as a senior software engineer. Inspect the existing code, repository structure, and relevant documentation before proposing or making changes.
- Identify the explicit task and implement only that task.
- Follow the approved architecture recorded in `architecture.md`: React.js and JavaScript frontend; Node.js and Express.js backend; MongoDB with Mongoose; JWT and bcrypt authentication; Socket.IO for real-time notifications; REST API.
- Treat documented project objectives as planned until supported by actual implementation.

## Requirements and design

- Never invent product requirements, API endpoints, schemas, fields, permissions, commands, environment variables, or completed features.
- Ask for clarification when requirements are unclear. Record unresolved design questions rather than silently deciding them.
- Do not change the approved database schema or architecture decisions without approval.
- Preserve the nine approved collections: Users, Companies, Contacts, Leads, Activities, Campaigns, CampaignAccounts, Tasks, and Notifications.
- Preserve approved database decisions: archive companies instead of permanently deleting them; use unique activity-event identifiers; enforce uniqueness on each `campaignId` + `companyId`; use only the defined Buying Intent Score; calculate campaign analytics from related records.
- Buying Intent starts at 0, adds qualifying activity points, and is capped at 100 using `min(previousScore + activityPoints, 100)`. Classifications are Low (0–39), Medium (40–69), and High (70–100). Do not add an Engagement Score.
- Lead `estimatedValue` is approved. Revenue Pipeline is the sum for open Leads with statuses New, Contacted, Qualified, Proposal, and Negotiation; exclude Converted and Lost.
- Company assignment is optional through `assignedSalesRepresentativeId`, referencing a User with the Sales Representative role. Do not add `assignedTo` to Companies.
- Company archive requests and decisions are embedded in Company history. Admins can archive directly; Sales Managers can submit requests with a reason; Admins approve or reject; only Admins restore. Preserve related records and prohibit permanent Company deletion.
- Unassigned Companies must be assigned within 48 hours. Overdue Companies remain active and require assignment.
- Do not add unnecessary dependencies.

## Current implementation snapshot

Use this status to distinguish implemented code from planned product scope. Verify the repository and runtime before claiming a feature works.

- Backend APIs/models exist for Users/authentication, Companies, Contacts, Leads, Activities, Tasks, Notifications, dashboards, and append-only AuditLogs. The nine approved business collections remain the design; AuditLogs is the existing technical audit collection.
- The frontend currently includes login/password reset, role-aware dashboards, Companies, Contacts, Leads, Tasks, Notifications, Admin Audit History, Admin User Management, Campaigns, a read-only Profile page, and an authenticated in-app ERP demonstration site. Campaign attribution metrics and company-assignment workflow remain incomplete.
- Activity scoring accepts the five qualifying event types whose ingestion is currently unambiguous, and caps the single Buying Intent Score at 100. The approved Repeated Website Visit contribution remains +10, but client-submitted `RepeatedVisit` events are temporarily rejected until repeat identification and its time window are approved. Duplicate event IDs are idempotent; scoring uses a MongoDB transaction when supported and score reconciliation from unique stored events otherwise. Sales Representatives are restricted to assigned Companies for activity access; other roles retain existing authenticated access, while the detailed activity-creation permission matrix remains unresolved. Visitor-to-Company attribution also remains unresolved.
- Campaign and CampaignAccount models/APIs/pages are implemented with criteria-based manual audience selection and unique campaign-company pairs. Dashboard active-campaign counts are database-backed. Campaign enquiry/conversion attribution and performance chart remain unavailable; never use placeholder values.
- Notifications persist per User and deliver through authenticated Socket.IO. New Lead creation/reassignment notifies the explicitly assigned Sales Representative. Other business-event recipient mappings and triggers remain unresolved; do not guess them.
- Company archive requests, Admin decisions, direct archive, archived-company listing, and Admin restore are implemented. Company assignment has an approved storage field but no assignment API/UI; who can assign remains unresolved.
- Sales Manager Task visibility currently covers Tasks assigned to all Sales Representatives because no team-membership relationship exists. Do not describe this as a separately modeled sales team.
- Password reset uses Resend configuration (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `FRONTEND_URL`) and requires a configured/verified sender for live email delivery. Never place secrets or raw reset tokens in logs or documentation.
- Final verification connected with Mongoose to MongoDB Atlas, started the backend, and observed `/api/health` report server `ok` and database `connected`. Atlas access required running outside the restricted sandbox because sandbox SRV DNS returned `ECONNREFUSED`. Backend tests passed 133/133; frontend lint and production build passed, with the build's >500 kB chunk warning. Most route/model tests are mocked; do not claim all UI workflows were manually verified. Do not display `.env` contents or credentials.

## Changes and verification

- Do not modify unrelated files.
- Run relevant tests after implementation, using commands that are actually present in the repository. Do not claim tests passed without actual results. If no relevant tests or runnable setup exist, report that accurately.
- Update relevant documentation when approved functionality or design changes.
- Keep changes within the requested scope and report files changed and verification performed.
