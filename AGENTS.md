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
- Do not add an Engagement Score, `estimatedValue` on Leads, or `assignedTo` on Companies without explicit approval.
- Do not add unnecessary dependencies.

## Changes and verification

- Do not modify unrelated files.
- Run relevant tests after implementation, using commands that are actually present in the repository. Do not claim tests passed without actual results. If no relevant tests or runnable setup exist, report that accurately.
- Update relevant documentation when approved functionality or design changes.
- Keep changes within the requested scope and report files changed and verification performed.
