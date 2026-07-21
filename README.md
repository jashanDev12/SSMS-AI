# SSMS AI Assistant

Interactive tool that connects to your SQL Server (SSMS), asks which tables/procedures matter, gathers requirements, auto-fetches schema from the database, and produces a **structured AI prompt file** — so you don't paste huge context manually.

## What it does

1. **Connects** to your SQL Server (Windows Auth or SQL Auth)
2. **Asks** which database, tables, and stored procedures to use
3. **Collects** your requirement via a guided questionnaire
4. **Analyzes** whether you might be missing related tables
5. **Auto-gathers** from the database:
   - Column definitions, types, nullability
   - Primary keys, foreign keys, indexes
   - Stored procedure definitions
   - Synonyms
   - Optional sample rows (TOP 3)
6. **Outputs** a markdown file you paste into a fresh AI chat

## Prerequisites

- **Node.js 18+**
- **SQL Server** reachable from your machine
- **Docker Desktop** (for local Neo4j)
- **Ollama** installed natively ([ollama.com](https://ollama.com))
- Network access to the server (same as SSMS)

## Setup

```powershell
cd C:\Users\Jashan\Projects\ssms-ai-assistant
npm install
copy .env.example .env
```

Set connection settings in `.env` (see `.env.example`):

```dotenv
SQL_SERVER_CONNECTION_STRING=Server=localhost;Database=master;User Id=your_user;Password=your_password;Encrypt=true;TrustServerCertificate=true

NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=changeme

OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_EMBED_MODEL=nomic-embed-text
OLLAMA_CHAT_MODEL=qwen2.5-coder:7b
```

The application never asks for or prints the password. Do not commit `.env`.

### Start Neo4j (Docker)

```powershell
npm run neo4j:up
```

Neo4j Browser: http://localhost:7474 (login with `NEO4J_USER` / `NEO4J_PASSWORD` from `.env`)

### Pull Ollama models (native Windows)

```powershell
ollama pull nomic-embed-text
ollama pull qwen2.5-coder:7b
```

Verify Ollama is running:

```powershell
curl http://localhost:11434/api/tags
```

## Run

```powershell
npm start
```

Or:

```powershell
node src/index.js
```

## Local RAG: sync schema and generate stored procedures

This mode keeps schema knowledge in **Neo4j** (graph + vector index) and uses **Ollama** locally to generate T-SQL — no external AI API required.

### 1. Sync database schema into Neo4j

```powershell
npm run sync
```

Options:

```powershell
npm run sync -- MyDatabase
npm run sync -- --tables dbo.Customers,dbo.Orders
npm run sync -- --tables-only
npm run sync -- --procedures-only
```

### 2. Generate a stored procedure

```powershell
npm run generate
```

Follow the requirement prompts. Output files are written to `output/`:

- `sp-generated-<db>-<timestamp>.sql` — T-SQL script
- `sp-generated-<db>-<timestamp>.md` — explanation and retrieved context summary

Re-run `npm run sync` after schema changes before generating again.

## Analyze an existing stored procedure

Save or export the procedure as a `.sql` file, then run:

```powershell
npm run analyze -- C:\path\to\procedure.sql
```

On macOS/Linux, SQL can also be piped through standard input:

```bash
cat procedure.sql | npm run analyze -- -
```

The analyzer creates two files in `output/`:

- A Markdown report for people to review
- A JSON evidence file for an AI application or another tool

It detects procedure parameters, tables/views read and written, called procedures,
transactions, error handling, dynamic SQL, temporary objects, branches, loops,
cursors, result sets, and review warnings. This is static analysis: dynamic SQL,
triggers, permissions, runtime data, and unresolved external objects can affect the
real behavior.

## Typical flow

```
1. Load connection string     → from .env
2. Pick database              → from list or type name
3. Task type                  → new SP / modify existing / both
4. Select tables              → comma-separated numbers or names
5. Select procedure(s)        → if modifying existing
6. Fill requirements          → goal, params, rules, edge cases
7. Review suggestions         → add missing related tables if prompted
8. Get output file            → output/sp-prompt-<db>-<timestamp>.md
```

## Architecture

The CLI follows MVC separation:

- `src/models/` contains SQL Server access, schema extraction, analysis, Neo4j, Ollama, and RAG modules
- `src/views/` contains terminal input and report rendering
- `src/controllers/` coordinates connection, sync, and generation workflows
- `src/config/` loads environment-based configuration
- `src/index.js` and `src/commands/` are entry points
- `docker-compose.yml` runs Neo4j locally for development

## Output

Generated files go to `output/` folder. Open the `.md` file and paste into a **new AI chat**.

The prompt includes:
- Your requirements (structured)
- Reference SP code (if selected)
- Full table schema (auto from DB)
- Synonym mappings
- Warnings about possibly missing tables
- Clear deliverable instructions for AI

## Requirement worksheet

`requirement-worksheet.md` is created on first run. Fill it offline before a task, then copy answers when the tool prompts you.

## Tips

- **One SP per prompt file** — keeps AI context small
- **Always use a fresh AI chat** for each generated prompt
- **Review "Related tables not included"** — add tables if the analysis flagged FK-related ones
- **Don't dump full table data** — use sample rows only when needed
- If connection fails, verify the same server name works in SSMS

## Server name examples

| SSMS connection | Enter in tool |
|-----------------|---------------|
| `(localdb)\MSSQLLocalDB` | `(localdb)\MSSQLLocalDB` |
| `.\SQLEXPRESS` | `.\SQLEXPRESS` |
| `MY-SERVER` | `MY-SERVER` |
| `MY-SERVER\INSTANCE` | `MY-SERVER\INSTANCE` |

## Troubleshooting

**Connection failed**
- Confirm SQL Server Browser is running (for named instances)
- Try the exact server string in SSMS first

**Windows Auth fails from Node**
- Use SQL Server Authentication instead
- Or ensure your Windows account has DB access

**Table not found**
- Include schema: `dbo.MyTable` not just `MyTable`
- Type custom table name when selecting

**Neo4j connection refused**
- Run `npm run neo4j:up` and wait for the container to start
- Confirm `NEO4J_URI`, `NEO4J_USER`, and `NEO4J_PASSWORD` in `.env` match `docker-compose.yml`

**Ollama model not found**
- Run `ollama pull nomic-embed-text` and `ollama pull qwen2.5-coder:7b`
- Confirm `OLLAMA_EMBED_MODEL` and `OLLAMA_CHAT_MODEL` match installed model names

**Embedding dimension mismatch**
- `nomic-embed-text` produces 768-dimensional vectors
- If you change `OLLAMA_EMBED_MODEL`, update the vector index dimensions in `src/models/neo4j-client.js` and re-sync

**No synced knowledge for database**
- Run `npm run sync` for the target database before `npm run generate`
