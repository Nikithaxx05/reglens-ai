# System architecture

```mermaid
flowchart LR
  Browser["React and Recharts workspace"] --> Proxy["Vite proxy or Nginx"]
  Proxy --> API["FastAPI and role checks"]
  API --> Extract["pypdf or UTF-8 extraction"]
  Extract --> Validate["Rule-based extractor or LLM and Pydantic"]
  Validate --> DB[("PostgreSQL")]
  API --> Map["Token cosine, Jaccard or local embeddings"]
  Map --> DB
  API --> Review["Human review and audit"]
  Review --> DB
  API --> Assistant["Extractive retrieval and abstention"]
  Assistant -->|"read-only role"| DB
  Benchmark["Synthetic evaluation CLI"] -->|"optional metric import"| DB
```

The upload path reads bounded input, checks the file format, fingerprints the original bytes and records a processing state. Exact quotations are validated before the extraction transaction writes pages, citations and criteria. Mapping generation uses ordered criterion pairs and requires independent human approval for the approved overlap matrix. A reviewer can override the suggested classification. The assistant ranks stored quotations and returns cited passages directly.

## Access matrix

| Action | Administrator | Analyst | Reviewer |
|---|---|---|---|
| Read workspace, sources, analytics and evaluation | Yes | Yes | Yes |
| Upload, correct criteria and generate mapping suggestions | Yes | Yes | |
| Approve, reject or reclassify suggestions | Yes | | Yes |
| Create accounts and assign roles | Yes | | |
