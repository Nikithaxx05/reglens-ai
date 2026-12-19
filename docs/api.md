# HTTP API

Interactive OpenAPI documentation is available at /api/docs. The specification is at /api/openapi.json. Browser mutations use the same origin. Sign-in sets an HttpOnly, SameSite=Strict cookie under /api.

| Method | Path | Purpose |
|---|---|---|
| GET | /api/health | Verify the API and database connection. |
| POST | /api/login | Start a session with email and password. |
| POST | /api/logout | Invalidate the current session. |
| GET | /api/me | Inspect the current account and role. |
| POST | /api/users | Administrator creates an account. |
| POST | /api/documents | Analyst or administrator uploads multipart file, framework and extractor. |
| GET | /api/documents | Page through the library using q, offset and limit. |
| GET | /api/documents/{document_id}/pages/{page} | View a one-based extracted source page. |
| GET | /api/criteria | Search by q, category and framework. Use sort, offset and limit. |
| PATCH | /api/criteria/{criterion_id} | Analyst or administrator corrects requirement text or category. |
| POST | /api/mappings/generate | Analyst or administrator generates new cross-framework pairs with the selected method. |
| GET | /api/mappings | Page through comparisons by classification and review status. |
| POST | /api/mappings/{mapping_id}/review | Reviewer or administrator submits a decision, classification and note. |
| POST | /api/assistant | Retrieve source passages for a question. |
| GET | /api/analytics | Fetch live workspace counts, category distribution, quality and approved overlap. |
| GET | /api/evaluations | Fetch metrics from up to ten persisted benchmark runs. |

A 401 indicates missing or invalid authentication. A 403 indicates an unauthorized action or disallowed origin. A 409 indicates duplicate data. A 422 indicates invalid input or an application processing limit. Documents with extraction errors remain visible in the library.
