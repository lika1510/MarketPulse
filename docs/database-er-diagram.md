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
    T -.->|optional Company association; exact cardinality unresolved| Co
    T -.->|optional Lead association; exact cardinality unresolved| L
    U -->|recipient| N
    A -.->|optional Company attribution; visitor identity/link unresolved| Co
    U -.->|Company assignment required functionally; storage/cardinality unresolved| Co
```

## Diagram notes

- `CampaignAccounts` is the association collection between `Campaigns` and `Companies`. A unique compound constraint on `(campaignId, companyId)` is approved.
- Company assignment to Sales Representatives is required by the project workflow, but its storage is explicitly unresolved. The dashed relationship is conceptual only; it does not authorize a Company assignment field or another storage mechanism.
- Lead assignment to a Sales Representative, Task assignment to a User, Campaign creator, and Notification recipient are functional relationships. Reference fields are proposed in the schema document and need review.
- Activities may be associated with a Company or visitor identity. Visitor identity and attribution remain unresolved; the diagram does not add a visitor collection.
- Tasks link to Companies or Leads per the source; whether both links can coexist is unresolved.
- Campaign analytics are required by the source. Calculating them from related records is a proposed approach consistent with the approved decision to avoid duplicate counters; the specific derivations still require review. This diagram does not show campaign analytics counters or a second buying-intent score.
