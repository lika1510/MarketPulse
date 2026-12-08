# MarketPulse Proposed ER Diagram

**Status: conceptual proposal for review; not approved for implementation.** This diagram includes exactly the nine approved collections. Solid relationships are source-defined functional links. Dashed links or notes mark relationships whose storage or cardinality remains unresolved. No field-level schema is implied by the diagram; see [database-schema-proposal.md](database-schema-proposal.md).

```mermaid
flowchart LR
    U[Users]
    Co[Companies]
    Ct[Contacts]
    L[Leads]
    A[Activities]
    Ca[Campaigns]
    CA[CampaignAccounts]
    T[Tasks]
    N[Notifications]

    Co -->|has many| Ct
    Co -->|has many| L
    Co -.->|optional attribution; visitor linking unresolved| A
    Ct -->|associated with| L
    U -->|Sales Representative assigned to| L
    Ca -->|contains| CA
    CA -->|associates with| Co
    U -->|creates| Ca
    U -->|assigned to| T
    T -->|optional companyId; at least one Task association required| Co
    T -->|optional leadId; both allowed if Company matches Lead| L
    U -->|recipient| N
    A -.->|optional Company attribution; visitor identity/link unresolved| Co
    U -->|optional Sales Representative assignment| Co
```

## Diagram notes

- `CampaignAccounts` is the association collection between `Campaigns` and `Companies`. A unique compound constraint on `(campaignId, companyId)` is approved.
- Company assignment uses optional `Companies.assignedSalesRepresentativeId` referencing a User with the Sales Representative role. An unassigned Company has a 48-hour assignment deadline; overdue Companies remain active and require assignment.
- Company archive requests and decisions are embedded in Company history. Admins can archive directly; Sales Managers can submit a reasoned request; Admins approve or reject; only Admins restore. Related records are preserved and permanent Company deletion is prohibited.
- Lead assignment to a Sales Representative, Task assignment to a User, Campaign creator, and Notification recipient are functional relationships. Reference fields are proposed in the schema document and need review.
- Activities may be associated with a Company or visitor identity. Visitor identity and attribution remain unresolved; the diagram does not add a visitor collection.
- Each Task is assigned to one User and must link to a Company, a Lead, or both. If both links are present, the Lead must belong to that Company.
- Campaign analytics are required by the source. Calculating them from related records is a proposed approach consistent with the approved decision to avoid duplicate counters; the specific derivations still require review. This diagram does not show campaign analytics counters or a second buying-intent score.
