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

## Changes and verification

- Do not modify unrelated files.
- Run relevant tests after implementation, using commands that are actually present in the repository. Do not claim tests passed without actual results. If no relevant tests or runnable setup exist, report that accurately.
- Update relevant documentation when approved functionality or design changes.
- Keep changes within the requested scope and report files changed and verification performed.
