# RegLens AI

**[Try the live demo](https://reglens-ai-demo.onrender.com)** · Read-only workspace with synthetic sample data.

RegLens AI is a compliance mapping and document intelligence workspace. It turns regulatory source documents into searchable requirements, compares requirements across frameworks, and gives reviewers the original quotations behind each suggestion.

![Dashboard with three synthetic frameworks](docs/dashboard.png)

## What it does

- Accepts PDF and UTF-8 text uploads with byte limits, duplicate detection, processing status and page-level provenance.
- Extracts obligations through a deterministic baseline or a configured language model. Pydantic validates model output and the API checks each quotation against the extracted source page.
- Scores cross-framework pairs, preserves human review history, and displays approved overlap in an interactive dashboard.
- Answers questions by retrieving relevant source quotations and abstains when it cannot retrieve enough evidence.
- Supports administrator, analyst and reviewer roles with server-side sessions and audited changes.
- Reproduces extraction, mapping, citation and answer metrics on a labelled synthetic benchmark.

The stack is React, TypeScript, Vite, Tailwind CSS and Recharts on the frontend. The backend uses FastAPI, Pydantic, SQLAlchemy, Alembic, pypdf and PostgreSQL. SQLite supports quick local development and browser tests.

[Architecture and access matrix](docs/architecture.md) · [ER diagram and data dictionary](docs/database.md) · [API reference](docs/api.md) · [Reporting SQL](docs/reporting.sql)

## Docker Compose

Copy the environment template and edit .env before startup.

```sh
cp .env.example .env
docker compose up --build
```

Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters. Set distinct POSTGRES_PASSWORD, APP_DB_PASSWORD and ASSISTANT_DB_PASSWORD values. For this Compose file, use URL-safe database passwords, such as generated hexadecimal strings. The migration service creates tables, seeds roles and categories, creates the initial administrator and grants database access. Open http://localhost:5173 and sign in. Use the three sources in [samples](samples) to populate the library, then generate mappings and review a comparison.

Import the measured baseline results into the dashboard with the migration image, a mounted samples directory and permission to write an output file in the container.

```sh
docker compose run --rm -v "$PWD/samples:/samples:ro" migrate \
  python evaluate.py --persist --output /tmp/results.json
```

## Local development

Run from the repository root with Python 3.13 and Node 22.12 or newer. The backend and frontend commands run in separate terminals.

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r backend/requirements.txt
alembic -c backend/alembic.ini upgrade head
# Set ADMIN_EMAIL and ADMIN_PASSWORD in the shell before running seed.py.
python backend/seed.py
python backend/evaluate.py --persist --output /tmp/reglens-evaluation.json
uvicorn main:app --app-dir backend --port 8000
```

```sh
cd frontend
npm ci
npm run dev
```

For PostgreSQL development, set DATABASE_URL and ASSISTANT_DATABASE_URL to psycopg SQLAlchemy URLs. Use the migration owner for migrations, seed and role provisioning. Launch the API with the application role afterward. Set PUBLIC_ORIGIN to the exact public frontend origin when a reverse proxy changes the request scheme or host.

## Extraction and mapping methodology

The baseline identifies explicit modal obligations and assigns categories with keyword rules. To enable the model path, set LLM_MODEL, LLM_BASE_URL and, when needed, LLM_API_KEY. The provider must implement the chat-completions endpoint with JSON mode. Selection is per upload. The model receives page chunks as untrusted data and returns structured requirements with exact quotations. With a remote provider, selected document text is transmitted to that provider.

Normalized term-frequency cosine is the default comparison method. Keyword Jaccard supplies a second scoring approach. For local semantic embeddings, install backend/requirements-embeddings.txt and set EMBEDDING_MODEL_PATH to a local Sentence Transformers model directory. Use the embedding option when comparing new pairs. All scorers use the same thresholds to label the pair. Differences in timing, scope and exceptions require reviewer judgment. Existing pairs retain their configured scoring method. A criterion correction rescores affected pairs and returns them to the review queue.

The knowledge assistant uses extractive retrieval. Its answer consists of passages from the source corpus, with a threshold and abstention for questions that lack enough matching terms.

## Evaluation

```sh
python backend/evaluate.py --output /tmp/reglens-results.json
# Add --persist to store metrics in the currently configured database.
# Use --method llm or --embedding when those optional integrations are configured.
```

[Measured JSON results and per-pair predictions](samples/results.json) · [Synthetic labels](samples/labels.json)

- The baseline produced 12 candidate criteria over three text documents. Eleven matched exact labelled quotations, yielding 91.7% precision, recall and F1.
- Citation correctness was 12/12 for exact passage and page matching. Structured output validated on 3/3 pages for the baseline.
- Jaccard correctly classified 10/12 labelled pairs, and normalized cosine correctly classified 9/12. The comparison uses the same labelled source passages for both approaches.
- The extractive assistant returned the expected citation set or abstained correctly on 4/5 questions.
- Processing latency in the JSON is the mean per document for file reading, text extraction and criterion validation. It excludes HTTP upload, database writes and browser time.

The gold dataset includes a mandatory requirement the baseline misses and an example sentence the baseline incorrectly treats as a requirement. The sample is useful for reproducibility and debugging. Scores have limited external validity. The saved results measure the rule-based path and the two lexical comparison approaches.

![Evaluation dashboard with persisted benchmark metrics](docs/evaluation.png)

## Testing

```sh
pytest backend/tests --cov=main --cov=intelligence --cov=models
cd frontend
npm run typecheck
npm run build
npm test
npx playwright install chromium
REGLENS_PYTHON=../.venv/bin/python npm run e2e
```

Run the backend suite against a dedicated, disposable PostgreSQL database by setting TEST_DATABASE_URL. Each API fixture downgrades and recreates its schema. Set TEST_ASSISTANT_DATABASE_URL and the role provisioning variables APP_DB_PASSWORD and ASSISTANT_DB_PASSWORD to check the restricted assistant role. CI uses its own PostgreSQL service and a fresh SQLite database for the browser flow.

## Security and limitations

RegLens AI is an educational prototype. A trained reviewer must validate interpretation and legal applicability. It has a single shared workspace with no tenant isolation, no self-serve password reset, and no document deletion workflow. OCR, asynchronous durable processing and production observability are future work. Upload processing is synchronous and a worker interruption can leave a document in processing. A failed extraction remains visible in the library and can be retried by uploading the same file under the same framework. Text documents use form feeds as page breaks. Similarity scoring is bounded to a small corpus and is sensitive to vocabulary and thresholds.

Keep API keys and private data outside source control. Use synthetic data for demonstrations. Before exposing the service, add HTTPS, secure cookies, edge request and sign-in limits, tenant-scoped permissions, upload isolation, backups and infrastructure monitoring. Database bootstrap credentials and the examples in automated tests serve local provisioning and testing.

## Publishing to GitHub

Verify the destination and choose public or private visibility before creating a repository. The intended account for this project is Nikithaxx05. Install the GitHub CLI if it is missing, then run these commands from the project directory.

```sh
/opt/homebrew/bin/brew install gh
/opt/homebrew/bin/gh auth login --hostname github.com --git-protocol https --web
/opt/homebrew/bin/gh auth setup-git
/opt/homebrew/bin/gh api user --jq .login
git init -b main
git add .
git diff --cached --stat
git diff --cached --check
git commit -m "Build RegLens AI compliance intelligence workspace"
```

Check the staged files for API keys, passwords and private source documents before committing. Once the login command reports Nikithaxx05 and the commit is ready, run exactly one of the following commands for a new repository.

```sh
/opt/homebrew/bin/gh repo create Nikithaxx05/reglens-ai --private --source=. --remote=origin --push
```

```sh
/opt/homebrew/bin/gh repo create Nikithaxx05/reglens-ai --public --source=. --remote=origin --push
```

If the destination already exists, inspect it with `/opt/homebrew/bin/gh repo view Nikithaxx05/reglens-ai --json url,visibility,defaultBranchRef` and reconcile any existing history before pushing.

## Public portfolio demo

The optional Render blueprint runs a read-only demo of the real FastAPI and React application. Recruiters can open the dashboard, filter criteria and mappings, inspect exact source citations, review benchmark results, and ask questions against the synthetic documents. The container builds a fresh SQLite snapshot using the application's ingestion, mapping, review and evaluation code. Public visitors can browse and ask questions without signing in. The standard Docker Compose path runs the editable PostgreSQL workspace.

Deploy the repository as a Render Blueprint using `render.yaml`. The demo service requires no API keys or database credentials. Render's free web service may take a minute to wake after inactivity.
