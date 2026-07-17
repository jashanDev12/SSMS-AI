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
- Network access to the server (same as SSMS)

## Setup

```powershell
cd C:\Users\Jashan\Projects\ssms-ai-assistant
npm install
```

## Run

```powershell
npm start
```

Or:

```powershell
node src/index.js
```

## Typical flow

```
1. Enter server name          → localhost  or  .\SQLEXPRESS  or  MYPC\INSTANCE
2. Choose auth                → Windows (default) or SQL login
3. Pick database              → from list or type name
4. Task type                  → new SP / modify existing / both
5. Select tables              → comma-separated numbers or names
6. Select procedure(s)        → if modifying existing
7. Fill requirements          → goal, params, rules, edge cases
8. Review suggestions         → add missing related tables if prompted
9. Get output file            → output/sp-prompt-<db>-<timestamp>.md
```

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
