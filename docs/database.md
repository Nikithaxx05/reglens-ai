# Database design

Application tables are designed to Third Normal Form. Requirements reference citations, citations reference source pages, and pages reference their owning document. Categories, frameworks and roles are independent reference entities. Mapping scores and lifecycle state belong to a criterion pair. Review records preserve the decisions made at a point in time. A criterion edit resets the pair lifecycle to pending and retains the historical decisions. Audit payloads are event-specific metadata. Alembic adds its own migration ledger.

```mermaid
erDiagram
  ROLES ||--o{ USERS : assigns
  USERS ||--o{ LOGIN_SESSIONS : authenticates
  USERS ||--o{ DOCUMENTS : uploads
  USERS ||--o{ REVIEW_DECISIONS : records
  USERS o|--o{ AUDIT_LOGS : acts
  FRAMEWORKS ||--o{ DOCUMENTS : includes
  DOCUMENTS ||--o{ DOCUMENT_SECTIONS : contains
  DOCUMENT_SECTIONS ||--o{ SOURCE_CITATIONS : supports
  SOURCE_CITATIONS ||--o| CRITERIA : evidences
  CRITERION_CATEGORIES ||--o{ CRITERIA : classifies
  CRITERIA ||--o{ MAPPINGS : left
  CRITERIA ||--o{ MAPPINGS : right
  MAPPINGS ||--o{ REVIEW_DECISIONS : receives
  EVALUATION_RESULTS {
    int id PK
    string run
    string method
    string metric
    float value
  }
```

## Data dictionary

PK means primary key. FK means foreign key. Application timestamps use UTC. All columns are required except the explicitly nullable fields.

| Table | Fields |
|---|---|
| roles | **name** (PK, varchar 20) is the workspace role key. Seeded values are administrator, analyst and reviewer. |
| users | **id** (PK, integer) identifies an account. **email** (unique varchar 254) is the lowercased login identifier. **password_hash** (text) holds the Argon2id digest. **role** (FK to roles) grants workspace permissions. **active** (boolean) controls sign-in eligibility. |
| login_sessions | **token_hash** (PK, varchar 64) is the SHA-256 digest of a random session token. **user_id** (FK to users, indexed) identifies its account. **expires_at** (indexed timestamp) is the absolute session expiry. |
| frameworks | **id** (PK, integer) identifies a framework. **name** (unique varchar 120) is its display name. |
| documents | **id** (PK, integer) identifies an upload. **framework_id** (FK to frameworks, indexed) groups it. **uploaded_by** (FK to users) identifies the uploader. **filename** (varchar 255) is the display name. **digest** (unique varchar 64) is the SHA-256 digest of original bytes for deduplication. **size_bytes** (positive integer) is the original size. **status** (checked varchar 20) is processing, ready or failed. **extractor** (varchar 20) records the selected extraction method. **error** (nullable varchar 255) is a safe processing failure message. **created_at** is the upload timestamp. |
| document_sections | **id** (PK, integer) identifies a source page. **document_id** (FK to documents) identifies its owner. **page** (positive integer, unique with document_id) is the one-based source page. **text** (text) is the extracted page content. |
| criterion_categories | **name** (PK, varchar 30) is a seeded category. |
| source_citations | **id** (PK, integer) identifies a citation. **section_id** (FK to document_sections, unique with quote) selects a source page. **quote** (text) is a contiguous exact substring of that page. |
| criteria | **id** (PK, integer) is displayed as a stable RL identifier. **citation_id** (unique FK to source_citations) is its supporting passage. **category** (indexed FK to criterion_categories) labels the requirement. **requirement** (text) stores extracted or human-corrected wording. **edited** (boolean) indicates human correction. |
| mappings | **id** (PK, integer) identifies a pair. **left_id** and **right_id** (FKs to criteria with a composite unique constraint, right_id indexed) put the lower criterion ID on the left. **score** (checked float from 0 to 1) is the computed similarity. **method** (varchar 30) is the scorer. **suggestion** (checked varchar 12) is overlap, partial or unique. **status** (checked and indexed varchar 12) is pending, approved or rejected. |
| review_decisions | **id** (PK, integer) orders decisions. **mapping_id** (indexed FK to mappings) identifies the pair. **reviewer_id** (FK to users) identifies the actor. **decision** (checked varchar 12) records the action. **classification** (checked varchar 12) records the human label. **note** (text) stores the rationale. **created_at** is the review timestamp. |
| evaluation_results | **id** (PK, integer) identifies a metric row. **run** (varchar 40) is the UTC benchmark run identifier. **method** (varchar 30) identifies the approach. **metric** (varchar 40) identifies the measure. **value** (float) records the ratio or milliseconds. Run, method and metric are unique together. |
| audit_logs | **id** (PK, integer) identifies an event. **actor_id** (nullable indexed FK to users) tracks the account if applicable. **action** (varchar 40) identifies the event type. **details** (JSON) records event identifiers and state. **created_at** is the event timestamp. |

PostgreSQL uses a migration owner, an application role with scoped DML and an assistant role restricted to SELECT on five source and criteria tables. The API also opens a read-only transaction for assistant retrieval.
