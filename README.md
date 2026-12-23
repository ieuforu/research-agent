# research-agent

[![ci](https://github.com/ieuforu/research-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/ieuforu/research-agent/actions/workflows/ci.yml)

Research Agent searches the web and streams a cited report. Its evaluation
dashboard lets you inspect whether a citation actually supports a claim.

**Latest experiment** · Reviewing only the claims that Flash initially
accepted scored **43/45** on 45 new scenarios. Full review scored 41/45 and
direct verification scored 40/45. [See the experiment and its limitations](#experiment-03--selective-verification).

<img src="docs/preview.png" alt="Evidence dashboard showing five verification strategies and the five verdicts changed by selective review" width="960" />

### Explore the results without a key

```bash
pnpm install --frozen-lockfile
pnpm dev:web
```

Open <http://localhost:5173/evaluation>. Switch between the original and new
datasets, compare verification strategies and open a row to inspect the evidence,
model explanations and cost. The dashboard uses saved responses and never
starts a paid run. For the research workbench, try <http://localhost:5173/demo>.

<details>
<summary>Research workbench preview</summary>

<img src="docs/workbench.png" alt="A research question, six ranked sources and a report with linked citations" width="880" />

</details>

## Stack

| Layer        | Choice                                                                |
| ------------ | --------------------------------------------------------------------- |
| Monorepo     | pnpm workspace, single root lockfile, hoisted toolchain               |
| Frontend     | React 19, Vite 8, TanStack Router + Query, jotai, Base UI, Tailwind 4 |
| Backend      | Fastify 5, Drizzle ORM, zod, Node ESM                                 |
| Data         | PostgreSQL 17 (docker compose)                                        |
| LLM / search | DeepSeek (`openai` SDK, OpenAI-compatible) + Tavily (optional)        |
| Tooling      | oxlint, oxfmt, TypeScript 7 native (`tsc`), `tsrs` as a fast checker  |

## Quick start — Docker (recommended)

```bash
cp .env.example .env        # fill in JWT_SECRET and DEEPSEEK_API_KEY
docker compose up -d --build
```

Open <http://localhost:8080>, register, and ask a question. That is the whole
setup: postgres, migrations, the API and the built frontend all come up in one
command. `JWT_SECRET` has no insecure default in compose, and the server fails
fast at boot without `DEEPSEEK_API_KEY` unless `DEMO_MODE=true` is explicitly
set.

To try the UI or the full stack without external API keys:

- **Browser-only (`/demo`)** — click **Try offline demo** on `/login` or
  `/register` (or run `pnpm dev:web` alone). Three curated technical questions
  stream planned queries, ranked sources, live tokens and `[1]`..`[6]` citations
  entirely client-side, including mid-stream cancellation.
- **Full-stack (`DEMO_MODE=true`)** — set `DEMO_MODE=true` (leaving
  `DEEPSEEK_API_KEY` and `TAVILY_API_KEY` blank) to wire a deterministic
  in-process LLM and search provider against real Postgres persistence and SSE
  streaming.

| Service    | Image                | Notes                                               |
| ---------- | -------------------- | --------------------------------------------------- |
| `postgres` | `postgres:17-alpine` | named volume, healthchecked                         |
| `server`   | `server/Dockerfile`  | runs migrations, then binds `:3000` (not published) |
| `web`      | `web/Dockerfile`     | nginx on `:8080`, serves the SPA and proxies `/api` |

## Quick start — local dev

```bash
pnpm install
docker compose up -d postgres          # only the database
cp server/.env.example server/.env     # fill in JWT_SECRET + DEEPSEEK_API_KEY (or DEMO_MODE=true)
pnpm --filter server db:migrate
pnpm dev:server                        # :3000
pnpm dev:web                           # :5173 (proxies /api to :3000)
```

Open <http://localhost:5173>. The dev server proxies `/api` to `:3000`, so the
same frontend build works in both setups.

## Commands

| Command                                        | Purpose                                                              |
| ---------------------------------------------- | -------------------------------------------------------------------- |
| `pnpm check`                                   | gate: `fmt:check && lint && typecheck && test`                       |
| `pnpm eval`                                    | deterministic pipeline evals (planning, ranking, citation integrity) |
| `pnpm eval:evidence`                           | Experiment 01: offline claim verification on 45 labeled examples     |
| `pnpm dev:web` / `pnpm dev:server`             | dev servers                                                          |
| `pnpm build`                                   | web production build                                                 |
| `pnpm typecheck`                               | official `tsc` across all packages                                   |
| `pnpm typecheck:fast`                          | `tsrs` (Rust port of TS7), local feedback only                       |
| `pnpm test`                                    | vitest across all packages                                           |
| `pnpm lint` / `lint:fix` / `fmt` / `fmt:check` | oxlint / oxfmt                                                       |

`typecheck:fast` is deliberately **not** part of `pnpm check`: it tracks a
`TS 7.1.0-dev` prerelease, so the required gate stays on the official compiler.

## API

| Endpoint                        | Behaviour                                                                 |
| ------------------------------- | ------------------------------------------------------------------------- |
| `POST /api/research`            | `{question}` → `202` + task (executes in the background)                  |
| `GET /api/research`             | keyset paginated: `?limit=1..100&cursor=&status=` → `{tasks, nextCursor}` |
| `GET /api/research/:id`         | full task including `report` and `sources`                                |
| `POST /api/research/:id/cancel` | `200` cancelled, `409` if already terminal, `404` unknown                 |
| `GET /api/research/:id/stream`  | SSE: `status`, `sources`, `token`, `done`, `error`                        |
| `GET /api/health`               | liveness                                                                  |

## Design notes worth knowing before changing things

- **Cancel is race-safe.** Every status transition is a conditional `UPDATE`
  (`WHERE status = 'running'`), so cancelling mid-flight cannot be overwritten by
  a late model response, and a cancel that lands before execution starts means
  the model call never happens at all.
- **The list endpoint omits `report`.** The workbench polls it, so the payload
  stays small; the detail endpoint is the only place that returns the full body.
- **Cursor, not offset.** New tasks are inserted at the top of the list, so
  offset pagination would duplicate or skip rows. The cursor is an opaque
  base64 `(created_at, id)` tuple used in a tuple comparison.
- **Foreign resources answer 404, not 403.** Ownership is part of every query
  (`where id = ? and user_id = ?`), so another user's task is indistinguishable
  from a task that does not exist — a 403 would leak existence.
- **Passwords are scrypt hashes with a per-user salt** (`node:crypto`, no native
  build step). `verifyPassword` validates the decoded salt/key lengths before
  `timingSafeEqual`: base64 decoding never throws, so a corrupted hash would
  otherwise compare two empty buffers and accept every password.
- **Query-string tokens are only accepted on `/stream`,** because `EventSource`
  cannot set headers. Query strings leak into access logs and `Referer`, so the
  backend rejects `?token=` everywhere else.
- **Retrieval is ranked, not first-come.** Every planned query runs, then the
  union is de-duplicated by url (keeping the best score), filtered below
  `SEARCH_MIN_SCORE` (default `0.2`) and sorted by relevance. Collecting per
  query instead let one badly planned query fill the whole citation list — a
  search for "RSC production limitations" returned the Royal Shakespeare
  Company, and those hits outranked react.dev.
- **The planner is told to spell acronyms out.** Ambiguous short names were the
  root cause of that noise, so the planning prompt now requires self-contained
  queries ("React Server Components", not "RSC").
- **Search degrades gracefully.** Without `TAVILY_API_KEY` the pipeline still
  writes a report, it just cannot cite sources — the prompt switches to
  forbidding citations instead of inventing them.
- **SSE clients must close on terminal events.** `EventSource` reconnects on its
  own; the stream client closes on `done`/`error` to avoid replaying a finished
  task forever. The page keeps polling as a fallback if the stream breaks.
- **The container runs migrations before it listens.** `node dist/migrate.js &&
node dist/index.js`; the migrator reads the committed `drizzle/` folder, so a
  deployed schema is always reproducible from files in the repo.
- **`minimumReleaseAge` is pinned in `pnpm-workspace.yaml`.** pnpm 12 refuses
  packages published within that window; relying on each machine's global pnpm
  config instead would make Docker and CI builds fail for reasons nobody can see
  locally.
- **Request ids flow through everything.** Fastify reuses an inbound
  `x-request-id` or mints one, logs it on every line and echoes it back, so one
  request is greppable from nginx to the model call.
- **Metrics are internal by default.** Without `METRICS_TOKEN` the endpoint
  answers 404 rather than exposing task counts; a scraper sends a bearer token.
  The status distribution is read from Postgres at scrape time (survives
  restarts), while counters and gauges are in-process.
- **Shutdown order matters.** SIGTERM → refuse new work (503) → end SSE streams
  explicitly → `app.close()` → wait out `SHUTDOWN_GRACE_MS` → abort whatever is
  left → close the pool. Hijacked SSE responses are invisible to `app.close()`,
  so without the explicit close the process would wait on a client that never
  leaves. Aborted tasks stay `running` in the database and the next boot marks
  them failed, which is why that recovery path exists.
- **The SSE response is flushed with `: connected` before anything else.**
  `writeHead` alone does not flush, so `EventSource` would sit in "connecting"
  until the first heartbeat 15 seconds later.
- **The request serializer redacts `?token=`.** The SSE endpoint needs the token
  in the query string (EventSource cannot set headers), so the logger rewrites it
  to `token=redacted`. Note this has to live inside the logger options: Fastify
  only merges the top-level `serializers` shortcut when it builds the logger
  itself, so passing an explicit logger object silently bypassed it at first.
- **nginx disables proxying buffering on `/api/`.** Without it the SSE stream is
  buffered and the report appears all at once at the end.
- **`web/src/routeTree.gen.ts` is committed on purpose.** `tsc` needs it, so a
  fresh clone can run `pnpm check` in CI without a dev server first.

## Environment

`server/.env` (see `server/.env.example`):

| Variable           | Required | Notes                                                            |
| ------------------ | -------- | ---------------------------------------------------------------- |
| `DATABASE_URL`     | yes      | postgres connection string                                       |
| `DEEPSEEK_API_KEY` | yes\*    | server fails fast at boot without it (\*unless `DEMO_MODE=true`) |
| `DEMO_MODE`        | no       | `true` wires deterministic demo LLM + search when keys are unset |
| `DEEPSEEK_MODEL`   | no       | `deepseek-chat` (default) or `deepseek-reasoner`                 |
| `TAVILY_API_KEY`   | no       | without it, reports have no sources (unless `DEMO_MODE=true`)    |
| `TAVILY_BASE_URL`  | no       | override for stubs/proxies                                       |
| `WEB_ORIGIN`       | no       | CORS origin, defaults to `http://localhost:5173`                 |

## Frontend structure

```
web/src/
  routes/                 file-based routes, thin wrappers only
    index.tsx             `/` redirects to /research or /login
    demo.tsx              `/demo` client-side offline demo wrapper
    _auth/                login, register
    research/route.tsx    two-pane shell: sidebar + detail outlet
    research/$taskId.tsx  detail pane
  features/research/      api, queries, stream client, hook, components
  features/demo/          curated offline scenarios + router-agnostic demo page
  features/auth/          api, session query, auth pages
  components/ui/          Base UI primitives (button, card, dialog, input, label)
  lib/                    http (ky + ApiError), auth (token), providers, queryClient
```

Pages never import router APIs: the layout resolves the active task and passes
callbacks down, which keeps every component renderable in a test without a
router. The generated template demos (marketing pages, dashboard/users/settings
examples) were removed — the repo only contains the research app now.

## Tests & evaluation

`pnpm test` runs vitest in both packages. Server tests use a **separate
`research_agent_test` database** created and migrated by `test/global-setup.ts`,
so they never touch development data.

`pnpm eval` runs 15 deterministic pipeline cases (`server/src/eval/`) with no
database or external network access, checking three invariants and exiting
non-zero on any regression:

- **query planning** — acronym expansion (`RSC` → `React Server Components`),
  Markdown code-fence stripping, deduplication, `1..3` count bounds, and
  fallback to the raw question on malformed planner output
- **retrieval ranking** — `SEARCH_MIN_SCORE` filtering, canonical URL
  deduplication keeping max score, and ranking authoritative technical hits
  ahead of homonym noise
- **citation grounding** — `[n]` range validation against `sources.length`, the
  zero-source no-citation rule, and identical extraction across arbitrary SSE
  token chunk splits (ignoring code spans and `[n](url)` links)

### Experiment 01 — Does the cited evidence support the claim?

Run `pnpm eval:evidence` from the repo root after installing dependencies. This
experiment needs no database, API keys or network. For the full inputs, labels,
rationales, predictions and metrics, run
`pnpm eval:evidence --json > evidence-v1.json`.

[The fixed dataset](server/src/eval/evidence/dataset.ts) contains 36 synthetic
examples and 9 based on code excerpts from commit `ccdbb8a`. Each of 15 topics
has three claims. Judge only the cited passages, even when another passage
contains the answer. A claim is **supported** when all parts follow from the
evidence, **contradicted** when any part conflicts with it, and **insufficient**
otherwise. The three labels have 15 examples each.

All 45 examples must pass `analyzeCitations` with at least one valid citation.
The first control accepts every such claim. The second accepts only a literal
sentence match after splitting the cited text on `。` and trimming whitespace.
It assigns insufficient evidence to everything else. Neither control calls a
model. These results measure the rules on this challenge set, not factual
accuracy of generated reports.

| Control          | Correct verdict | Supported recall | Contradiction recall | False supports among negatives |
| ---------------- | --------------: | ---------------: | -------------------: | -----------------------------: |
| `citation-only`  |           15/45 |            15/15 |                 0/15 |                          30/30 |
| `exact-sentence` |           21/45 |             6/15 |                 0/15 |                           0/30 |

For example, `cost-a` reverses a 30% increase. Both controls miss the
contradiction. In `comparison-a` and `comparison-b`, the same comparison changes
from insufficient to supported when a second citation supplies the denominator.

To compare a new verifier, call `evaluate(evidenceCases, verify)` in
[the evaluation CLI](server/src/eval/evidence/cli.ts). The callback receives
only the claim and cited passages. Return a label or a promise for one.
Rows are gold labels and columns are predictions. Undefined ratios are
`null` in JSON and `n/a` in the console. Invalid fixtures and verifier
errors fail the run. A low score is a measurement, not a CLI failure.
Keep v1 fixed for comparisons and version any revised dataset separately.

### Experiment 02 — Flash verification and independent critique

`pnpm eval:evidence` and CI stay offline. To opt into a **paid** run, put
`DEEPSEEK_API_KEY` in `server/.env` or export it locally. Use a new run name for
an independent trial. Reusing a name resumes the saved requests.

```bash
pnpm eval:evidence --live --run trial-01
pnpm eval:evidence --replay trial-01 --json > trial-01.json
```

The comparison pins `deepseek-flash` regardless of the app's model setting,
disables thinking, uses temperature 0 and allows at most 256 output tokens
per call. Each case sends the claim and cited passages to a direct judge,
then to a separate critic. A fresh judge sees the original input and the
critic's challenge. Neither role sees the direct answer. No labels, rationales
or uncited passages are sent. All roles use the same model. One complete
run uses 45 direct calls and 90 calls for critique plus review.

Successful requests are saved under `server/.evidence-runs/<name>/` without
headers. Use one process per name. `--replay` reads local records only, needs
no key and fails on missing or mismatched inputs. `--live` stops on errors
without automatic retries. Resuming can incur charges for unsaved calls.
JSON includes per-call verdicts or challenges, token counts, time, and
estimated CNY at [both list rates](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/).
The sequential runner checks an estimated CNY 0.50 budget before each new
request using peak rates and a conservative token allowance. The estimate
covers recorded responses and cannot enforce a provider billing limit.

The score uses the returned label even if its explanation disagrees. Latency
percentiles use the sum of request durations per claim, including both stages
of review. A replay reports the original usage and latency.
On the original set, direct verification scored 40/45 and full review 41/45.
A post-hoc simulation suggested reviewing only initially supported claims
(43/45). We froze this policy before running the next set.

### Experiment 03 — Selective verification

[The second dataset](server/src/eval/evidence/dataset-v2.ts) has 45 independent
synthetic scenarios, one claim each, with 15 examples per verdict. No v1 claim
or passage is repeated. The routing rule, labels and input data were committed
in `e7c0229` before the first live call. The judge, critic and settings are
unchanged from Experiment 02.

| Flash strategy                        |           Correct | Contradictions detected | False supports | Calls |     Median / P95 | Est. CNY |
| ------------------------------------- | ----------------: | ----------------------: | -------------: | ----: | ---------------: | -------: |
| V2 · Direct                           |     40/45 (88.9%) |                   11/15 |           4/30 |    45 |   719 / 1,103 ms |  0.02732 |
| V3 · Critic then judge on every claim |     41/45 (91.1%) |                   14/15 |           1/30 |    90 | 1,442 / 1,791 ms |  0.05531 |
| V4 · Review only initial support      | **43/45 (95.6%)** |                   14/15 |       **0/30** |    83 | 1,021 / 2,435 ms |  0.05110 |

V4 accepted the direct verdict on 26 claims and sent 19 to the critic and
a fresh judge. That corrected four false supports and introduced one error.
Compared with V3, V4 used seven fewer calls and cost about 7.6% less, but
its slowest cases took longer because a reviewed claim needs three calls.
The two offline controls each scored 15/45. No supported claim was a literal
sentence match in this set.

**What went wrong?** In `v2-diff`, the initial judge marked the evidence
insufficient despite a net increase of 3 files instead of the claimed 9.
V4 skipped it. In `v2-retention`, review treated “ingestion” and “写入” as
different starting points. The frozen label treats them as equivalent.
That translation is debatable. We retained the original label. This is a
single small, balanced benchmark of evidence judgments. It cannot establish
accuracy on generated research reports or a universal advantage for V4.

#### Reproduce the comparison

```bash
# Offline controls only
pnpm eval:evidence --dataset evidence-v2

# Paid, Flash only. Run the selective policy first.
pnpm eval:evidence --dataset evidence-v2 --live --selective --run trial-02

# Paid. Reuse the same name to fill in the missing full-review controls.
pnpm eval:evidence --dataset evidence-v2 --live --run trial-02

# Offline export for the dashboard after the paired run
pnpm eval:evidence --dataset evidence-v2 --replay trial-02 --json > trial-02.json
```

The second stage reused all 83 successful requests and added 52. The combined
run used 135 unique calls, 22,826 input and 4,623 output tokens. Peak list
rates give an estimate of CNY 0.08264. Per-strategy costs overlap. Use
`comparison.usage` for the combined total. With only the first stage recorded,
add `--selective` to the replay command. Checkpoints are local and excluded
from Git and Docker.

### Evaluation dashboard

The dashboard at `/evaluation` bundles [the original results](web/src/features/evaluation/flash-v1.json)
and [the new results](web/src/features/evaluation/flash-v2.json). It reconstructs
V4 from the shared V2 and V3 responses, without storing duplicate calls.
Select **V2 → V4** or **V2 → V3** to see which judgments changed. **导入结果**
reads a full paired JSON export for either dataset in browser memory. Reload
to restore the bundled results. CSV export supports all rows or the current
filter. The page never reads the private checkpoint directory.

## Known gaps

- execution is in-process: a crash loses in-flight work (startup recovery only
  marks stale rows as failed, it does not resume them)
- no refresh tokens, no logout invalidation (the JWT stays valid until it expires)
- no rate limiting, so a logged-in user can burn the model quota freely
- single replica only: migrations on start and in-process task execution both
  assume one instance
- metrics are pull-based JSON, not a Prometheus scrape format
