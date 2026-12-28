# Plugin Research: two DSH Agent-Team plugins

**Researcher:** `plugin-researcher` (delegated by `lead`)
**Date:** 2026-12-27
**Status:** research only. Nothing was installed, modified, or built.

---

## Method and scope

Both repositories were shallow-cloned to a scratch directory and read as source.
All findings below are from **reading source code and the repos' own docs**. Neither
plugin was installed or executed, so every claim is a *static* claim about code, not an
observed runtime behaviour.

Scratch clones (verification copies, disposable):

| Target | Repo | Branch | Local path |
| --- | --- | --- | --- |
| 1 | `NanmiCoder/dsh-agent-teams` | `main` | `%TEMP%\dsh-research\agent-teams` |
| 2 | `Contexera/dsh-agent-team` | `master` | `%TEMP%\dsh-research\agent-team` |

Repo metadata verified via `gh api`:

- `NanmiCoder/dsh-agent-teams` — 3,481 stars, default branch `main`, last push
  `2026-12-22T14:22:01Z`, description *"DeepSeek Harness 的 Agent Teams 多智能体协作插件"*.
- `Contexera/dsh-agent-team` — 150 stars, default branch `master`, last push
  `2026-12-20T01:45:22Z`, description *"dsh-agent-team: Agent Teams for DeepSeek Harness…"*.

**Citation convention.** Paths are repo-relative. Line ranges are from the cloned
revisions above. Where I could not verify something, it is marked
**[NOT VERIFIED]** in place rather than guessed.

**Deliberate omission.** I did not read Target 2's `ledger.ts` end to end (10,696 lines).
I read the regions that carry the mechanisms asked about, plus its test fixtures and docs.
Anything I did not read is not described.

---

# Target 1 — `@nanmicoder/dsh-agent-teams` ("Agent Teams")

## 1.1 The tool surface

The authoritative list is `src/tool-names.ts:2-14`. Note the split the file itself
documents: *"Stable business API names; exposure changes never rename these operations."*

```ts
// src/tool-names.ts:2-12
export const TEAM_TOOL_NAMES = [
  'agent_teams_create', 'agent_teams_approve', 'agent_teams_edit_plan',
  'agent_teams_add_member', 'agent_teams_remove_member', 'agent_teams_create_task',
  'agent_teams_reassign_task', 'agent_teams_claim_task', 'agent_teams_update_task',
  'agent_teams_amend_task',
  'agent_teams_send_message', 'agent_teams_status', 'agent_teams_resume', 'agent_teams_delete',
] as const

export const MEMBER_TOOL_NAMES: readonly string[] = [
  'agent_teams_claim_task', 'agent_teams_update_task', 'agent_teams_send_message', 'agent_teams_status',
]

export const CAPTAIN_TOOL_NAMES = TEAM_TOOL_NAMES.filter(name => !MEMBER_TOOL_NAMES.includes(name))
```

So: **14 captain-visible tools, 4 of which are the member subset.** A member is denied
all ten captain-only names by construction (`CAPTAIN_TOOL_NAMES` is a derived constant,
not a hand-maintained list) — see §1.6.

### Verified per-tool contract

Parameter names below are as declared in the tool schemas in `src/tools.ts`; the
description strings were read in full.

| Tool | Key parameters (from schema) | What it does |
| --- | --- | --- |
| `agent_teams_create` | `approval: 'required' \| 'automatic'`, `plan: { members, tasks }`, `profile`, `description` | Creates a team. `approval: 'required'` **stages** the plan — members unspawned, tasks unclaimed. `automatic` is the legacy immediate path. |
| `agent_teams_approve` | `team_id` | Approves and starts a staged plan. |
| `agent_teams_edit_plan` | `operations: array` (atomic, ordered batch) | Atomically revises a plan. Staged: edits tasks/roster without starting work. Running: **only** `update_task`, and only for never-started pending tasks with no prior attempt. |
| `agent_teams_add_member` | `name`, `provider`, `model`, `reasoningEffort`, `executionPrompt`, `tool_policy` | Adds a roster row. While staged, no model is called and no child is spawned. |
| `agent_teams_remove_member` | `member_name` | Revokes current attempts, returns unfinished owned tasks to the shared pending pool, interrupts the live turn, marks removed. |
| `agent_teams_create_task` | `subject`, `description`, `kind`, `assignee`, `dependencies[]`, `reviewedTaskId`, `objective`, `acceptance`, `inScope`, `outOfScope`, `verify` | Creates a task. `kind` enum: `work \| requirements \| implementation \| verification \| review \| repair \| integration`. |
| `agent_teams_reassign_task` | `task_id`, `assignee` (`"captain"` allowed) | Atomically retry/reassign/take-over one ready task. Old attempt revoked **before** the member is interrupted. |
| `agent_teams_claim_task` | `task_id` (legacy `assignee` tolerated and blank-stripped) | Members claim their own ready task, or read back their existing `attempt_id`. Does **not** dispatch work. |
| `agent_teams_update_task` | `task_id`, `attempt_id`, `status`, `output`, `verdict`, `findings[]`, `changedPaths[]`, `acceptanceResults[]`, `commandsRun[]`, `evidence_note` | Status/output update. `attempt_id` is mandatory for members. |
| `agent_teams_amend_task` | `task_id`, `fields[]`, `reason`, replacement `objective`/`acceptance`/`verify`/`inScope`/`outOfScope` | Captain-only contract amendment for one non-terminal quality task, with a revisions ledger. |
| `agent_teams_send_message` | `to`, `message`, `source_task_id`, `source_attempt_id` | Direct member↔member or member→captain. No captain relay. |
| `agent_teams_status` | — | Team snapshot: members with live activity, tasks with status/assignee/dependencies/output. Captains see every mailbox; members see only their own. |
| `agent_teams_resume` | `reason` (non-empty) | Resumes a paused or halted team. |
| `agent_teams_delete` | — | Ends and archives a team, moving tasks and mailboxes out of active state. |

### The `kind` taxonomy is the real contract surface

`kind` is not cosmetic. From `src/tools.ts:1606`:

> *"Explicit task kind. Omission means work with no quality gates, even if the subject
> says implementation/review. Quality kinds require a contract."*

That is a deliberate anti-pattern defence: a model that writes
`"subject": "Review the implementation"` gets **no** gate, because a subject string is
not a contract. Only an explicit `kind` + structured fields create one. Seven kinds:
`work`, `requirements`, `implementation`, `verification`, `review`, `repair`,
`integration` (`src/quality-gates.ts:34`, `:38`).

## 1.2 The plan / approve gate

### What state it holds

The team record carries an explicit two-value phase plus a review sub-state —
`src/types.ts:424-433`:

```ts
phase?: 'staged' | 'running'
/**
 * Human-facing review sub-state while `phase` is `staged`. Missing staged
 * ...
 */
/** Timestamp written only after a staged plan is explicitly approved. */
approvedAt?: number
```

`planReviewState` is the sub-state, with values `'awaiting_review' | 'awaiting_feedback'`
(observed in `src/client/activity-monitor.ts:124` and set at
`src/tools.ts:1166-1167`). On creation with `approval: 'required'`:

```ts
// src/tools.ts:1128, 1166-1167
const staged = args.approval === 'required'
...
...staged
  ? { phase: 'staged' as const, planReviewState: 'awaiting_review' as const }
  : ...
```

### Nothing spawns while staged

Three independent enforcement points, all checking `phase === 'staged'`:

1. **The scheduler refuses to dispatch.** `src/scheduler.ts:326, :340, :377, :517` —
   every dispatch path returns early when `fresh.phase === 'staged'`.
2. **Member mutation is refused.** `src/runtime-control.ts:406-407`:
   *"staged teams should edit models via the staged plan route"*; `:898`:
   *"cannot message members while team is still staged"*; `:182`: *"staged teams cannot
   be paused"*; `:566`: *"staged teams must be approved rather than resumed"*.
3. **Runtime suspension treats staged as not-running.** `src/state.ts:167` and
   `src/client/activity-model.ts:172` both short-circuit on `phase === 'staged'`.

### How approval is signalled

Two entry points, and the file explicitly says they converge on one runtime:

- **Tool path:** `agent_teams_approve` (`src/tools.ts:1397-1424`).
- **Web path:** the `/plugins/dsh-agent-teams/plan` route, `action === 'approve'`
  (`src/index.ts:385-401`), which calls the *same* `agentTeamsRuntime.approveStagedTeam`.

The gate itself, `src/tools.ts:935-974`:

```ts
const approveStagedTeam = async (captain, teamId, signal) => {
  ...
  const approved = await withTeamLock(teamLockKey(stateRoot, teamId), async () => {
    const fresh = await requireFreshCaptainTeam(ctx, stateRoot, teamId, captain.id)
    requireStagedTeam(fresh)                       // ← must still be staged
    fresh.members = fresh.members.filter(m => m.status !== 'removed')
    validateStagedGraph(fresh, true)               // ← requireRunnable = true
    ... resolve + validate every member's LLM selection ...
    const approvedAt = Date.now()
    fresh.phase = 'running'
    delete fresh.planReviewState
    fresh.approvedAt = approvedAt
    fresh.runtimeControl = initialRunningRuntimeControl(approvedAt)
    await writeTeam(stateRoot, fresh)
    return { teamId: fresh.id, members: fresh.members.length, tasks: fresh.tasks.length }
  })
  try {
    await scheduler.kickTeam(...)
  } catch (error) {
    // Approval is already durably committed. A transient wake-up failure is
    // recoverable ... and must not make the UI report that an already-running
    // team failed to approve.
    ctx.logger.warn(...)
  }
  return approved
}
```

Three design decisions worth noting:

1. **Approval is a committed write, and the wake-up is best-effort.** The comment at
   `:968-971` states the ordering explicitly: durability first, dispatch second, and a
   dispatch failure must not be surfaced as an approval failure. This is the correct
   failure taxonomy — it prevents the classic "I approved it twice" retry loop.
2. **`requireStagedTeam` is the guard** (`src/tools.ts:330-335`): it refuses when the
   team is already running *or* halted, so approval is idempotent-by-refusal rather than
   silently re-running.
3. **`validateStagedGraph(fresh, true)`** with `requireRunnable = true`
   (`src/tools.ts:428-431`) is the *only* place the graph is required to be runnable:
   *"add at least one member before approving the plan"* / *"add at least one task"*.
   While merely staged, an empty graph is legal — you can draft incrementally.

### What happens on rejection

There are **two** distinct rejection semantics, and they are not the same path.

**(a) "Return to chat and revise"** → `continueStagedPlanning`
(`src/tools.ts:976-1014`):

```ts
fresh.planReviewState = 'awaiting_feedback'
await writeTeam(stateRoot, fresh)
...
captain.cancel({ kind: 'user' }, { keepInbox: true })
captain.followup(createUserMessage({ content: [{ type: 'text', text: stagedPlanFeedbackContext(...) }], ... }))
```

The plan is **kept**. The captain's in-flight turn is cancelled, and a follow-up user
turn is queued with injected context (`src/tools.ts:739-744`):

> *"The user selected 'Return to chat and revise' for the staged AgentTeams plan
> "{teamName}". The existing staged plan is still the only draft. Do not create a
> replacement team, approve it, spawn members, edit the plan, or start work in this turn.
> After the user answers, revise this same staged roster and DAG with one atomic
> agent_teams_edit_plan call…"*

**(b) "Discard"** → `discardStagedTeam` (`src/tools.ts:1016-1045`). The team directory is
archived (`archiveTeamDir`), the event `agent-teams/plan-discarded` is appended
(`:1022-1024`), and a different injected context is delivered
(`src/tools.ts:729-733`):

> *"The user discarded the staged AgentTeams plan "{teamName}"… Do not call
> agent_teams_create, agent_teams_approve, or recreate a replacement team merely because
> the old team is no longer active."*

The **injected-context pattern** is the load-bearing part, and the code comments say so:

- `:1030-1032` — *"Preserve this control fact for the next genuine user turn, then abort
  the still-running Captain turn. Without both operations a late model step can observe
  the missing active team and incorrectly create it again."*
- `:991-993` — *"End any planning turn that is still producing tool calls. A plugin
  follow-up submitted after cancellation is queued as the next turn by the Harness Agent
  contract, so it cannot race ahead and recreate the team."*
- `:1000-1011` — if delivery fails, the durable `awaiting_feedback` flag is **rolled back**
  to `awaiting_review`, so the UI never sits in a false waiting state.

Also note the fail-closed rollback on the approve path's sibling: `requireStagedTeam`
inside the rollback closure (`:1005`) means a team that was approved concurrently during
the failure window is not clobbered.

### The staging gate is a *tool* gate, not just a UI gate

`agent_teams_approve`'s own description (`src/tools.ts:1398`) is a behavioural rule, not
documentation:

> *"Call this only in response to an explicit user approval in a new user turn; never call
> it during the turn that created or edited the plan. The Web Approve & Run button uses
> the same runtime directly."*

And the system prompt tells the captain to end its turn rather than self-approve
(`src/index.ts:190-193`). This is a *prompt-level* gate reinforced by an injected-context
gate — the plugin cannot technically prevent a model from calling approve, so it makes
the *legitimate* path the path of least resistance and injects a correction afterwards.

## 1.3 Attempt fencing

### The exact fields

Two fields, with different jobs, on the task record (`src/types.ts`; validated at
`src/state.ts:1169-1172`):

| Field | Type | Role |
| --- | --- | --- |
| `attempt` | integer ≥ 0 | Monotonic generation counter. `task.attempt = (task.attempt ?? 0) + 1` (`src/state.ts:346`). |
| `attemptId` | string (UUID) | Per-generation capability token. `randomUUID()` (`src/state.ts:333`). |
| `handoffId` | string (UUID) | **Separate** generation serialising async quiescence (`src/state.ts:372`). |

The comment at `src/state.ts:350-353` explains why there are two:

> *"Revoke the current worker immediately. Clearing its capability makes old updates
> stale; a separate handoff generation serializes async quiescence."*

That is the key insight: **`attemptId` answers "may this update be applied?", while
`handoffId` answers "is the old worker actually gone yet?"** Conflating them would mean
either rejecting a legitimate late write or accepting a write from a worker that is
provably still running.

### Activation and revocation

```ts
// src/state.ts:331-348
/** Activate the task's current generation for one owner and return its capability id. */
export function activateTaskAttempt(task: TeamTask, assignee: string): string {
  const attemptId = randomUUID()
  task.status = 'claimed'
  task.assignee = assignee
  task.attemptId = attemptId
  task.handoffId = undefined
  task.reassigning = false
  clearAttemptResult(task)          // ← wipes output/verdict/findings/changedPaths/…
  task.updatedAt = Date.now()
  return attemptId
}

/** Start a fresh task generation for one owner. */
export function beginTaskAttempt(task: TeamTask, assignee: string): string {
  task.attempt = (task.attempt ?? 0) + 1
  return activateTaskAttempt(task, assignee)
}

// src/state.ts:365-378
export function invalidateTaskAttempt(task, nextAssignee?, reassigning = false): void {
  task.attemptId = undefined        // ← old token is now unmatchable
  delete task.handoffProgress
  task.handoffId = randomUUID()     // ← new quiescence generation
  task.status = 'pending'
  task.assignee = nextAssignee
  task.reassigning = reassigning
  clearAttemptResult(task)
  task.updatedAt = Date.now()
}
```

`clearAttemptResult` (`src/state.ts:322-329`) is deliberate and its doc comment states the
rule: *"Execution results belong to one attempt; a retry must produce its own evidence."*
It clears `output`, `verdict`, `findings`, `changedPaths`, `acceptanceResults`,
`commandsRun`. **Evidence is not inherited across attempts.** A retry cannot launder a
previous attempt's passing verdict.

### How a stale update is detected and rejected

The detection is a **capability comparison**, not a version comparison: the member's
`attempt_id` must equal the task's *current* `attemptId`, which `invalidateTaskAttempt`
sets to `undefined` the moment ownership changes. An `undefined` field matches no string,
so every in-flight update from the revoked owner fails.

The contract is stated in the tool descriptions:

- `agent_teams_claim_task` (`src/tools.ts:1893`): *"The returned attempt_id is required for
  updates and becomes stale after retry/reassignment."*
- `agent_teams_update_task` (`src/tools.ts:2002`): *"Members must supply the current
  attempt_id returned by claim_task; stale attempts are rejected after
  takeover/reassignment."*
- `agent_teams_reassign_task` (`src/tools.ts:1751`): *"The old attempt is revoked before
  its member is interrupted, so late updates cannot overwrite the new owner."*

**The ordering is the actual fence.** Reassign revokes *then* interrupts, so there is no
window in which the old owner holds a live token. This is correct: revoking first is safe
(a rejected write is recoverable), interrupting first is not (a write could land between
interrupt and revoke).

The scheduler's member prompt repeats it as an instruction
(`src/scheduler.ts:279`):

> *"Include attempt_id=${ticket.attemptId} in every agent_teams_update_task call. If it is
> rejected as stale, stop work because the task was reassigned. … Include attempt_id on
> every update."*

And the attempt is echoed in the status snapshot (`src/tools.ts:2519-2520`) so a member can
reconcile.

**`[NOT VERIFIED]`** — I did not locate the exact rejection error string for a mismatched
`attempt_id` inside the `agent_teams_update_task` handler body; I verified the mechanism
(field clear, capability comparison, stated contract) but not the literal error text.

## 1.4 The monitor UI

### What it polls

The panel polls **disk truth** through one Host route, `/plugins/dsh-agent-teams/state`
(`src/index.ts:269-288`). It is an `exact` route wrapped by `authenticatedWebRoutes`
(`src/web-routes.ts:146-170`), which defaults `auth: 'required'` and fails **closed** —
`resolveRequestRejection` returns `503` when no auth gate is available
(`src/web-routes.ts:123-125`):

> *"Missing/disposing Connection is an assembly failure, never an invitation to expose
> workspace state or accept plan mutations."*

The handler derives roots from the workspace registry, then collects snapshots:

```ts
// src/index.ts:275-286
const roots = workspaceRegistry.list().map((workspace) => ({
  workspace: workspace.title,
  // The panel audits the same current bytes as agent_teams_status, so it
  // cannot advertise a passing gate over a changed revision (#161).
  workspacePath: workspace.path,
  stateRoot: join(workspace.path, resolved.stateDir),
}))
const snapshots = url.searchParams.get('archived') === '1'
  ? await collectArchivedTeamsActivity(ctx, roots, captainSessionId)
  : await collectTeamsActivity(ctx, roots, captainSessionId, url.searchParams.get('summary') === '1')
writeJsonWithEtag(req, res, JSON.stringify({ teams: snapshots }))
```

### The response is ETag-revalidated

`writeJsonWithEtag` (`src/web-routes.ts:96-107`) computes a SHA-256 of the body, emits
`cache-control: no-store` with a **weak** ETag, and answers `304` on `If-None-Match`.
`matchesEntityTagList` (`:80-93`) parses the full list form (handling a comma inside a
quoted tag, and weak/strong spellings). This is why 1 Hz polling is cheap: an idle panel
gets headers-only responses.

### The poll cadence is adaptive, not fixed

This is more sophisticated than the brief's "polls every 1s":

```ts
// src/client/activity-monitor.ts:289, :441
export const ACTIVITY_POLL_MS = 1000
...
const base = hot ? ACTIVITY_POLL_MS : ACTIVITY_PROBE_MS
```

```ts
// src/client/team-console-state.ts:13-21
export const CONSOLE_LIVE_URL = '/plugins/dsh-agent-teams/state?summary=1'
export const CONSOLE_ARCHIVE_URL = '/plugins/dsh-agent-teams/state?archived=1'
export const CONSOLE_ACTIVE_POLL_MS = 1000
export const CONSOLE_IDLE_POLL_MS = 5000
export const CONSOLE_ARCHIVE_POLL_MS = 30_000
```

Three cadences: **1 s active, 5 s idle, 30 s archived.** The console also uses
`?summary=1` to request a lighter payload (`src/index.ts:285`), and retains recent
successful snapshots across reconnects with a cap
(`src/client/activity-monitor.ts:158-164`, `MAX_RETAINED_SCOPES = 8`).

### Is it a DAG view?

**Yes — verified.** It is an interactive left-to-right DAG, not a table.

- `src/client/activity-model.ts:16-42` declares `CompactDagNode`, `CompactDagEdge`,
  `CompactDagLayout`, and the geometry constants (`COMPACT_DAG_NODE_WIDTH = 92`,
  `NODE_HEIGHT = 30`, `COLUMN_GAP = 26`, `ROW_GAP = 8`).
- `compactDagLayout()` (`:289-370`) assigns columns and routes edges between nodes,
  walking `task.dependencies` in both directions.
- `ActivityPanel.tsx:405-407` chooses node dimensions by mode
  (`workspace ? 232×106 : 92×30`) and calls `compactDagLayout`.
- Edges are real SVG paths with per-state styling: `.dagEdges path[data-edge-state='completed' |
  'running' | 'paused' | 'waiting']`, and `running` edges animate
  (`@keyframes dagDashFlow`, `src/client/ActivityPanel.module.css:1046-1090`).
- `:200-204` — when the graph has **no** real dependency edges, it falls back to a
  fill-width grid: *"Use a fill-width grid when the task graph has no real dependency edges."*

### What it shows per task

`ActivityTask` (`src/client/activity-monitor.ts:59-80`):

```ts
readonly status: string
readonly state: 'blocked' | 'open' | 'claimed' | 'running' | 'completed' | 'failed' | 'cancelled'
readonly assignee: string
readonly model?: string
readonly dependencies: readonly string[]
readonly depth: number
readonly kind?: string
readonly round?: number
readonly verdict?: string
/**
 * Server-side audit of this task's verdict against the current bytes. Set
 * when the recorded pass (or its generated work order) no longer describes
 * the workspace, so the panel cannot render a bare green verdict.
 */
readonly verdictStale?: string
readonly updatedAt?: number
```

Two things stand out:

1. **`state` is derived server-side**, not computed in the browser. `'blocked'` is a
   first-class visual state distinct from `'open'`, and `depth` is precomputed for layout.
2. **`verdictStale` is the load-bearing one.** The panel *cannot* render a green pass
   over bytes that have changed since the verdict. The comment says the invariant
   directly: *"so the panel cannot render a bare green verdict."* This is the UI
   half of the content-bound verdict mechanism (§1.5).

### What it shows per member

`ActivityMember` (`src/client/activity-monitor.ts:34-56`): `id`, `name`, `role`,
`provider`/`model`/`reasoningEffort`, `initialProvider`/`initialModel` (so a route change
is visible), `routeSource: 'fallback' | 'manual'`, `fallbackActive`, `status:
'idle' | 'working' | 'removed'`, `activity: 'working' | 'idle' | 'unknown'`,
`progress`, `done`, `total`, `currentTask`, `unread`, `lastError`, `spawnError`,
`telemetry`.

Note `activity` is a **three**-valued live signal (`'unknown'` when the live probe is
unavailable) kept separate from `status`, which is the durable record. A panel can
therefore distinguish "durable idle" from "I cannot tell", instead of lying.

### The surfaces

- `ActivityPanel.tsx` — the floater/panel (DAG + member grid + inspector).
- `MemberInspector.tsx` — per-member detail.
- `TeamConsole.tsx` + `TeamConsole.module.css` — the console page
  (`/plugins/dsh-agent-teams/state?summary=1`).
- `StagingPlanEditor.tsx` — the editable pre-run roster/DAG review, posting to
  `/plugins/dsh-agent-teams/plan` (`:18`), with 3-way conflict reapplication
  (`reapplyStagedMemberDraft`, `src/client/team-running.ts:292-296`) and a
  `plan.conflict.banner` locale string for the "captain updated the plan while you had
  unsaved edits" case (`src/client/locales.ts:712`).
- `AgentTeamsCard.tsx` + `agent-teams-card-definition.ts` — a conversation card that
  discovers its team from the tool result text (`:140-153`).

## 1.5 Quality gates

### Forcing `review` / `requirements` to produce `verdict=pass`

`evaluateQualityCompletion` (`src/quality-gates.ts:567-642`). The verdict rule for the two
judgment kinds is at `:583-596`:

```ts
const kind = taskKindOf(task)
if (kind === 'work') return { ok: true }

const verdict = update.verdict ?? task.verdict
const findings = update.findings ?? task.findings
if (kind === 'review' || kind === 'requirements') {
  if (nextStatus === 'completed') {
    if (verdict === undefined) return { ok: false, error: `${kind} cannot complete without verdict=pass` }
    if (verdict !== 'pass') return { ok: false, error: `${kind} with verdict=${verdict} cannot complete` }
    if (openHighFindings(findings).length > 0) {
      return { ok: false, error: `${kind} pass cannot leave unresolved high/blocker findings` }
    }
  }
  if (nextStatus === 'failed' && (verdict === 'needs_revision' || verdict === 'reject')) {
    if ((findings ?? []).length < 1) {
      return { ok: false, error: `${kind} ${verdict} requires at least one finding` }
    }
  }
  return { ok: true }
}
```

Four rules, and the shape matters:

1. **`completed` requires `verdict === 'pass'`.** `undefined` and non-`pass` are both
   refused, with distinct messages.
2. **A `pass` may not carry unresolved high/blocker findings.** So the verdict and the
   findings cannot contradict each other. `openHighFindings` (`:543`) filters
   `resolved !== true`.
3. **`failed` with `needs_revision`/`reject` requires ≥1 finding.** A gate cannot fail
   without saying what is wrong.
4. **The tool description states the same rule for the model**
   (`src/tools.ts:2016`): *"Required for completing requirements/review. needs_revision
   and reject must fail the task."*

The implementation/repair/verification/integration branch (`:599-640`) is a separate,
equally strict contract:

```ts
const commands = update.commandsRun ?? task.commandsRun
if (commands?.some((item) => item.status === 'failed') === true) {
  if (nextStatus === 'completed') {
    return { ok: false, error: 'verify failure must fail the task', requiredStatus: 'failed' }
  }
}
if (nextStatus !== 'completed') return { ok: true }
const acceptanceResults = update.acceptanceResults ?? task.acceptanceResults
if (acceptanceResults === undefined || !acceptanceCovered(task.acceptance, acceptanceResults)) {
  return { ok: false, error: `${kind} completion requires passed acceptanceResults for every acceptance item` }
}
if (commands === undefined || !verifyCovered(task.verify, commands)) {
  return { ok: false, error: `${kind} completion requires a passed commandsRun entry for every verify command` }
}
```

Coverage is *per contract item, matched by name* (`acceptanceCovered` `:549`,
`verifyCovered` `:560`): one `commandsRun` entry **per `verify` command**, one
`acceptanceResults` entry **per `acceptance` criterion**. A generic "tests pass" string
cannot satisfy a three-command contract.

Then scope enforcement for writers (`:614-639`):

```ts
for (const path of changed) {
  const classification = classifyChangedPath(path, task.inScope ?? [], task.outOfScope ?? [])
  if (classification === 'out_of_scope'
    && (task.outOfScope ?? []).some(p => pathMatchesScope(path, p))
    && (task.inScope ?? []).some(p => pathMatchesScope(path, p))) {
    return { ok: false, error: `${kind} cannot complete: ${path} is listed in inScope but also matches outOfScope`
      + ' — the two lists contradict each other; narrow one of them before resubmitting' }
  }
  if (classification !== 'in_scope') {
    return { ok: false, error: `${kind} cannot complete: ${path} is ${classification}` }
  }
}
```

**The error message is engineered.** The comment at `:621-625` explains why:

> *"outOfScope deliberately wins over inScope, so a path present in both is rejected as
> out_of_scope. Say so when both lists explicitly match (rather than when a
> default-excluded path like `.env` triggered out_of_scope): the bare verdict sends the
> member hunting for a scope violation that is really a contradictory contract."*

That is a plugin author who has watched a model burn turns on a misleading refusal and
fixed the *message*, not the rule.

### Independence of the reviewer

`reviewAssigneeError` (`src/quality-gates.ts:227-236`) — a reviewer may not be the owner of
the task it reviews:

```ts
return `review assignee "${assignee}" owns reviewed task "${reviewedTaskId}"; assign an independent reviewer`
```

And a review must name an `implementation` or `repair` target
(`validateCreateTask`, `:433-442`):

```ts
if (!nonemptyString(input.reviewedTaskId)) return { ok: false, error: 'review tasks require reviewedTaskId' }
const reviewed = team.tasks.find((item) => item.id === input.reviewedTaskId)
if (reviewed === undefined) return { ok: false, error: `reviewed task "${input.reviewedTaskId}" does not exist` }
const reviewedKind = taskKindOf(reviewed)
if (reviewedKind !== 'implementation' && reviewedKind !== 'repair') {
  return { ok: false, error: `reviewed task "${input.reviewedTaskId}" must be implementation or repair, got ${reviewedKind}` }
}
```

The system prompt reinforces it (`src/index.ts:196`): *"Never approve your own
implementation or ask for a deliberate failure."*

### The auto-repair loop

`planQualityFollowUp` (`src/quality-gates.ts:965-1085`). Trigger conditions (`:973-981`):

```ts
if (closed.status !== 'failed') return empty
if (kind === 'review' || kind === 'requirements') {
  if (closed.verdict === 'reject') return escalate(`${closed.id} returned verdict=reject; automatic repair is not a substitute for a human decision`)
  if (closed.verdict !== 'needs_revision') return empty
} else if (kind !== 'verification') {
  // Both quality gates share the findings → repair → re-check contract, so
  // a failed verification self-heals exactly like a failed review (#175B).
  return empty
}
```

Four escalations, each returning `{ escalated: true, status: 'escalated', reason }`
instead of fabricating work:

| Condition | Line | Reason string |
| --- | --- | --- |
| `verdict === 'reject'` | `:975` | *"automatic repair is not a substitute for a human decision"* |
| Round ceiling exceeded | `:987` | *"reached the {kind} round ceiling ({maxRounds}); the loop cannot open round {nextRound}"* |
| All findings cite default-excluded paths | `:1014` | *"every finding … cites only default-excluded paths …; the completion gate classifies those out_of_scope, so no honest repair contract exists — a human must decide"* |
| `maxRepairAttempts` reached | `:1020-1021` | *"{sourceId} already used {maxRepairAttempts} automatic repair attempts for these findings"* |

**The escalation conditions are the design.** Each one is a case where a naive
auto-repair would generate a task that cannot honestly be completed — i.e. it would
manufacture a deadlock or a gate-gaming opportunity. Defaults
(`src/quality-gates.ts:42-47`): `requirementsMinRounds`, `requirementsMaxRounds`,
`codeMaxRounds`, `maxRepairAttempts: 2`.

The generated repair is a real contract, not a note (`:1034-1082`):

```ts
const repair: PlannedFollowUpTask = {
  id: `repair-round-${nextRound}`,
  kind: 'repair',
  subject: `repair-round-${nextRound}`,
  description: generatedRepairDescription(closed, excluded),
  dependencies: repairDependencies,        // ← [sourceId]
  inScope: repairScope,
  outOfScope: withoutScopeConflicts(source?.outOfScope, repairScope),
  contractPaths: repairScope,
  ...
}
```

and it is followed by a **re-check** task whose `dependencies: [repair.id]` and
`reviewedTaskId: repair.id` (`:1065-1081`). So the loop is
`review(needs_revision) → repair → review(repair) → …`, and the downstream gate is rewired
to the new terminal task rather than left pointing at the failed one.

**`repairScopeFromFindings` is the subtlest piece** (`:689-707`, with the reasoning at
`:662-679`). The doc comment is worth quoting in full:

> *"`finding.file` records where the problem was OBSERVED, but the fix often targets a
> different file named in `requiredFix` (docs vs sample data, config vs code). Deriving
> the scope from both keeps the auto-generated repair contract satisfiable; deriving from
> `file` alone can produce a contract where the acceptance ("edit README.md") names a path
> the scope forbids, so no honest completion exists and the repair dead-locks."*

It also drops paths the completion gate refuses by default (`:672-679`):

> *"Absolute and otherwise illegal paths are dropped … and so are paths the completion gate
> refuses by default (`secrets/` segments, `.env*`, `.git`, `.dsh`, `id_rsa*` — issue #183).
> `classifyChangedPath` checks that default-exclusion set BEFORE inScope, so collecting such
> a path here would generate a contract that demands an edit the gate calls `out_of_scope`:
> no honest completion exists and the repair burns its rounds. **Contract generation and the
> completion gate must agree**; the exemption channel stays the user-configured…"*

That sentence — *"Contract generation and the completion gate must agree"* — is the single
most transferable principle in either repo.

### The `amend_task` escape hatch

`amendTaskContract` (`src/quality-gates.ts:779-860`). It exists because a *wrong contract*
is a real failure mode distinct from bad work:

- Captain-only; members cannot amend contracts (`src/tools.ts:2235`).
- Only for non-terminal quality tasks.
- **Rejected once a review/requirements task has passed judgment on this task** —
  `amendTaskContract` scans for `item.reviewedTaskId === task.id && item.verdict === 'pass'`
  (`:834-835`).
- Every amendment appends to a `revisions` ledger with previous values and the reason
  (`src/tools.ts:2235`, `:2308` reports `revision_count`).

The tool description names the exact situation it is for (`src/tools.ts:2235`):

> *"…when the original contract makes honest completion impossible (for example a verify
> command that cannot pass, or an inScope that forbids the file the objective names)."*

And the system prompt warns that *not* having this escape hatch causes deadlock or gaming
(`src/index.ts:196`).

### Guarding against a self-defeating gate contract

`looksLikeGateTestContract` (`src/quality-gates.ts:1959-1961`) with the pattern at `:217`:

```ts
const GATE_TEST_CONTRACT = /needs[_ ]revision|拒绝路径|verdict\s*=\s*needs_revision|cannot complete|不能完成|触发拒绝/iu
```

`sanitizeReviewObjective` (`:1963-1966`) and `sanitizeReviewAcceptance` (`:1968-1971`)
replace any objective/acceptance text that *looks like an instruction to fail the gate*
with the defaults. A model that writes a review contract saying "return
needs_revision" gets a neutral default instead. This is a **prompt-injection defence on the
contract surface**, in both English and Chinese.

## 1.6 Additional mechanisms worth noting

### (a) Mail is filtered by execution generation at *step admission*

`src/mailbox.ts` — the strongest mechanism I found in Target 1, and not in the brief.

Mail is **not** simply delivered. `installMailboxAdmission` (`:73-178`) hooks
`agent/pre-step` and, for each inbound message, checks `isCurrentMail` (`:11-19`):

```ts
export function isCurrentMail(team: TeamState, message: TeamMessage): boolean {
  if (message.discardedAt !== undefined) return false
  if (message.sourceAttemptId !== undefined && !team.tasks.some(task => task.id === message.sourceTaskId
    && task.attemptId === message.sourceAttemptId && task.assignee === message.from
    && (message.sourceTaskStatus === undefined || !['completed', 'failed', 'cancelled'].includes(task.status) || message.sourceTaskStatus === task.status))) return false
  if (message.attemptId === undefined) return true
  return team.tasks.some(task => task.id === message.taskId && task.attemptId === message.attemptId
    && task.assignee === message.to && (task.status === 'claimed' || task.status === 'in_progress'))
}
```

So a message addressed to `task-3 / attempt 2` is **dropped** if `task-3` has since moved to
attempt 3 or been reassigned. Stale-generation guidance never reaches a model.

Two further details:

- **Read receipts are issued only for mail actually admitted to a step.** The captain's
  prompt carries a receipt block (`mailboxPrompt`, `:54-56`) with
  `{teamId, recipient, ids}`; on the next `pre-step`, `parseReceipt` (`:59-70`) matches it
  and `acknowledgeMailbox` marks exactly those ids read (`:143`). A message the model never
  saw is not marked read. `:72` — *"Only messages actually admitted to this recipient's step
  become read."*
- **A turn whose sole trigger was obsolete mail is rejected** (`:171-176`), with a careful
  guard so it does not block a pending tool-result response inside an existing turn.
- **Failure containment is narrow and explicit.** A corrupt `team.json` degrades to plain
  pass-through rather than holding the host's step admission hostage (`:106-111`, `:146-153`),
  and in that case the mail is deliberately left **unacked**.

### (b) Tool policy: owner-declared, captain-unselectable

`src/tool-policies.ts`. The captain model may only *select* a policy by id; it can never
submit raw allow/deny lists (`:1-8`):

> *"The Captain model can therefore only choose an existing policy — it can never submit raw
> allow/deny lists or invent one at runtime."*

Invariants enforced in code:

- The captain-only deny list **always** applies and a policy cannot undo it —
  `resolveMemberToolFilter` (`:205-218`) unions `policy.deny + CAPTAIN_TOOL_NAMES + depthDeny`,
  and intersects `allow` against `deny` (`:216`), so *"a denied name can never be
  re-admitted."*
- Denying a member coordination tool is a **configuration error**, not a silent override
  (`normalizeToolPolicy`, `:106-111`).
- `allow: []` and empty deny lists are rejected (`:96-101`).
- `run_code` is reserved and cannot be named (`:34`, `:102-105`).
- **Null-prototype policy maps** (`:127`, `:184`) so `constructor`/`toString`/`__proto__`
  cannot resolve as policy ids. The comment: *"a policy id is data, so `constructor`,
  `toString`, or `__proto__` must never resolve through the object prototype."*
- A policy id the deployment no longer declares **fails loud** rather than spawning under a
  different filter (`memberSpawnRelaxableDeny`, `:166-171`).

### (c) `edit_plan` is one atomic ordered batch

`updatePlanBatch` (`src/tools.ts:827-924`). The schema says so (`:1276`): *"One atomic,
ordered batch. … If any operation is invalid, none of the edits are saved."* The system
prompt supplies the ordering rule (`src/index.ts:193`): *"edit downstream references before
removals."* Running teams allow **only** `update_task` and only for never-started pending
tasks (`:836-838`); `validateStagedGraph` runs before commit (`:911`).

### (d) Content-bound verdicts (the deepest mechanism in the repo)

The gate does not trust a recorded `pass` forever. `verdictAuditNotes`
(`src/quality-gates.ts:1471-1524`) re-audits every completed verdict against the current
workspace, and `verdictDrift` (`:1377-1427`) produces blockers such as:

- `:1381` — `"{target.id} was re-attempted after this verdict (attempt {item.reviewedAttempt} -> {target.attempt ?? 0})"`
- `:1385` — *"the workspace changed while this verdict was being formed ({drift}), so it does not bind a stable revision"*
- `:1396` — `"{path} appeared under the reviewed scope {pattern} after the verdict and was never reviewed"`
- `:1416` — *"was modified after this verdict closed (file mtime is later than the verdict)"*

`bindReviewToRevision` (`:1221-1235`) records the target's attempt and a digest of the
reviewed artifacts; `bindsRecordedRevision` (`:1530`) decides whether a verdict carries a
*complete* record. `canDeclareDelivery` (`:1659-1720`) then refuses delivery if a verdict
covers a revision that no longer exists and no later sound verdict covers it.

The convergence rule matters (`:1460-1470`): a superseded pass is a **warning**, not a
blocker — *"the normal shape of `pass → repair → new pass` and must converge instead of
warn[ing] forever."* And a pre-digest verdict is reported as an unauditable gap rather than
silently trusted (`:1497`).

`verdictScopePatterns` (`:1240-1267`) walks the *lineage* so a pre-planned review whose edge
predates a repair still covers the repair's files. The comment: *"A pre-planned review whose
edge … the source changed, otherwise a later edit to the repair's target would have [gone
unreviewed]."*

### (e) `attempt` is exposed as data, and `reassigning` as a state

The status snapshot returns `attempt`, `attempt_id`, and `reassigning`
(`src/tools.ts:2519-2521`), so a member or a panel can see a takeover in progress rather
than inferring it.

### (f) Blank-argument normalisation

`isEmptyInlinePlan` (`src/tools.ts:373-379`) and `legacyClaimAssignee` (`:350-353`) defend
against gateways that *materialise* optional parameters as blank values. The comment at
`:363-369` cites issue #234: a call that only passed `profile` arrives carrying
`plan: { members: [], tasks: [] }`, and a placeholder member whose every field is blank
counts as omitted. `normalizeBlankOptionalTaskFields` (`src/quality-gates.ts:1832`) does the
same on the durable side. This is unglamorous and it is exactly the kind of bug that makes a
plugin feel flaky.

---

# Target 2 — `@contexera/dsh-agent-team` ("Agent Team")

## 2.1 The ledger's structure

### Physical storage

A **private SQLite database**, not a JSONL file:

> *"The Team Host owns a private SQLite backend and `DomainFacility` for `agent_team` and
> `agent_team_subscriptions`, using `$DSH_HOME/storages/agent_team.sqlite`."*
> — `docs/development/storage-and-delivery.md:6`

> *"The medium starts fresh; an older `agent_team.json` is never read or migrated."*
> — `docs/architecture/workspace-session-storage.md:17`

The backend is a **vendored fork** of `dsh-storage-sqlite` under the bundle's own package
name (`packages/agent-team/src/vendor/storage-sqlite/`), because DSH Desktop generation
installers strip `@deepseek-ai/*` copies and no shipped host closure provides the upstream
package — a loader row naming it would block boot (GitHub issue #28)
(`docs/development/storage-and-delivery.md:10-14`).

The manager's singleton pointer lives in the same file but **outside** the operation ledger,
in a separate `agent_team_manager` domain
(`docs/architecture/workspace-session-storage.md:43`).

### The record shape

Each operation is an append-only, chain-linked record. The shape is visible in the repo's
own replayed fixtures (`packages/agent-team/tests/agent-team-attention.spec.ts:39`) and in
`operationBase` (`packages/agent-team/src/ledger.ts:10486`):

```json
{
  "sequence": 3,
  "operationId": "operation:9b80f06c-d220-454f-b89d-0897030a7669",
  "requestId": "add:member:agent-fe323dab-...",
  "occurredAt": "2026-10-12T11:38:19.894Z",
  "actor": { "kind": "human", "memberId": "member:human", "handle": "human" },
  "previousOperationId": "operation:5e6e01e1-3382-4a5e-aca3-af5bec36cad0",
  "kind": "team/member-added",
  "data": { "member": { "...": "..." }, "projectRefs": [] }
}
```

`operationBase` (`ledger.ts:10486`) builds the chain head:

```ts
actor: freezeActor(request.actor),
previousOperationId: this.state.ordered.at(-1)?.operationId ?? null
```

**Verified operation kinds** (from the `kind:` literals in `ledger.ts`): `team/initialized`,
`team/rules-version-adopted`, `team/project-created`, `team/project-updated`,
`team/project-owner-added`, `team/project-owner-removed`, `team/project-archived`,
`team/project-member-added`, `team/project-member-removed`, `team/member-added`,
`team/member-updated`, `team/member-suspended`, `team/member-resumed`,
`team/member-removed`, `team/member-archived`, `team/member-session-recycled`,
`team/member-workspace-joined`, `team/member-workspace-left`, `team/thread-started`,
`team/thread-replied`, `team/thread-promoted`, `team/thread-attention-changed`,
`team/thread-read`, `team/main-message-posted`, `team/main-stream-read`,
`team/main-attention-changed`, `team/claim-created`, `team/claim-done`,
`team/claim-released`, `team/task-changed`, `team/task-accountable-changed`,
`team/dm-sent`, `team/member-reminder-created|cancelled|raised|consumed`,
`team/subscription-created|updated|webhook-reset|baseline|events-accepted|event-published`,
`team/worker-started|settled|steer-admitted|steer-recorded`.

### Replay validates the chain

`validateRecord` (`ledger.ts:5645-5660`) is the integrity core:

```ts
private validateRecord(cursor: AgentTeamValidationCursor, key: AgentTeamOperationId, operation: AgentTeamOperation): AgentTeamOperation {
  const normalized = this.normalizeReplayRecord(cursor, operation)
  const sequence = cursor.processed.length + 1
  if (key !== normalized.operationId) throw new Error(`agent-team operation key '${key}' differs from record id '${normalized.operationId}'`)
  if (normalized.sequence !== sequence) throw new Error(`agent-team ledger expected sequence ${sequence}, found ${normalized.sequence}`)
  if (normalized.previousOperationId !== (cursor.processed.at(-1)?.[0] ?? null)) throw new Error(`agent-team operation ${sequence} has a broken previous-operation link`)
  if (cursor.operationIds.has(normalized.operationId)) throw new Error(`agent-team ledger repeats operation id '${normalized.operationId}'`)
  if (cursor.requestIds.has(normalized.requestId)) throw new Error(`agent-team ledger repeats request id '${normalized.requestId}'`)
  if (sequence === 1) this.assertInitializationRecord(normalized)
  else this.validateOperation(normalized, cursor.projection, cursor.refs)
  this.applyTo(cursor.projection, normalized)
  cursor.operationIds.add(normalized.operationId)
  cursor.requestIds.add(normalized.requestId)
  cursor.processed.push([key, operation])
  return normalized
}
```

Six invariants: key matches id, sequence is positional (not just monotonic — the error text
*"expected sequence 27968, found 27967" is a repeated sequence, not a gap"*, per
`docs/development/storage-and-delivery.md:21`), the previous-operation link is exact,
operation ids are unique, request ids are unique, and record 1 must be
`team/initialized` (`:10127`).

Two design notes from the docs (`docs/development/storage-and-delivery.md:20-27`):

- *"The Host replays and validates its durable ledger while it constructs it"* — replay is
  the **validation** pass, not a separate repair job.
- *"If replay throws, the Host row fails to activate."* A corrupt ledger is a **boot
  failure**, not a silent degradation. A companion `contexera-agent-team-invariant` service
  coalesces commits into one replay after the response's I/O turn and re-raises divergence.

### Derived state is never a second authority

`ledger.ts:783` — *"Derived read indexes; rebuilt by replay, never a second durable
authority."* Everything else (`byRequest`, `claimsByTask`, `threads`, …) is a projection.

### Idempotency is per-`requestId`, with collision detection

Every write carries a `requestId`. A replay of the same id with the same parameters returns
the original receipt; **a changed parameter under a reused id is refused as a collision**
(`ledger.ts:3702`, `:10231-10258`, and `manager-tools.ts:175` for the model-facing
contract). The tool description states the rule for the model:

> *"the same id with the same parameters answers with the original receipt instead of
> writing twice, while a changed parameter under a reused id is refused as a collision."*

## 2.2 "An agent cannot accept its own work"

### The exact condition

`ledger.ts:3744-3752`, inside `changeTask`:

```ts
if (request.action === 'accept') {
  // A Task handed to a plain member is verified by that member; everybody else still needs the
  // owner grant, and nobody who ever held a Claim may verify. The order keeps the two refusals distinct.
  if (this.heldTaskClaimFrom(this.state, task.taskRef, request.actor.memberId)) throw new Error(`An Agent who held any Claim cannot accept this Task (self_acceptance_forbidden) — ${recoveryFor('self_acceptance_forbidden').sentence({ taskRef: task.taskRef })}`)
  if (!this.isProjectOwnerFrom(this.state, task.projectRef, request.actor.memberId)
    && !(this.state.rulesVersion >= 3 && task.accountable === request.actor.memberId)) throw new Error(`Only a Project owner or the accountable can accept this Task (project_owner_required) — ${recoveryFor('project_owner_required').sentence({ projectRef: task.projectRef })}`)
}
```

And the predicate, `ledger.ts:8891-8893`:

```ts
private heldTaskClaimFrom(projection: Projection, taskRef: AgentTeamTaskRef, memberId: AgentTeamMemberId): boolean {
  return (projection.claimsByTask.get(taskRef) ?? []).some(claim => claim.owner === memberId)
}
```

**The exact condition, stated precisely:**

> An Agent may not accept a Task if it **ever held any Claim on that Task** — regardless of
> whether the Claim is still active, was released, or was completed. The check is
> `some(claim => claim.owner === memberId)` over **all** claims for the task, not just
> active ones.

The doc comment at `:8907-8910` states it as the invariant:

> *"Who may verify this Task as an Agent: a Project owner, or the accountable the Task was
> handed to, and **never anyone who ever held a Claim on it**."*

Note the deliberate ordering comment at `:3745-3746`: *"The order keeps the two refusals
distinct."* `self_acceptance_forbidden` is checked **before** `project_owner_required`, so
a member who both held a claim and lacks the owner grant gets told the more specific truth.

### Two secondary conditions

Acceptance is not only gated on identity:

- **A member may accept only an `in_review` Task** (`:3764-3766`):
  `accept_requires_in_review`. An Agent cannot accept its own in-progress work — only the
  Human can accept early (`:3759-3763`: *"a Human may also accept early while work is in
  progress, which then completes the still-active Claims inside the same atomic
  operation"*). Early acceptance with no active claims is refused (`:3771-3773`).
- **A reopen requires a valid accountable** (`:3754`):
  `accountable_target_invalid`.

### The escape hatch is explicit, and the recovery hint says so

`recovery-hints.ts:58`:

> *"An Agent who held any Claim on {taskRef} cannot accept it — if you are the accountable,
> use `team_task transfer` to give an uninvolved member responsibility for acceptance;
> otherwise ask the accountable or the Human in the Thread to arrange verification."*

So the refusal is not a dead end: the sanctioned path is **transfer accountability to an
uninvolved member**, which is a `team/task-accountable-changed` operation
(`ledger.ts:3726`). The mechanism is "an agent cannot accept its own work" plus a
documented, in-band way out — rather than a wall.

## 2.3 The optimistic-concurrency reply refusal

### What it compares

Every public Thread mutation carries a `baseRevision`. The gate is
`deferredThreadWrite` (`ledger.ts:9464-9469`):

```ts
private deferredThreadWrite(actorMemberId: AgentTeamMemberId, task: AgentTeamTask | undefined, thread: AgentTeamThread, baseRevision: number): AgentTeamUnreadRequired | AgentTeamStaleRevision | undefined {
  const unread = this.unreadFor(actorMemberId, thread.threadRef)
  if (unread.length > 0 && !this.visibleSurfaceExempts(actorMemberId, unread, thread.threadRef)) return this.unreadRequired(task, thread, unread)
  if (baseRevision !== thread.revision) return this.staleRevision(actorMemberId, task, thread, baseRevision)
  return undefined
}
```

Two gates, **in this order**:

1. **Unread gate first.** If the writer has unread facts, the write is deferred with
   `unread_required` — you may not write against a Thread you have not read.
2. **Then the revision gate.** `baseRevision !== thread.revision` → `stale_revision`.

The unread gate has a **fail-closed exemption** (`:9457-9462`, `:9477-9481`):

> *"The unread gate has a second chance before it refuses: when every unread fact is already
> on this Member's model-visible surface in full, the model has genuinely read the content,
> and refusing the write would buy nothing but a round-trip. That exemption writes no ledger
> state — no watermark advance, no marker consumed — it only declines to refuse this one
> write, so the durable 'has this been read' answer stays exactly what it was."*

and `:9472-9476`: *"Fail-closed in every direction: an absent probe, an empty answer, or one
fact the surface cannot show means the write is not exempt."*

### What it returns

`staleRevision` (`ledger.ts:9303-9310`):

```ts
return Object.freeze({ kind: 'stale_revision', ...(task === undefined ? {} : { taskRef: task.taskRef }), threadRef: thread.threadRef,
  expectedRevision, revision: thread.revision,
  ...(staleTokenKind === undefined ? {} : { staleTokenKind }),
  facts: this.factsAfter(actorMemberId, thread.threadRef, expectedRevision) })
```

The refusal carries **the increment the writer never saw**: `facts` is every fact committed
strictly after `expectedRevision` (`factsAfter`, `:9338-9346`), in the same shape as a Thread
read's facts, with `direct` resolved through the same marker lookup a read uses
(`:9329-9337`: *"so the two surfaces can never disagree about which facts were aimed at this
reader"*). The caller is handed what changed, not merely an error.

### The `staleTokenKind` refinement

`revisionRelationTo` (`ledger.ts:9322-9327`) classifies *why* the token is stale:

```ts
private revisionRelationTo(thread, expectedRevision): 'before-first-fact' | 'known-absent' | 'reached' {
  const facts = this.threadFactsFrom(this.state, thread.threadRef)
  const first = facts[0]?.sequence
  if (first === undefined || expectedRevision < first) return 'before-first-fact'
  return facts.some(fact => fact.sequence === expectedRevision) ? 'reached' : 'known-absent'
}
```

mapped at `:9305` to `staleTokenKind: 'unknown' | 'unrecognized' | undefined`. The doc
comment (`:9312-9321`) explains the value:

> *"`before-first-fact` is a token from before this Thread existed — the writer may simply
> have read it a moment too early. `known-absent` is a token this Thread's revisions skipped
> over: the writer copied it from another Thread or invented it, so the way out names that
> instead of pointing at facts that were never missed. `reached` means the revision really
> was a point this Thread passed, so the write is a plain race."*

`recovery-hints.ts:85-92` mirrors this with two distinct kinds, and the comment is explicit
that conflating them is a bug:

> *"Same refusal as `stale_revision` with a different cause: the token was never a revision
> this Thread reached. The race sentence would send the model hunting for a nonexistent
> insertion. A distinct kind keeps exact-kind lookup reachable."*

**This is the mechanism the brief calls "a reply written against a Thread that has moved on
is refused and handed back with what changed"** — and it is more precise than that: it is
refused with (a) the current revision, (b) the full missed increment, and (c) a
classification of whether the writer raced, read too early, or invented a token.

### The unread gate's sibling

`main_unread_required` (`ledger.ts:9229`) is the same shape for the Project Main stream:
`{ kind: 'main_unread_required', projectRef, unreadCount: unread.length, … }`.

## 2.4 What "durability across restart" means concretely

**Where state lives:**

| State | Location | Survives restart? |
| --- | --- | --- |
| Operations (the ledger) | `$DSH_HOME/storages/agent_team.sqlite`, domain `agent_team` | **Yes** — replayed on construction |
| Subscriptions | same file, domain `agent_team_subscriptions` | **Yes** (format v5; reads v1–v4) |
| Manager Session pointer | same file, domain `agent_team_manager`, singleton `pointer` row | **Yes** — `{sessionId, workspaceId, previousSessionIds?}` |
| Member private memory | `$DSH_HOME/agent-team/…` member memory dirs | **Yes** — filesystem |
| Manager private resources | `$DSH_HOME/agent-team/manager`: `memory.md`, `notes/`, `skills/` | **Yes** — and explicitly *"not ledger facts"* |
| Diagnostics | nowhere — *"derived at runtime, never persisted"* | No (by design) |

**What replay does on restart** (`ledger.ts:5600-5603`):

```ts
private replay(): void {
  const replayed = this.replayValidation(this.rawSortedRecords())
  this.validationCursor = replayed.cursor
  for (const operation of replayed.normalized) this.applyAndAdvanceProjectionVersion(operation)
}
```

Every projection index is rebuilt from the log. `docs/development/storage-and-delivery.md:18`:
*"Startup still loads and replays the full ledger."*

**What that buys, stated as guarantees:**

1. **Named Members keep memory across session end and restart.** A Member is a durable
   ledger record (`team/member-added`) *plus* a persisted Session plus a private memory
   directory. `docs/architecture/tools-and-preset.md:9`: Members get *"bounded private
   memory"*. `member-context.ts:215` injects
   `<team-member-private-memory>` as *"the complete replacement for this Team Member's
   private memory index"*.
2. **Archival is not deletion.** `manager-tools.ts:416`: *"`archive` hides the Member
   everywhere, releases its active Claims, clears its Attention, and keeps its private memory
   and Session log on disk — this version has no permanent-removal tool, and archived is the
   end state it offers."* The **absence** of a permanent-removal tool is a deliberate
   durability decision.
3. **A torn write cannot silently corrupt.** `commitOperation` (`ledger.ts:10489`) writes
   under the ledger's serialized queue (`enqueue`, `:10691`); replay rejects any record whose
   link is broken, so a partially-written tail is a **boot failure**, not a silent loss.
4. **Legacy migration is explicit and bounded.** `repairLegacy*` functions
   (`ledger.ts:10524-10671`) normalise older record shapes during replay
   (`normalizeReplayRecord`, `:5633-5636`) — so an old ledger still replays under its own
   rules, and `docs/architecture/workspace-session-storage.md:23` states the parallel rule
   for Sessions: *"Released V3 history is converted at read time … never rewritten on disk."*

**Caveat, stated by the repo itself** (`docs/architecture/workspace-session-storage.md:11`):

> *"cold Members cannot resume [from the ordinary Session list] because the ambient shipped
> preset registry declares no `team-member` definition; resume through the Team panel or
> restart with a healthy bundle."*

So durability of the *record* is total; durability of the *live agent* depends on the bundle
being loadable. And `manager-tools.ts:416` notes `recover` *"rebuilds a Member whose preset
composition was orphaned by a reload"*.

## 2.5 Preset structure

**Verified.** Two isolated presets, both mounted through
`@deepseek-ai/dsh-agent-preset`, with the registry isolated:

```yaml
# cordis.patch.yml:5-8, 18, 24-27
isolate:
  agentPresets: true
  # A registry instance private to this group: `isolate` above keeps it
  ...
  default: team-member
# The team-member preset as one declarative row: `config.plugins` is
- id: contexera-agent-team-preset-team-member
  config:
    id: team-member
```

- **`team-member`** — the sole Member composition, `cordis.patch.yml:24-27`.
  `docs/architecture/tools-and-preset.md:9`: *"`team-member` in `cordis.patch.yml` is the
  sole Member composition (isolated under `isolate: { agentPresets: true }`). It adds coding
  capabilities, Team tools/guidance, Workspace instructions, bounded private memory, and
  Workspace rules. **Ordinary Sessions never receive Team prompts, tools, or memory.**"*
- **`team-manager`** — `cordis.patch.yml:293-296`, a *separate* isolated coding surface for
  the Team manager Session, *"deliberately omitting Member context/time/memory/compaction
  adapter, Worker/rollover policy, and `extraToolGrants`"* (`tools-and-preset.md:39`).

### The single-source-of-truth rule for "which preset may a Member use"

`manager-tool-policy.ts:34-39`:

```ts
/**
 * The one preset a Member may compose. The Host's Member-creation guard and the
 * manager's model list both read this, so "which presets can a Member use" has
 * exactly one answer. The manager's own preset is deliberately absent from it:
 * ...
 */
export const MEMBER_SESSION_PRESET_ID = 'team-member'
```

Enforced at creation (`index.ts:1893-1894`):

```ts
if (request.presetId !== MEMBER_SESSION_PRESET_ID) {
  throw new Error(`only the '${MEMBER_SESSION_PRESET_ID}' preset can create an Agent Team Member`)
}
```

and `addMember` refuses anything else (`ledger.ts:3094-3096`:
*"member preset must not be empty"*). `manager-tools.ts:117` states the consequence for the
model: *"the manager's own preset is deliberately not member-selectable and never appears
here."*

**This is the same shape as our bundle's `allowedAgentPresets` closed enum, but enforced on
the server side rather than only surfaced as a schema enum.**

### Exact tool rosters, enforced twice

`docs/architecture/tools-and-preset.md:26-34` — `cordis.patch.yml` `only` lists
(`check:guardrails` + `shipping.spec.ts`) *and* `member-tool-policy.ts` /
`manager-tool-policy.ts` enforce exact per-preset subsets:

| preset | Team tools |
| --- | --- |
| `team-member` | `team_view`, `team_inbox`, `team_thread`, `team_message`, `team_task`, `team_attention`, `team_dm`, `team_subscription`, `team_reminder`, `team_switch_workspace`, `team_worker` (only while Host Worker switch is on) |
| `team-manager` | `team_overview`, `team_models`, `member_create`, `member_update`, `member_state`, `member_workspace`, `project_create`, `project_owner`, `project_update` |

> *"Explicit `only` lists prevent hidden tools from leaking into model schemas; unknown names
> fail fast."*

Members start **restricted to their preset baseline**, and `capabilities.tools.allow` can
only *narrow* it (`tools-and-preset.md:15`).

## 2.6 Additional mechanisms worth noting

### (a) Refusals are structured *and* carry a recovery sentence

`recovery-hints.ts` maps each refusal kind to a `sentence({...})` template. Examples:

- `self_acceptance_forbidden` (`:58`) → transfer accountability to an uninvolved member.
- `project_owner_required` (`:50`) → *"use `team_message post` to speak in the Project's
  Main stream, and mention an owner when the work needs one."*
- `stale_revision` (`:85`) and `stale_revision_token_unrecognized` (`:92`).

The error strings in `ledger.ts` all embed the hint: `` `… (${kind}) — ${recoveryFor(kind).sentence({...})}` ``
(`:3747`, `:3749`, `:3751`, `:3754`, `:3765`). **A refusal is a repaired turn, not a dead
end.** `recovery-hints.ts:114` even handles *wrong-parameter* errors:

> *"`${action}` does not accept `${parameter}` — drop it, or call `action: ${owner}` where it belongs."*

### (b) The `acceptance-context` reminder is budgeted and expires

`acceptance-context.ts:2` — *"Reminder a Member receives at an acceptance boundary: a read
that acknowledges an acceptance of work it owned, or the accept it committed itself."*
`:53`: *"This context is over the Team acceptance budget, so it will be compacted once the
Agent settles. Anything not written down by then is gone."*

**A context injection with a stated half-life.** The plugin tells the model the reminder is
temporary and that durable facts must be written before it is compacted — which converts a
prompt injection into a *deadline*, and gives the model a reason to act now.

### (c) `post-commit-delivery` — delivery failures do not roll back commits

`tests/post-commit-delivery.spec.ts` (576 lines) exists as a dedicated suite, and
`index.ts:4787` notes *"Deliveries accepted before the last shutdown are due now: the queue
is…"*. `index.ts:5097` — *"`eventCount` is what this run had accepted into the ledger, so it
is known [before delivery]"*. The split is explicit: **the ledger commit is authoritative;
notification delivery is a retryable side effect.**

This is the same ordering principle Target 1 uses for approval (`src/tools.ts:968-971`), and
it is the correct shape for both.

### (d) `requestId` idempotency as a first-class contract

Already covered in §2.1, but worth flagging as a *model-facing* contract: the manager tools
document it so the model can retry safely and so a model that *does* retry with changed
parameters is told it was a collision rather than silently writing twice
(`manager-tools.ts:175`, `:367`).

### (e) Guardrails test that asserts the isolation claim

`tests/check-guardrails.spec.ts:64` — `expect(result.output).toContain('1 isolated tool preset mount(s) verified')`,
and `:120-134` — *"catches Team tools mounted outside isolated team-member/team-manager
presets"* expecting `[cordis-preset-isolation]`. The preset-isolation claim is **tested**,
not just documented. `:148-152` also enforces doc-size limits
(`writeFile(..., 'x'.repeat(9000))` → expects `docs/architecture/tools-and-preset.md` to be
flagged), so the docs cannot silently grow unbounded.

### (f) `visibleSurfaceExempts` — the ledger asks the runtime what the model can see

`ledger.ts:9477-9481`: the exemption probe (`areFactsVisible`) is *"the Host's, because the
surface is runtime state the ledger never holds."* The ledger stays a pure function of the
log, and a runtime capability is injected at the boundary rather than stored. **The durable
authority never learns about transient UI state** — it only asks a question.

---

# Steal this

Each entry: mechanism → why it matters → how to implement **in our bundle**.

Our bundle (`teams-preset/`) is a **YAML preset bundle with no code**: `cordis.patch.yml`
(19 presets: `lead-orchestrator`, six team leads, twelve members), `package.json`,
`locale/{en,zh}.json`, `docs/`. Presets are `@deepseek-ai/dsh-agent-preset` rows with
`persona.prefix` text and a `tool-subagent` row whose `allowedAgentPresets` is a closed
enum. So "steal" splits into **(A) YAML-only, free** and **(B) needs a host-scope plugin
(code)**.

## Tier 1 — YAML-only, no new code

### S1. The "never self-approve" gate, expressed as an explicit contract refusal

**Mechanism.** Target 1 makes `review`/`requirements` unable to complete without
`verdict=pass`, and requires an *independent* reviewer (`reviewAssigneeError`,
`quality-gates.ts:227-236`). Target 2 forbids any agent that ever held a Claim from accepting
the task (`ledger.ts:3747`).

**Why it matters.** Our bundle's personas *ask* for independent verification
(`teams-preset/cordis.patch.yml:206`, `:344`, `:482`, `:620`, `:758` — *"A task is not
complete on your word… If the only evidence is your own summary, the task is not done"*), but
nothing in YAML makes self-verification *impossible*. A persona rule is advisory; a gate is
not. The gap is that the **task board itself has no verdict field**.

**Implementation.** Two options, in increasing cost:

- **(A) Free, today.** Add a *contract-refusal* paragraph to the master and lead personas
  that names the exact condition rather than the aspiration — mirror Target 2's wording:
  *"An agent that held any Claim on a task cannot be the one that accepts it. If you are the
  accountable, transfer the task to an uninvolved member or ask the Human to verify."*
  Plus a hard rule: *"Never write a review task whose acceptance says 'return needs_revision'
  or 'cannot complete' — a gate contract that asks to fail is replaced, not honoured."*
  This is the `looksLikeGateTestContract` defence (`quality-gates.ts:1959-1961`) expressed
  as a rule. Cost: **~15 lines of YAML, zero risk.**
- **(B) Code.** A host-scope plugin that adds `verdict` to the shared task record and
  refuses `team_task_update(status=completed)` for `kind=review` without `verdict=pass`.
  Cost: **medium** — needs a task-record extension point, which our bundle does not
  currently own.

### S2. Attempt fencing as a *named field in the brief*, not an aspiration

**Mechanism.** Target 1's `attempt` + `attemptId` pair, with `attemptId` cleared on
reassignment (`state.ts:331-348`, `:365-378`) and results explicitly **not** inherited
across attempts (`clearAttemptResult`, `:322-329`). Target 1 also keeps a separate
`handoffId` for quiescence (`:372`).

**Why it matters.** Our bundle already *tells* members to do this
(`cordis.patch.yml:208`, `:346`, `:484`, `:622`, `:760`: *"write a new attempt number into
the task details and treat any update carrying an older attempt as stale"*), but there is no
field, so it depends on a model writing prose into a task description and another model
honouring it. That is a coordination convention, not a fence.

**Implementation.** **(A) Free, partially.** Tighten the persona wording to name the exact
invariant and the exact stale condition, borrowing Target 1's precision: *"An update
carrying an attempt older than the task's current attempt is stale and must be dropped, not
merged. A retry never inherits the previous attempt's evidence — a passing verdict from
attempt 1 does not satisfy attempt 2."* This is strictly better than today and costs ~6
lines. **(B) Code** (the real fence): a host-scope plugin that mints a UUID per claim and
rejects `team_task_update` whose `attempt_id` ≠ the task's current one. Cost: **medium**;
this is the same plugin as S1's option B, so build them together.

### S3. "Contract generation and the completion gate must agree"

**Mechanism.** `quality-gates.ts:672-679` — the repair-scope generator drops paths the
completion gate refuses by default, because otherwise it emits a contract that *demands an
edit the gate calls out-of-scope*, and *"no honest completion exists and the repair burns
its rounds."*

**Why it matters.** This is a **general design principle**, not a feature: *any* component
that generates work must share the validator that judges that work, or it will manufacture
deadlocks. Our bundle generates briefs (persona-written) and judges them (persona-written)
with no shared validator, so the class of bug is invisible to us. Target 1 has *four*
escalations specifically for "the auto-generated contract is unsatisfiable"
(`quality-gates.ts:975`, `:987`, `:1014`, `:1020`).

**Implementation.** **(A) Free.** Add one hard rule to the master and lead personas:
*"If a task's acceptance or scope cannot honestly be satisfied — a verify command that cannot
pass, or a write scope that forbids the file the objective requires — stop and escalate
rather than completing it or failing it. A contract that cannot be honestly completed is a
planning defect, not a work failure."* This is Target 1's `agent_teams_amend_task` rationale
(`tools.ts:2235`) and its escalation table, as a rule. Cost: **~8 lines, zero risk**, and it
closes the deadlock class where the model otherwise burns rounds.

## Tier 2 — needs a host-scope plugin

### S4. Mail filtered by execution generation at step admission

**Mechanism.** `mailbox.ts:11-19` `isCurrentMail` + `:73-178` `installMailboxAdmission`.
Guidance addressed to `task-3 / attempt 2` is **dropped** when `task-3` is on attempt 3 or
reassigned. Read receipts are issued only for mail actually admitted to a step (`:72`), and
a turn whose sole trigger was obsolete mail is rejected (`:171-176`).

**Why it matters.** This is the single best mechanism I found in either repo, and it is
**not in the brief**. It solves the problem our bundle has by convention: `send_message`
between our agents carries no generation, so a member that took over a task can receive a
superseded instruction and act on it. Target 1 handles this at the *transport* layer rather
than trusting the model to notice.

**Implementation.** **(B) Code.** A host-scope plugin hooking `agent/pre-step`, which
targets 1 demonstrates is a public seam (`ctx.on('agent/pre-step', …)`). Requires a
task-attempt registry to compare against. Cost: **high** — this is a real plugin, and it
also needs the attempt field from S2. **Highest value per unit of risk in the whole report,
but only after S2 exists.**

### S5. Refusals that carry a recovery sentence

**Mechanism.** Target 2's `recovery-hints.ts` maps every refusal kind to a sentence, and
`ledger.ts` embeds it in the error: `` `… (${kind}) — ${recoveryFor(kind).sentence({...})}` ``.
`recovery-hints.ts:114` even handles wrong-parameter errors.

**Why it matters.** Our bundle's agents can hit refusals (write-scope denials, missing
task, stale claim) and get a bare error. Target 2's insight is that a refusal is a *turn
generator*: a refusal that names the sanctioned next action converts a failure into one
step of progress.

**Implementation.** **(B) Code, or (A) free in the negative direction.** Fully requires
wrapping our plugin's error paths. As a free partial: add a persona rule that when a tool
refuses, the agent must *state the refusal kind and the sanctioned alternative in its next
message* rather than retrying blindly. Cost: **free, ~4 lines.**

### S6. Derived-vs-durable separation with a fail-closed boot

**Mechanism.** Target 2's ledger: every index is replay-derived (`ledger.ts:783`), replay
*is* validation (`:5645-5660`), and a broken link is a **boot failure**
(`docs/development/storage-and-delivery.md:20-27`) rather than a silent degradation. Target 1
does the opposite for a corrupt `team.json` — it degrades narrowly and logs
(`mailbox.ts:106-111`).

**Why it matters.** Two opposite, both-correct policies for two different assets: **fail
closed on the authority**, **fail open on the convenience layer**. Our bundle has no durable
authority, so this is forward-looking — but it is the right rule to write down *before* we
add one.

**Implementation.** **(A) Free as a written decision.** Add a short "durability rules"
section to `teams-preset/docs/` stating the split. **(B) Code** only when we add state.

### S7. A three-valued live signal kept separate from the durable record

**Mechanism.** `ActivityMember.activity: 'working' | 'idle' | 'unknown'`
(`activity-monitor.ts:47`) beside the durable `status: 'idle' | 'working' | 'removed'`
(`:46`). `verdictStale` (`:77`) so *"the panel cannot render a bare green verdict."*

**Why it matters.** `'unknown'` is the honest third state. Most panels collapse
"not working" and "I cannot tell" and then report a false green. Target 1's comment is the
rule: the panel must not be able to render a passing verdict over changed bytes.

**Implementation.** **(B) Code** — only relevant if we build a monitor. Worth recording as a
UI requirement now so we do not have to retrofit it.

### S8. Adaptive poll cadence + ETag revalidation

**Mechanism.** 1 s active / 5 s idle / 30 s archived
(`team-console-state.ts:17-21`), `?summary=1` for a lighter payload (`index.ts:285`), and
SHA-256 weak-ETag with `304` (`web-routes.ts:96-107`).

**Why it matters.** Makes a 1 Hz disk-truth poller affordable. Cheap to copy and
independent of everything else.

**Implementation.** **(B) Code**, low cost, **only if** we build a monitor.

### S9. Preset isolation enforced by a test, not just documented

**Mechanism.** `check-guardrails.spec.ts:64` asserts *"1 isolated tool preset mount(s)
verified"*, and `:120-134` fails the build if Team tools are mounted outside the isolated
presets.

**Why it matters.** Our bundle's whole value proposition is the closed delegation enum and
preset isolation (`cordis.patch.yml:34`, `:141-147`, `:283-285`, …). That claim is currently
enforced by... the YAML being correct. Target 2 enforces it in CI.

**Implementation.** **(A) Free-ish.** Add a check to `teams-preset/.tools/validate.cjs`
(we already have `validate.cjs`, `final-check.cjs`, and a `validate-report.json`) asserting
that every `allowedAgentPresets` entry resolves to a defined preset id and that every preset
id is reachable from exactly one parent. Cost: **low**, and it protects our one structural
claim. **Best value-to-cost ratio of anything in Tier 1/2.**

---

# Do not copy

| Mechanism | Why it looks good | Why it is wrong for us |
| --- | --- | --- |
| **Target 1's entire parallel state plane** (`<workspace>/.agent-teams/<teamId>/team.json`, its own `agent_teams_*` tools, its own scheduler, its own 14-tool surface) | It is a complete, working, 3.5k-star answer to "teams" — and copying its shape is the obvious move | It **replaces** DSH's native Agent Team rather than extending it. We would inherit a second source of truth for tasks and membership, two divergent definitions of "complete", and a maintenance burden against DSH's own evolution. Our bundle's premise is the opposite: *use* the native `subagent`/preset/`team_task_*` seams and add only the missing discipline. |
| **File-backed JSONL mailboxes + a per-team `withTeamLock` mutex** (`state.ts` `withTeamLock`, `mailbox.ts`) | Simple, inspectable, no dependencies, and it is genuinely what makes their delivery receipts work | Locking a JSON file in a shared workspace is a correctness hazard under concurrent hosts and on Windows (their own code carries rename-retry loops with `isRetryableRenameError`, `state.ts:859-864`, and a direct-write fallback — i.e. they had to build lock-recovery machinery). Target 2 chose SQLite for the same job and documented *why* (`storage-and-delivery.md:6-14`). If we ever need durable state, copy the **storage decision**, not the file-lock one. |
| **A 2000-line `quality-gates.ts` and a 10.7k-line `ledger.ts`** | The mechanisms inside are excellent | The *volume* is not transferable. Most of it is compatibility repair (`repairLegacy*`, `normalizeOperation`, `repairLegacyAttentionSource`…) accumulated across dozens of DSH releases — cost we would pay without their history. Copy the ~10 principles in this report; do not copy the code. |
| **Target 1's `kind` taxonomy with seven quality kinds and a structured contract per kind** | Rich, and it makes gates expressible | Our tasks are cross-team workstreams, not code-delivery stages. `requirements → implementation → verification → review → integration` (`index.ts:197`) is a *software* pipeline. Half our six teams (design, docs, research) have no honest mapping to `verify: [command]`. Adopt the **discipline** (an explicit kind, an explicit contract, no gate without one) and design our own small set of kinds. |
| **Target 2's vendored SQLite backend fork** (`packages/agent-team/src/vendor/storage-sqlite/`) | It unblocks a real boot failure | It exists because DSH Desktop installers strip `@deepseek-ai/*`. Forking a storage backend is a permanent compatibility liability (`storage-and-delivery.md:14`: *"Diff the fork against the upstream file on every DSH compat round"*). Only do this if we hit the same boot failure — and treat it as a last resort, not a design choice. |
| **Target 1's injected-context rollback choreography** (`tools.ts:991-1045`: cancel the captain's turn, queue a follow-up, roll back `awaiting_feedback` on delivery failure) | It correctly prevents a model from re-creating a discarded team | It depends on precise `captain.cancel` / `captain.followup` / `captain.inject` semantics and on the Harness Agent contract for queued follow-ups. That is deep coupling to Host internals for a problem we do not have: our master orchestrator does not hold a durable team record that can be orphaned. Copy the **principle** (a control fact must reach the next turn, and a failed delivery must not leave false durable state) and apply it only if we add durable state. |
| **Target 1's `maxDepth: 0` depth-deny path and the lenient spawn retry** (`tool-policies.ts:30-42`, `:166-171`) | Clever — it recovers from a host that does not know a tool name | It is a workaround for DSH version skew across `alpha.2 → 0.2.3` (see their `docs/harness-*-audit-*` folders). We target one engine range (`package.json:31`: `"dsh": "^0.3.0-rc.5"`). Copying version-skew recovery buys us complexity for a problem we have scoped away. |
| **Target 2's manager/member split with a dedicated manager Session** (`team-manager` preset, `manager-session.ts` 644 lines, a singleton pointer row) | A clean authority separation, and it makes "current-manager authorization" precise | Our bundle already has `lead-orchestrator` as the entry point, and it is a *user-facing* session, not a Host-managed singleton. Introducing a Host-owned manager Session would add a second conversation surface and a pointer-lifecycle to maintain (open / new-conversation / startup-restore rules, `workspace-session-storage.md:49-59`) for no user-visible gain. |
| **Prompt-injection sanitising of contract text** (`looksLikeGateTestContract`, `quality-gates.ts:217`) | A genuinely good defence | It is a **code** defence against a model writing a self-defeating contract. As a persona rule (S3) it is worth taking; as a regex it is a losing game — their pattern already carries Chinese variants and will always be incomplete. Do not build a regex gate; build an escalation rule. |

---

# Explicitly not verified

Stated so nothing above is mistaken for a runtime observation:

1. **Neither plugin was installed or executed.** Every claim is static, from source and docs.
2. **Target 1 — the exact stale-`attempt_id` rejection string** inside the
   `agent_teams_update_task` handler. I verified the mechanism (capability field cleared on
   reassignment, `attempt_id` required, stated contract) but not the literal error text.
3. **Target 1 — nested parameter schemas.** I read every tool's `name`/`description` in full
   and the parameter names listed in §1.1, but not every nested `properties` block (e.g. the
   item schema of `plan.members[]`, or the required fields of each `findings[]` entry beyond
   the description's *"id, severity, problem, and requiredFix"*).
4. **Target 1 — the full parameter list for `agent_teams_create`** beyond `approval`, `plan`,
   `profile`, and `description`. The tool has more fields (its result includes `team_id`,
   `team_name`, `captain_session_id`, `phase`, `state_dir`, `task_planning` —
   `tools.ts:1236-1242`); I did not enumerate every input.
5. **Target 2 — `ledger.ts` was not read end to end** (10,696 lines). I read the regions
   carrying the mechanisms asked about, plus test fixtures and docs. Operation kinds were
   enumerated from `kind:` literals in that file, which may omit kinds defined elsewhere.
6. **Target 2 — the operation record's exact TypeScript type.** The shape in §2.1 comes from
   the repo's own replayed test fixture and `operationBase` (`ledger.ts:10486`), not from a
   single schema declaration I read in full.
7. **Target 2 — subscription format versions.** `storage-and-delivery.md:8` states the
   subscription unit writes v5 and reads v1–v4; I did not verify the version stamps in code.
8. **Star counts and download figures** are from `gh api` at research time and change. The
   "50k downloads" figure in the brief was **not verified** — I did not query npm.

---

# Top three stealable mechanisms, with cost

| # | Mechanism | Cost | Why first |
| --- | --- | --- | --- |
| **1** | **Contract/gate agreement rule** — *"contract generation and the completion gate must agree"*, plus escalate-don't-deadlock (`quality-gates.ts:672-679`, `:975-1021`; `tools.ts:2235`) | **Free** — ~8 lines of persona YAML | Closes a whole class of deadlock and gate-gaming with zero code and zero risk. Highest value per unit of cost by a wide margin. |
| **2** | **Attempt fencing** — monotonic `attempt` + per-generation `attemptId`, results never inherited, separate `handoffId` for quiescence (`state.ts:322-378`) | **Medium** — host-scope plugin adding an attempt field to the shared task record | The one mechanism that turns our existing *convention* (`cordis.patch.yml:208` etc.) into an enforced fence. Blocks superseded work from overwriting newer work. |
| **3** | **Generation-scoped mail at step admission** — drop guidance addressed to a superseded attempt (`mailbox.ts:11-19`, `:73-178`) | **High** — `agent/pre-step` hook + attempt registry | The best mechanism in either repo and the one that fixes our real cross-agent hazard. Blocked on #2; do not attempt without it. |

**Recommended sequencing:** #1 now (free). #2 next, and build the preset-isolation guardrail
check (S9, low cost) in the same pass since it protects our one structural claim. #3 only
after #2 exists.

---

# Sources

**Target 1 — `NanmiCoder/dsh-agent-teams` @ `main`**

- `src/tool-names.ts:2-14` — the 14-tool list and the captain/member split
- `src/tools.ts` — tool schemas and handlers: `:330-335`, `:427-431`, `:719-744`, `:827-924`,
  `:935-974`, `:976-1014`, `:1016-1045`, `:1051-1098`, `:1128-1185`, `:1270-1391`,
  `:1397-1424`, `:1429-1458`, `:1533-1586`, `:1592-1637`, `:1750-1772`, `:1892-1912`,
  `:2001-2084`, `:2234-2309`, `:2315-2337`, `:2450-2594`, `:2615-2632`, `:2700-2714`,
  `:3056-3110`
- `src/state.ts:59`, `:167`, `:315-378`, `:798-870`, `:948-975`, `:1138-1172`, `:1273-1298`,
  `:1335-1411`, `:1466`
- `src/quality-gates.ts` — `:34-47`, `:210-217`, `:227-236`, `:400-543`, `:549-565`,
  `:567-642`, `:644-707`, `:779-860`, `:863-913`, `:943-1085`, `:1103-1332`, `:1347-1427`,
  `:1429-1524`, `:1526-1580`, `:1599-1720`, `:1955-1971`, `:2038-2042`
- `src/mailbox.ts:11-19`, `:54-70`, `:72-178`
- `src/tool-policies.ts:1-42`, `:90-135`, `:166-219`
- `src/web-routes.ts:80-107`, `:109-170`
- `src/index.ts:190-197`, `:262-288`, `:385-473`
- `src/scheduler.ts:279-280`, `:326-517`
- `src/runtime-control.ts:182`, `:406-407`, `:566-585`, `:898`
- `src/types.ts:424-433`
- `src/client/activity-monitor.ts:34-56`, `:59-80`, `:100-164`, `:289-307`, `:406-441`
- `src/client/activity-model.ts:16-42`, `:200-204`, `:283-370`
- `src/client/ActivityPanel.tsx:405-407`, `:458-529`
- `src/client/team-console-state.ts:13-21`, `:377-383`
- `src/client/team-running.ts:278-296`
- `src/client/locales.ts:546-552`, `:712`, `:734-738`
- `src/client/StagingPlanEditor.tsx:18`, `:647-752`, `:794-823`

**Target 1 docs:** `docs/quality-gates.md` (660 lines, not read in full), `docs/usage.md`,
`docs/progressive-loading.md`

**Target 2 — `Contexera/dsh-agent-team` @ `master`**

- `packages/agent-team/src/ledger.ts` — `:294`, `:525-593`, `:783`, `:910-951`, `:1152-1209`,
  `:1264`, `:1479`, `:1618-1631`, `:2318-2323`, `:2429-2553`, `:2841-2864`, `:2900-3112`,
  `:3337-3464`, `:3555-3805`, `:3726-3807`, `:3744-3773`, `:4987-5088`, `:5153-5540`,
  `:5600-5677`, `:5799-6410`, `:6716-6761`, `:7243-7295`, `:7295-7378`, `:7786-7893`,
  `:8761`, `:8880-8924`, `:9108-9137`, `:9229-9346`, `:9455-9494`, `:9722-9906`,
  `:10126-10290`, `:10375-10524`, `:10524-10671`, `:10691`
- `packages/agent-team/src/recovery-hints.ts:50`, `:58`, `:85-92`, `:114`
- `packages/agent-team/src/acceptance-context.ts:2`, `:53`
- `packages/agent-team/src/manager-tool-policy.ts:17-39`
- `packages/agent-team/src/member-tool-policy.ts:98-202`, `:351-361`
- `packages/agent-team/src/preset-tools.ts:21`
- `packages/agent-team/src/manager-tools.ts:117`, `:175`, `:367`, `:416`
- `packages/agent-team/src/index.ts:342-344`, `:509-511`, `:1893-1910`, `:2021-2071`,
  `:3556-3588`, `:4399-4471`, `:4564-4612`, `:4787`, `:5097`, `:6179`, `:7000`, `:7357`
- `packages/agent-team/src/types/collaboration-requests.ts:67-76`
- `packages/agent-team/src/types/worker-requests.ts:304`, `:331-332`
- `packages/agent-team/src/member-context.ts:24-74`, `:215-218`
- `packages/agent-team/src/manager-context.ts:126-129`
- `packages/agent-team/tests/agent-team-attention.spec.ts:39` — the replayed ledger fixture
- `packages/agent-team/tests/check-guardrails.spec.ts:31-64`, `:120-152`
- `packages/agent-team/tests/helpers/member-harness.ts:60-69`, `:353-434`
- `packages/agent-team/tests/helpers/team-host-fixture.ts:239-240`
- `packages/agent-team/cordis.patch.yml:5-27`, `:191-237`, `:264-296`, `:356-450`
- `docs/architecture/tools-and-preset.md:7-59`
- `docs/architecture/workspace-session-storage.md:7-71`
- `docs/architecture/host-authority.md` (135 lines, not read in full)
- `docs/development/storage-and-delivery.md:5-42`
- `docs/domain-model.md` (106 lines, not read in full)
- `docs/team-collaboration/tools.md` (54 lines, not read in full)

**Repo metadata:** `gh api repos/NanmiCoder/dsh-agent-teams` and
`gh api repos/Contexera/dsh-agent-team` (2026-12-27).

**Our bundle:** `teams-preset/cordis.patch.yml` (1-895+ read), `teams-preset/package.json`
(1-46), `teams-preset/.tools/{validate,final-check}.cjs` (present, not read).
