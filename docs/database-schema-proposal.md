# MarketPulse MongoDB Schema Proposal

**Status: proposal for review; not approved for implementation.** This design is based on `docs/reference/MarketPulse-Problem-Statement.docx`, `README.md`, `architecture.md`, and `AGENTS.md`. It is a document only: it creates no models or application code.

The design keeps the nine approved collections and calls out where a storage choice needs approval. Source-defined requirements are distinguished from suggested technical representations. Requiredness is proposed where the source names a field but does not say whether it may be absent. Do not treat proposed fields or validation as approved until reviewed.

## Notation and shared conventions

- **Source** means the field or behavior is stated in the problem statement.
- **Proposed** means a suggested MongoDB/Mongoose representation that needs review where it goes beyond the source.
- **Unresolved** means no field, formula, or relationship representation is selected.
- MongoDB's `_id: ObjectId` is assumed for each document.
- The source requires timestamps. Proposed Mongoose option: `timestamps: true`, which supplies `createdAt` and `updatedAt`. `createdAt` is explicitly a source field for Companies, Contacts, and Campaigns; exact timestamp behavior for the other records is a database-wide source requirement.
- `ObjectId` references below point to one of the nine collections. No additional collections are introduced.
- “Required” in a proposal table is not a claim that the source defined requiredness unless marked **Source-required**.

## 1. Users

Source: users have roles; registration, login, password hashing, profile management, password changes, and role assignment are required. The source does not define the full user profile schema.

| Field | Suggested type | Requiredness | Reference / validation |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Required | MongoDB document identifier. |
| `email` | `String` | Proposed required | Proposed login identifier; trim and lowercase. Unique index is a proposal, not stated in source. |
| `passwordHash` | `String` | Required for credential accounts; source requires hashed passwords | Store bcrypt hash only, never plaintext. Exact format/length validation follows bcrypt implementation. |
| `role` | `String` enum | Source-required | Values: `Admin`, `Sales Manager`, `Sales Representative`, `Marketing Manager`. |
| `createdAt`, `updatedAt` | `Date` | Required by timestamp convention | Proposed through Mongoose timestamps. |

User profile fields beyond email/credential and role (for example, names, phone, account state) are **unresolved**; the source requires profile management but specifies no profile attributes. Do not add them as settled schema fields.

**Indexes:** proposed unique index on normalized `email`; index `role` if role-based user queries need it. Only the role enum is source-defined; index choices are proposals.

## 2. Companies

Source and approved decisions: Module 2 lists company name, website, industry, location, employee count, annual revenue, company size, status, intent score, and creation time. Companies may be assigned through optional `assignedSalesRepresentativeId` referencing a User with the Sales Representative role. Archive requests and decisions are embedded in Company history; companies are never permanently deleted.

| Field | Suggested type | Requiredness | Reference / validation |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Required | MongoDB document identifier. |
| `companyName` | `String` | Proposed required | Trim; reject empty string. Source-defined attribute; requiredness is a proposal. |
| `website` | `String` | Source attribute; optionality unresolved | Proposed URL-format validation only when supplied. |
| `industry` | `String` | Source attribute; optionality unresolved | Do not invent a closed industry enum. |
| `location` | `Object` | Source attribute; detailed requiredness unresolved | Separate city, state, and country values are represented in the current model; the source describes location as city or country. |
| `employeeCount` | `Number` | Source attribute; required in current model | Positive integer; company-size thresholds are 1–50 Small, 51–500 Medium, above 500 Large. |
| `annualRevenue` | `Number` | Source attribute; optional in current model | Source describes estimated annual revenue. Currency, precision, period, and validation remain unresolved. This is distinct from Lead `estimatedValue`. |
| `companySize` | `String` enum | Derived in current model | Values: `Small`, `Medium`, `Large`; calculated from `employeeCount` using the approved thresholds above. |
| `status` | `String` enum | Source attribute; optionality unresolved | Values: `Prospect`, `Customer`, `Inactive`. This business status is separate from archival. |
| `intentScore` | `Number` | Approved default: 0 | Single Buying Intent Score; add qualifying activity points and cap at 100 using `min(previousScore + activityPoints, 100)`. Classifications: Low (0–39), Medium (40–69), High (70–100). Do not store a second Engagement Score. |
| `assignedSalesRepresentativeId` | `ObjectId` | Optional; approved | Reference to `Users`; the referenced User must have the Sales Representative role. |
| `assignmentDueAt` | `Date` | Conditional; approved behavior | For an unassigned Company, the deadline is 48 hours after creation. An overdue Company remains active and requires assignment. |
| `archivedAt`, `archivedByUserId` | `Date`, `ObjectId` | Current-model representation | Archive state and direct Admin action. Archive requests and decisions are embedded in Company history (currently represented by `archiveRequests`). Exact filtering and operation contracts remain to be specified. Permanent deletion is prohibited. |
| `createdAt` | `Date` | Source-required | Record creation date. |
| `updatedAt` | `Date` | Database timestamp requirement | Proposed via Mongoose timestamps. |

**Relationships:** Company-to-Sales-Representative assignment uses the approved optional `assignedSalesRepresentativeId` reference. Companies have Contacts, Leads, and Activities through the corresponding related records; their detailed stored references remain subject to the designs for those collections. Archive history remains embedded and adds no collection.

**Indexes:** proposed indexes for `companyName` search, `industry`, `location`, `companySize`, `status`, `intentScore`, and `annualRevenue` sorting/filtering. Add an archive-state index only after query behavior is defined. These are recommendations derived from source search/filter/sort requirements, not a finalized index plan.

## 3. Contacts

Source: Module 3 defines first name, last name, email, phone, designation, associated Company ID, and creation time. A Company may have multiple Contacts; Contacts are associated with Leads.

| Field | Suggested type | Requiredness | Reference / validation |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Required | MongoDB document identifier. |
| `firstName` | `String` | Source attribute; proposed required | Trim and reject empty if requiredness is approved. |
| `lastName` | `String` | Source attribute; proposed required | Trim and reject empty if requiredness is approved. |
| `email` | `String` | Source attribute; optionality unresolved | Proposed trim/lowercase and format validation; uniqueness is not specified. |
| `phone` | `String` | Source attribute; optionality unresolved | Keep as string to preserve formatting; exact validation unresolved. |
| `designation` | `String` | Source attribute; optionality unresolved | Job title. |
| `companyId` | `ObjectId` | Approved required | Reference to exactly one `Company`; each Contact belongs to one Company. |
| `createdAt`, `updatedAt` | `Date` | Creation timestamp source-defined; timestamps required | `createdAt` source-defined; `updatedAt` proposed via timestamps. |

The Company-to-Contacts one-to-many relationship and one-Company-per-Contact cardinality are approved. Lead association is represented by `Leads.contactId` below.

**Indexes:** proposed index on `companyId`; optional index on normalized `email` for contact search (not unique unless separately approved).

## 4. Leads

Source: Leads associate with a Company and Contact, are assigned to Sales Representatives, have statuses, notes, follow-ups, and conversion tracking. The source does not provide a complete Lead field list.

| Field | Suggested type | Requiredness | Reference / validation |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Required | MongoDB document identifier. |
| `companyId` | `ObjectId` | Approved required | Reference to exactly one `Company`. |
| `contactId` | `ObjectId` | Approved required | Reference to exactly one `Contact`; validate that the Contact belongs to the same Company as the Lead. |
| `salesRepresentativeId` | `ObjectId` | Approved required | Reference to exactly one `User` with the Sales Representative role. Who may assign or reassign Leads remains unresolved. |
| `estimatedValue` | `Number` | Approved required field | Estimated value of the Lead opportunity. Currency, precision, and validation are unresolved. |
| `status` | `String` enum | Source-required | `New`, `Contacted`, `Qualified`, `Proposal`, `Negotiation`, `Converted`, `Lost`. |
| `notes` | `String` | Source requires notes; representation optionality unresolved | A simple string is a minimal proposal; author/time/history structure is not specified. |
| `createdAt`, `updatedAt` | `Date` | Required by timestamp convention | Proposed through Mongoose timestamps. |

Lead name/title, source, conversion timestamp, and note history are not specified and are not silently added. Representing follow-up scheduling through `Tasks` rather than a direct Lead follow-up date is a proposed technical approach that requires approval. Whether Leads also need a direct follow-up date remains unresolved.

Revenue Pipeline is calculated as the sum of `estimatedValue` for Leads in open statuses `New`, `Contacted`, `Qualified`, `Proposal`, and `Negotiation`. `Converted` and `Lost` Leads are excluded. No separate Opportunity collection is added.

**Indexes:** proposed indexes on `companyId`, `contactId`, `salesRepresentativeId`, and `status`; consider compound indexes only after query patterns and role access rules are approved.

## 5. Activities

Source: tracked activity data includes Company ID **or** associated visitor ID, event type, visited page, timestamp, session identifier, and optional event metadata. Activities appear on the related Company's timeline. Every genuine event has a unique event ID; duplicate IDs must not be processed, while genuine repeated visits with different IDs are allowed.

| Field | Suggested type | Requiredness | Reference / validation |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Required | MongoDB document identifier. |
| `eventId` | `String` | Required by approved deduplication rule | Unique event/idempotency identifier; generation and issuer unresolved. Enforce a unique index. |
| `companyId` | `ObjectId` | Conditional | Optional reference to `Companies`; source allows Company ID or visitor ID. |
| `visitorId` | `String` | Conditional | Approved browser-based identifier reused across visits from the same browser. Persistence and visitor-to-Company linking remain unresolved; do not create a Visitors collection. |
| `eventType` | `String` enum | Source-required | `Homepage Visit`, `Product Page Visit`, `Pricing Page Visit`, `Brochure Download`, `Contact Form Submission`, `Repeated Visit`. Score contribution naming for the repeat event is “Repeated Website Visits.” |
| `visitedPage` | `String` | Source-defined; requiredness by event unresolved | Exact values/routes are not defined as a schema enum. |
| `occurredAt` | `Date` | Source timestamp required | Suggested field name for the event timestamp; source does not prescribe naming. |
| `sessionIdentifier` | `String` | Source-defined; requiredness unresolved | Changes for each new session; exact creation/lifetime mechanics are unresolved. |
| `metadata` | `Map<String, Mixed>` | Optional | Proposed representation for additional event metadata; shape is not specified. |
| `createdAt`, `updatedAt` | `Date` | Required by timestamp convention | Proposed via Mongoose timestamps; `occurredAt` remains the activity time. |

Do not use IP-based identification or commercial visitor-enrichment services. Visitor-to-Company linking and repeat-visit window remain unresolved. Prevent duplicate processing by unique `eventId`; do not deduplicate based only on visitor ID, event type, or page.

**Indexes:** unique index on `eventId` (approved); proposed compound index on `{ companyId, occurredAt }` for company timelines; proposed `{ visitorId, sessionIdentifier, occurredAt }` index only if visitor/session lookup is needed and privacy/access requirements are settled.

### Buying Intent contributions (one score only)

| Activity | Contribution |
| --- | ---: |
| Homepage Visit | +5 |
| Product Page Visit | +10 |
| Pricing Page Visit | +20 |
| Brochure Download | +15 |
| Contact Form Submission | +30 |
| Repeated Website Visits | +10 |

Each Company starts with a Buying Intent Score of 0. Add qualifying activity contributions and cap the result at 100 using `min(previousScore + activityPoints, 100)`. The exact qualifying repeat-visit definition/window remains unresolved. Do not add an Engagement Score.

## 6. Campaigns

Source: campaign name, description, target industry, target location, minimum intent score, start/end dates, status, and creator. Campaigns target Companies through CampaignAccounts. Campaign size criteria occur in the source example; their schema representation is a proposal.

| Field | Suggested type | Requiredness | Reference / validation |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Required | MongoDB document identifier. |
| `campaignName` | `String` | Source attribute; proposed required | Trim and reject empty if requiredness is approved. |
| `description` | `String` | Source attribute; optionality unresolved | Campaign objective. |
| `targetIndustry` | `String` | Approved required | One industry per Campaign. |
| `targetLocation` | `String` | Approved required | One location per Campaign. |
| `minimumIntentScore` | `Number` | Approved required | Minimum Buying Intent Score criterion. |
| `targetCompanySizes` | `String[]` enum | Approved optional | Values `Small`, `Medium`, `Large`; one or more sizes may be selected. Omitted or empty means no size restriction. |
| `startDate` | `Date` | Source attribute; optionality unresolved | Proposed validation that end date is not earlier than start date when both exist. |
| `endDate` | `Date` | Source attribute; optionality unresolved | See start date validation. |
| `status` | `String` enum | Source-defined | `Draft`, `Active`, `Completed`. |
| `createdByUserId` | `ObjectId` | Source-defined relationship; proposed required | Reference to `Users`; source says creator is the marketing manager. Validate role in service/authorization rules. |
| `createdAt`, `updatedAt` | `Date` | Creation date source-defined; timestamps required | Proposed via Mongoose timestamps. |

Target companies are selected manually after criteria identify matching Companies. Store the fixed selection in `CampaignAccounts`; later Company changes do not silently add or remove membership. Archive Campaigns rather than permanently deleting them, exclude archived Campaigns from the default list, and preserve associations and analytics. The archive storage mechanism remains to be specified.

**Indexes:** proposed indexes on `status`, `createdByUserId`, and dates. No unique campaign name constraint is specified.

## 7. CampaignAccounts

Source and approved decision: associations connect Campaigns and Companies; each `(campaignId, companyId)` pair must be unique.

| Field | Suggested type | Requiredness | Reference / validation |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Required | MongoDB document identifier. |
| `campaignId` | `ObjectId` | Required | Reference to `Campaigns`. |
| `companyId` | `ObjectId` | Required | Reference to `Companies`. |
| `createdAt`, `updatedAt` | `Date` | Required by timestamp convention | Proposed via Mongoose timestamps; creation time may support association history. |

**Indexes:** unique compound index `{ campaignId: 1, companyId: 1 }` (approved); proposed reverse lookup index `{ companyId: 1, campaignId: 1 }` if needed. Do not add campaign metric counters here.

## 8. Tasks

Source: tasks are assigned to Users, associated with Companies or Leads, have due dates, statuses, completion behavior, and pending/overdue views.

| Field | Suggested type | Requiredness | Reference / validation |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Required | MongoDB document identifier. |
| `title` | `String` | Proposed required only; not a source-defined or finalized requirement | Minimal task label; source does not specify a title field. Both the field and its requiredness need approval. |
| `assignedToUserId` | `ObjectId` | Approved required | Reference to exactly one `User`. |
| `companyId` | `ObjectId` | Conditional | Optional reference to `Companies`. |
| `leadId` | `ObjectId` | Conditional | Optional reference to `Leads`. |
| `dueAt` | `Date` | Source requires due dates; proposed required | Due date/time and timezone semantics unresolved. |
| `status` | `String` enum | Approved | Persist `Pending`, `In Progress`, or `Completed`. Display `Overdue` when `dueAt` has passed and status is not `Completed`; do not persist `Overdue`. |
| `createdAt`, `updatedAt` | `Date` | Required by timestamp convention | Proposed via Mongoose timestamps. |

Each Task must reference a Company, a Lead, or both; if both references are present, the Lead must belong to the referenced Company. Additional task details such as description, completion time, or creator are not source-defined and are omitted pending approval.

**Indexes:** proposed `{ assignedToUserId: 1, status: 1, dueAt: 1 }` for task views, plus `companyId` and `leadId` lookup indexes.

## 9. Notifications

Source: notifications belong to Users, are generated by specified events, use Socket.IO for real-time delivery, and are retained in MongoDB for history. Recipient mapping remains on hold.

| Field | Suggested type | Requiredness | Reference / validation |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Required | MongoDB document identifier. |
| `userId` | `ObjectId` | Source-defined relationship; proposed required | Recipient reference to `Users`. |
| `eventType` | `String` enum | Proposed required | Suggested values: `HighIntentCompanyIdentified`, `LeadAssigned`, `TaskDueSoon`, `LeadStatusChanged`, `CampaignTargetReached`. These names encode source triggers; naming is a proposal. |
| `message` | `String` | Proposed required | Display content; format/content rules are not specified. |
| `createdAt` | `Date` | Required by timestamp/history requirement | Creation time for notification history. |
| `readAt` | `Date` or `null` | Approved optional | `null` means unread; a timestamp means read. Users can mark notifications as read. |

No delivery counters, duplicate analytics counters, or extra collection are proposed. Notification recipient mapping is on hold. How notification records interact with Socket.IO delivery and how retries/order are handled remain unresolved.

**Indexes:** proposed `{ userId: 1, createdAt: -1 }` for user history; optional `{ userId: 1, readAt: 1 }` only if read-state behavior is approved.

## Cross-collection indexes and integrity

| Constraint / index | Status |
| --- | --- |
| Unique `Activities.eventId` | Approved for duplicate-event prevention. |
| Unique `CampaignAccounts(campaignId, companyId)` | Approved. |
| User email uniqueness | Proposal; source does not state uniqueness. |
| Other lookup/sort indexes listed above | Recommendations based on source query/report needs; confirm against access patterns. |
| Reference existence and role checks | Enforce in application/service validation; detailed behavior and authorization matrix remain unresolved. |

## Explicitly unresolved; do not encode by inference

- Revenue and Company annual-revenue currency, precision, and validation rules.
- Buying Intent repeat-visit identification/window and visitor identity linking.
- Detailed record-level permissions.
- Complete Lead fields, Campaign archive storage and analytics attribution details, notification recipient/delivery lifecycle, and precise requiredness where the source is silent.

## Approval needed before implementation

Review each proposed field, requiredness choice, index, and validation rule above. Once approved, the resulting schema/ER design can be used for implementation; this proposal itself does not authorize changes to the approved architecture or database decisions.
