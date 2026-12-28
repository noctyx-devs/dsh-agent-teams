# DSH Plugin Market Scan — Multi-Agent / Team / Orchestration / Agent-UI

Scope: find mechanisms worth borrowing into an agent-teams plugin. **Research only — nothing installed, nothing built.**

Indexes swept: `https://dshopen.org/index.json` (Open Plugin Market, ~1,833 entries) and
`https://tangyixiao.github.io/dsh-plugin-market/index.json` (aggregator, ~14,900 entries over
`awesome` / `hub` / `marketplace` / `open` upstreams, so heavily de-duplicated in practice).

Skipped as instructed: `@michengai/dsh-agency-agents`, `@nanmicoder/dsh-agent-teams`,
`@contexera/dsh-agent-team`, `@delthin/dsh-agent-roles`.

---

## Evidence tiers

| Tier | Meaning |
|---|---|
| **[R]** | Full README read in this session (15 plugins). Claims below are sourced from the README. |
| **[D]** | Market description + index metadata reviewed (stars, downloads, category, labels). No README read. |

Stars/downloads are whatever the index reported; `dshopen` only publishes bucket labels
(`downloads-1k`, `downloads-5k`, …), the aggregator publishes `awesome:downloads_30d` as a number.

---

## A. Team & orchestration cores — read in depth

| Plugin | ★ | Downloads | What it does | One feature worth stealing |
|---|---|---|---|---|
| **@ready22race/dsh-team-task** [R] | 2 | hub 35 | Lead plans a **reviewed DAG**; durable members execute nodes; a resident reconciler re-kicks work on a timer. Built for hours-long goals. | **Fence tokens on an append-only event log.** Every dispatch increments a per-node fence; a late write from a reassigned or restarted worker is rejected *at the log layer*, not by etiquette. `log.jsonl` is the only truth; boards and snapshots are derived folds, so any historical "team state at T" is a replay of the log prefix. |
| **hunmer/dsh-team-control** [R] | 65 | hub 755 / awesome 3,272 | Host plugin + loopback **sidecar** (127.0.0.1:4317): configurable member cap, DAG auto-dispatch, per-member permission presets, approval forwarding, event-sourced state, SSE panel. | **Per-member permission presets with approval escalated to the Lead.** `permissionPreset` lands on the child session; the sidecar only *mirrors and audits* it. A member's approval request is forwarded up to the Lead, who allows/denies via `dsh_team_approve`. Plus SSE with `lastEventId` resume so the panel survives a dropped connection. |
| **@tubo233/dsh-collab** [R] | 0 | hub 91 | Coordinator + hybrid LLM/CLI workers (codex, claude, gemini, ACP…) with a UI-v2 workbench and Git worktree isolation. | **Plan-as-contract DAG with Git worktree CAS.** Isolated per-step worktrees, `.collab-node/**` hard exclusion, `protectedPaths` drift detection, and a `git update-ref` compare-and-swap publish. Zero worker executes before explicit user approval; 9 error classes are contained without sibling contagion. |
| **PerryLink/dsh-team-rooms** [R] | 5 | hub 401 / awesome 1,652 | Persistent cross-session team rooms: message bus, shared task board, shared timeline, all in the harness's own storage domain. **RETIRED** (2026-11-18). | **"Membership is the authorization boundary."** Every tool authorizes against the *calling session's own* membership — a non-member gets a stable rejection, never a partial write. Delivery is at-least-once and ordered via per-member cursors; `room_transfer_task` is approval-gated and **fails closed**. Retention is bounded on every write. |
| **ChongCyrus/agent-team-playbook** [R] | 13 | awesome 28,990 | Feedback-driven self-evolution protocol: an event→task scheduler, a six-stage S0–S6 pipeline, and audit gates. | **Progressive playbooks as prompt-tax control.** A resident trigger is only ~8 lines; the full lead/member/recovery protocol loads on demand via a tool. Same idea as team-task's `teamwork_playbook`. Rules are also self-correcting — the scheduler's own rows can be edited by feedback. |
| **@nanmicoder/dsh-agent-teams** [D] | 3,481 | downloads-100k | Task dependencies, direct messaging, web monitor, plan/approve gate. | *(another agent is on this)* — but note it has **no fencing, no runtime-owned settlement, no per-node attempt history**. Those are the gaps the top-5 below fill. |

## B. Orchestration cores — description-level

| Plugin | ★ | Downloads | What it does | One feature worth stealing |
|---|---|---|---|---|
| **@sshirkit/dsh-orchestrator** [D] | 25 | awesome 6,917 | Disables main-agent tools to *enforce* planning and review; parallel delegate, multi-stage pipelines, **writeScope checks**. | Enforcing a planner/executor split by **removing the planner's tools** rather than asking it to behave. |
| **@aiwayds/dsh-orchestrator** [D] | 10 | downloads-10k | Planner–executor–review loop inside one session; optional adjudication stage. | Planner is **denied shell** so it physically cannot skip the review stage. |
| **dsh-orchestrator (SShiRkiT)** [D] | 25 | hub 160 | Planning agent delegates to a worker model and supervises with **periodic patrol checks**. | Patrol checks — supervision on a timer, not on a request. |
| **dsh-ha-orchestrator** [D] | 10 | awesome 855 | Model high-availability: quarantine, circuit breaking, probe recovery; plus fanout/pipeline/supervisor subagent shapes. | **Circuit breaking + probe recovery** applied to model routes — a dead provider is quarantined and probed back, not retried forever. |
| **dsh-orchestrator-kit** [D] | 1 | downloads-1k | Settings panel routing provider/model/effort and a **per-role fallback retry route** across a 20-role dev-flow. | Per-role fallback *route* (an ordered chain), not just a fallback model. |
| **dsh-expert-orchestrator** [D] | 15 | awesome 4,302 | One chief orchestrator that **never implements anything itself**; triages every request to a PM expert. | The chief-is-forbidden-to-code rule as a hard structural constraint. |
| **dsh-swarm-orchestrator** [D] | 19 | awesome 3,487 | Architect plans → parallel builders execute → reviewers gate → integrator ships; per-role models. | A distinct **integrator** role — nobody merges except the integrator. |
| **JfanLiu/dsh-orch-mode** [D] | 16 | awesome 644 | Planner/executor split with **up to 12 persistent executors**, read-only planner policy guard, event-driven non-blocking handoffs. | Persistent executors + non-blocking handoffs (the lead never blocks on a teammate). |
| **@wjj865-code/dsh-orchestrator** [D] | 22 | awesome 21,404 | Main session only splits work, dispatches child sessions, reads their reports. | Radical role purity: the coordinator does not do the work. |
| **rolebox** [D] | 7 | downloads-1k | Specialist roles in YAML (prompt/model/skills/permissions), run as **multi-agent graphs**, learning persists across sessions. | Roles as portable YAML that also runs outside DSH (OpenCode, Pi, Codex). |
| **dsh-punky-swarm** [D] | 3 | downloads-1k | Task dependencies, execution states, isolated sessions, **stage checks**. | Explicit execution-state machine per task, separate from status. |
| **dsh-cabinet-mode** [D] | 40 | downloads-1k | Lead + specialist teammates, task board, dependencies, **per-member model selection**. | Per-member model selection wired to a themed preset — the UX packaging of per-role routing. |
| **dsh-orchestrator-preset** [D] | 0 | hub 140 | Nine lanes with declared tool boundaries + an **evidence-based completion gate**. | Declared tool boundaries per lane, and completion requires evidence, not a claim. |
| **dsh-project-orchestrator** [D] | 5 | hub 214 | Approval-gated planning, Git worktrees, task execution, Issues, auditable evidence. | Planning gated on approval *before* any worktree exists. |
| **dsh-meta-orchestrator** [D] | 7 | hub 76 | Synthesizes a task-specific workflow at runtime and coordinates tools + subagents. | Runtime workflow synthesis from the model's own planning. |
| **@chanvging/dsh-session-orchestrator** [D] | 0 | awesome 229 | Delegates to subagents and **tracks matters until the user declares them complete**. | User-declared completion as the terminal state — the agent cannot close its own loop. |
| **dsh-multi-orchestrator** [D] | 1 | hub 153 | Native multi-layer orchestration. | *(thin description)* |
| **dsh-team-dev** [D] | 0 | awesome 1,313 | **Per-turn tool-call step budget** for Agent Teams teammates. | A step budget scoped to *teammates*, not the whole session. |
| **dsh-team-dispatch** [D] | 2 | awesome 603 | Enforces a four-step dispatch order (create task → spawn executor → claim → …). | Protocol as a *hard* order enforced by the plugin, not prompt advice. |
| **dsh-team-flow-continuous** [D] | 1 | awesome 1,981 | User Steer **ends the Lead's `wait_agent` call** while teammates keep working. | Non-blocking lead: user input preempts the wait, the team continues. |
| **dsh-team-router** [D] | 1 | hub 366 | Routes subagent/team delegations across 12 built-in + 8 custom task categories. | A category taxonomy for delegation routing. |
| **dsh-team-forge** [D] | 1 | hub 0 | Plans a team, its division of labour, and quality gates from a requirement. | Team *composition* generated from the requirement, including gates. |
| **dsh-agent-team-policy** [D] | 0 | awesome 721 | Limits delegation to two cases only: **adversarial review** of fresh output, and one-shot tasks. | A delegation policy that suppresses busywork fan-out. |
| **dsh-agent-team-auto-orchestrator** [D] | 3 | awesome 2,051 | Injects an 11-section orchestration methodology every turn, backed by a counting mechanism. | Methodology injection with a counter to make it verifiable. |
| **dsh-role-team** [D] | 4 | awesome 4,382 | Federated multi-root team workbench with **arbitrary-depth org trees** and 1-hop departments. | Real hierarchy depth, with a bounded 1-hop visibility rule. |
| **@stofone/dsh-agent-roster** [D] | 14 | awesome 4,973 | Defines a team as reviewed, versioned files, then **checks the running team against them** field by field — drift, overrides. | **Roster drift detection**: declared team vs. actual team, diffed. |
| **@limuyang2/dsh-agent-team** [D] | 55 | awesome 2,754 | Per-assistant models, skills, MCP servers, independent contexts, shared workspaces, task coordination. | Per-assistant MCP servers — members with genuinely different tool surfaces. |
| **dsh-agent-team-presets** [D] | 22 | awesome 4,851 | Named Teams in Settings: a captain with its own prompt + tool allow-list, plus members. | Team presets stored as reusable settings objects. |
| **dsh-team-mode** [D] | 0 | awesome 920 | Splits a task across seven roles, **each with its own session and write scope**. | Write scope declared per role at split time. |
| **dsh-engineering-team** [D] | 0 | awesome 668 | A **position outlives its session**, keeping a manual and history. | Org position as a durable object separate from the session occupying it. |
| **dsh-team-discussion** [D] | 1 | awesome 473 | Team discussion mode + Team tab: shared group chat, member/task panels, `@member` mentions. | `@member` addressing in a shared team channel. |
| **dsh-team-bots** [D] | 1 | hub 236 | Project spaces, group chats, task boards, memory and usage for teams of bots. | Usage rolled up per team, not per session. |
| **agent-teams-pixel** [D] | 1 | hub 46 | Pixel cultivation hall: durable members, dependency tasks, quality gates, 15 realms. | Quality gates as a first-class object in the member model. |
| **dsh-agent-team-workflow** [D] | 1 | awesome 1,055 | Serial workflows with a Manager, role Actors, an **independent Judge**, and a visual workflow editor. | An independent Judge role that is structurally not an Actor. |
| **dsh-team-limits** [D] | 7 | awesome 925 | Agent Team task limit + whether new sessions start with teams on. | Session-default team policy. |
| **codeforge-team** [D] | 1 | hub 117 | A 40-agent software delivery team. | *(scale stunt; nothing structural)* |
| **dsh-research-team-preset** [D] | 2 | hub 415 | One session becomes a small coordinated research team. | *(preset-only)* |
| **dsh-antigravity-preset** [D] | 10 | awesome 2,158 | `update_steps`, `update_focus`, orchestrator hand-off/replan tools. | An explicit **`update_focus`** tool — the agent declares what it is attending to. |

## C. Agent UI, boards, observability — the richest category

| Plugin | ★ | Downloads | What it does | One feature worth stealing |
|---|---|---|---|---|
| **RealWof/dsh-agent-team-viewer** [R] | 0 | awesome 792 | Read-only Agent Team board in the right sidebar: task columns, the subagent tree with metrics, and each agent's background processes. | **Read-only second surface over the host projection.** It never claims, completes, reassigns or deletes a task — deliberately *not* a second mutation surface. It adds numbers a task record cannot carry: run duration, tokens, **agent-hours (`llmMs + toolMs`)**, API-equivalent cost, background jobs per agent, and a **whole-tree totals row**. |
| **rongyishuaige7/dsh-team-kanban** [R] | 1 | awesome 426 | Living three-column kanban in the right sidebar, driven by the native `agentTeam` projection DAG. | **Live `blockedBy` lineage + write-conflict warning.** Cards show upstream deps, a `↘ N` downstream-bottleneck count, and a `⚠` concurrent-write-conflict warning with hover-linked highlighting of the conflicting pair. Board **auto-hides** when there are no team tasks. |
| **Kaiji-Z/dsh-plugin-stardeck** [R] | 4 | awesome 1,490 | RTS-style command board: you issue commands, a chief-of-staff decomposes them into task briefs, squads execute in workspaces. | **Command as the unit of management, not the session.** Sessions are absorbed into "fronts" indexed by the command that started them, so any card traces back to *what you actually asked for*. Plus **KillCredit** — a mechanical acceptance check where one red item vetoes. And three autonomy levels (`!!` do it / triage / show me the plan). |
| **Rheasilvia/dsh-swarmbeat** [R] | 2 | downloads-1k | `/swarmit` starts a team; five board views: Overview, Board, Stage, Graph, Members. | **Per-recipient delivery receipts** with a `From / To / All` direction switcher, and a **Hive replay scrubber** (`#N/M` + Return to Live) over paginated checkpointed history. Reliability: single-writer lease, `request_id` idempotency, torn-log quarantine, generation-bound single terminal verdicts. |
| **aa2246740/dsh-watcher** [R] | 124 | downloads-1k | Read-only session insights: a session collapses into a work path — steps, runs, elapsed time. | **Honest grouping.** It collapses only calls it can *prove* identical ("two different bash calls are never merged"), labels unrecorded reasoning as *not recorded* rather than inventing a chain of thought, and every warning has a "locate the scene" jump to the exact step. |
| **topmindspace/dsh-super-kanban** [R] | 195 | downloads-5k | Sessions → tasks with blockers, acceptance criteria and deliverables; full-page + sidebar. | **Manual card creation, breakdown and acceptance need no model.** AI session-scanning is off by default. |
| **dsh-workflow-orchestrator (czyt1988)** [R] | 6 | awesome 1,343 | Visual canvas: drag task nodes, wire them, run. Each task node creates a **real DSH task session**. | **The live graph.** While a run is in flight you keep editing the canvas: unstarted nodes adopt the new prompt/model/edges, new nodes join the run, deleted unstarted nodes stop blocking, already-started nodes are never re-run. Also a **parallel gateway** that joins branches, and judgement nodes that can terminate the whole run. |
| **dsh-agent-team-viewer** | — | — | *(covered above)* | |
| **dsh-session-matrix** [D] | 23 | downloads-10k | Up to **four conversation panes side by side**, with workspace/session/subagent relationships, context usage and estimated costs. Subagent panes are read-only. | Four-up comparison layout with read-only subagent panes. |
| **@lukstei/dsh-client-kanban** [D] | 24 | awesome 5,106 | To Do / Active / Review / Done lanes **derived from session events**. | State derived from events rather than stored — the same fold-not-store discipline as team-task. |
| **dsh-ds-kanban** [D] | 1 | downloads-1k | Seven columns from Inbox to Goal-complete, projecting sessions, workspaces, goals and subagents; **pending approvals** and archive on cards. | A single board unifying sessions + goals + subagents + approvals. |
| **dsh-task-ledger** [D] | 15 | downloads-5k | A **read-only** board over append-only ledger workspaces. | Read-only board as the default posture, with a bundled skill for writing. |
| **dsh-kanban-flow** [D] | 7 | awesome 901 | Backlog → To Do → In Progress → **Review** → Done, guarded human/agent workflow, one board per workspace. | An explicit **Review** lane as part of the lifecycle, not an afterthought. |
| **@alpacachen/dsh-kanban** [D] | 27 | awesome 3,124 | Draggable cards, search, priorities, labels, due dates — human-led and AI-run in one plugin. | Human and agent work on the same board model. |
| **dsh-graph** [D] | 31 | downloads-1k | Goal lifecycle management with an interactive kanban: goals, criteria, attempts, reviews. | **Attempts** as first-class rows alongside goals. |
| **dsh-workflow-map** [D] | 5 | downloads-1k | Shows the conversation as a step map; you can **queue a prompt for the next step and revoke it before consumption**. | Queued-and-revocable steering of a running agent. |
| **@xiaoso/dsh-workflow-lite** [D] | 349 | downloads-5k | Connect steps on a canvas, **compile the graph into a dispatch plan** for the model to execute. | The graph is a plan the model executes, not an engine the plugin runs. |
| **dsh-mini-superagent** [D] | 5 | downloads-1k | Dispatch tasks to independent background child sessions, **track progress in the workbench**. | Background dispatch with workbench-level progress. |
| **@zseven-w/dsh-crew** [D] | 232 | downloads-1k | Dispatch work *to* DSH from Claude Code / Codex as native subagents, **with live progress**. | Inbound delegation with live progress mirrored back. |
| **dsh-global-todo** [D] | 13 | downloads-5k | Shared cross-session todo list; **confirms agent-reported completion**. | Completion is confirmed, not trusted. |
| **dsh-brief-sidebar** [D] | 10 | downloads-100k | Tasks, artifacts and references in the right sidebar. | An artifacts panel next to the task list. |
| **dsh-plugin-mission-control** [D] | 3 | downloads-500 | Mirrors sessions, messages and tool activity to a JARVIS board; **finished turns wait for human review**. | Finished work queues for human review rather than auto-advancing. |
| **dsh-task-progress** [D] | 0 | downloads-1k | Long-running scripts report structured progress into a floating panel and sidebar tab. | A progress channel for *scripts*, not just agents. |
| **dsh-jev-progress** [D] | 3 | downloads-1k | Turns reasoning into task plans, progress summaries and flow diagrams. | Reasoning rendered as a plan/flow rather than a wall of text. |
| **@mingozhou/dsh-replay** [D] | 16 | awesome 1,256 | Playable session timeline with per-step token usage, audit of sensitive operations, cost, **fork lineage**, session comparison. | **Fork lineage + session comparison** in one timeline view. |
| **@khglobal/dsh-universe** [D] | 2 | downloads-1k | Sessions, tools and tasks as a pixel city. | *(novelty; the "one map for everything" idea is the only transferable part)* |
| **puppy-workflow** [D] | 1 | — | Live session activity as a pixel island where puppies act out tool calls, subagents and approvals. | *(novelty)* |
| **dsh-plugin-status-board** [D] | 0 | downloads-500 | Groups sessions by **decisions needed**, running work, completed-unread, recent activity. | "Decisions needed" as a first-class session bucket. |
| **dsh-cognitive-dashboard** [D] | 0 | hub 457 | Reduces cognitive load, reveals alternative perspectives, keeps humans in control. | *(description only; the stated goal is the interesting part)* |
| **dsh-plugin-agent-dashboard** [D] | 2 | hub 55 | Multi-agent dashboard skill. | *(skill, not a surface)* |
| **dsh-activity-board** [D] | 0 | hub 87 | Three-column kanban over sessions with live task progress. | *(derivative)* |
| **dsh-session-kanban** [D] | 1 | awesome 1,537 | Left-sidebar board: each session's current work, todos and progress, with a **searchable overview heatmap**. | Heatmap of session activity for finding the right session. |
| **dsh-ohjingjing-team** [D] | 3 | hub 121 | Replaces member status icons with a mascot and turns the header strip into a race track. | *(pure charm; note that "make status legible through motion" is the underlying idea)* |
| **knotline** [D] | 4 | hub 35 | Orchestrate agents by **drawing lines** on a graph. | Line-drawing as the interaction model. |
| **dsh-plugin-agentflow** [D] | 5 | hub 265 | Visual canvas composing LLM/MCP nodes into a DAG; **export the board as a DSH preset**. | Graph → preset export, so a diagram becomes reusable config. |

## D. Cost, model routing & budgets

| Plugin | ★ | Downloads | What it does | One feature worth stealing |
|---|---|---|---|---|
| **boom-10/dsh-goal-budget** [R] | 0 | downloads-1k | Token, cost and **wall-clock** caps on a DSH goal; **blocks the goal** when a cap is hit. | **A budget that ends the run, with subagent spend attributed.** It calls `ctx.goals.block()` so the cap actually disarms continuation — not a 44th read-only cost dashboard. The hard part is solved: subagent usage lives in *other* sessions, so it subscribes to `subagent/catalog` and slices each child's log at `childCreatedAt` to avoid double-counting inherited history. Measured on the author's machine: 6 subagents, **28,170,632 tokens = 4.12% of the parent**, which a parent-only ledger records as **0**. Subagent *time* is deliberately excluded (it overlaps the parent's turn). |
| **PerryLink/dsh-budget** [R] | 13 | downloads-10k (26,329 npm) | Cost governance: budgets, carbon, latency in one panel. **FROZEN.** | **A three-scope gate ledger (session / daily / monthly) with `alert` / `block` / `degrade`.** `degrade` doesn't just block — it names the cheaper model from a mapping. `degradeThinking` drops reasoning effort above the warn ratio to slow spend. Daily/monthly buckets follow a configured IANA zone and lift on rollover. |
| **@ychris12138/dsh-usage-stats** [D] | 204 | downloads-5k | Token usage, provider accounts, session cost estimates, budgets, exports. | Exports — cost data as a portable artifact. |
| **Han-1413141/dsh-cost-meter** [D] | 877 | downloads-100k | Per-session/daily API cost, budget with usage %, official balance, history, price sync. | The **de-facto price catalog** the rest of the ecosystem integrates against (170+ models). |
| **dsh-task-budget** [D] | 0 | awesome 736 | Per-task cost dashboard + budget guard; turns **remaining budget into a per-turn work envelope**. | Budget converted into a *per-turn allowance*, so a task paces itself. |
| **@openplan/dsh-fuse** [D] | 1 | hub 174 | Per-call metering plus an **offline fuse** that enforces budget/model/effort limits **before any token is spent**. | Pre-spend enforcement, not post-hoc accounting. |
| **dsh-turn-budget** [D] | 1 | hub 45 | **Fail-closed** per-turn step, tool-call and provider-token budgets. | Fail-closed on all three dimensions simultaneously. |
| **dsh-tool-budget** [D] | 0 | awesome 840 | Session tool budget; hides tools in three tiers and **previews the cache-repay cost** of the switch. | Costing the *cache penalty* of hiding tools — a real second-order effect nobody else models. |
| **dsh-submodel** [D] | 89 | downloads-5k | Routes routine tasks and specialist decisions to different provider+model pairs via native subagents. | Two-tier routing keyed on task class. |
| **dsh-switchman** [D] | 12 | downloads-5k | Route tasks among model pools; context thresholds, delegation, **forked backups**, handoff documents. | Forked backups — a cheap checkpoint before a risky delegation. |
| **dsh-autotier** [D] | 6 | downloads-1k | Route between model tiers with **planning handoffs and fallback escalation**. | Tier escalation as a *handoff*, not a silent swap. |
| **dsh-shift-router** [D] | 7 | hub 764 | Two-tier LLM-judge routing, fallback chains, **exponential-backoff failover**. | Backoff-shaped failover between tiers. |
| **@liyuk/dsh-quota-router** [D] | 1 | awesome 960 | Peak-hour scheduling, **prompt-cache affinity**, daily token budgets, vertical escalation. | **Cache affinity** as a routing constraint — stay on a provider to keep the cache warm. |
| **dsh-subagent-default-model** [D] | 20 | downloads-1k | Default models for subagents with **sequential or random assignment** and cross-vendor failover; shows the current vendor+model **in trajectory and conversation views**. | Making the actual model visible in the transcript — cheap, and it kills a whole class of "which model said that?" confusion. |
| **dsh-plugin-subagent-director** [D] | 27 | downloads-5k | Per-subagent provider/model with a **precedence chain**: call args > role binding > plugin default > inherit parent. | An explicit, documented precedence order for model resolution. |
| **dsh-priority-subagent** [D] | 0 | downloads-500 | Ordered model queue + reasoning effort for subagents; authorized routes checked in order before the host default. | Ordered queue semantics. |
| **dsh-pstack** [D] | 93 | downloads-1k | Per-role model routes; subagents accept an **explicit route**; tools to start/interrupt subagents and inspect roles+models. | An inspect-roles-and-models tool — routing made introspectable. |
| **dsh-think-effort** [D] | 1 | downloads-1k | Reasoning effort by request or subagent; optional debug shows **routing decisions in the session UI**. | Surfacing routing decisions as UI, not logs. |
| **dsh-task-effort** [D] | 0 | awesome 571 | Auto-adjusts reasoning effort per task (off/low/high/max) with `[effort=...]` markers and **in-turn error escalation**. | Effort escalation on in-turn failure. |
| **@hytime/dsh-thinking-effort** [D] | 63 | downloads-1k | Reasoning effort for third-party models + default subagent settings. | *(config surface)* |
| **dsh-role-router** [D] | 0 | downloads-1k | Assign models to task roles and **inspect routing hints and usage**. | Routing hints as a readable artifact. |
| **dsh-chat-cost** [D] | 1 | awesome 1,730 | Live token cost for the chat, its subagents, and the **whole session tree**. | Cost rolled up over the session *tree*, not the session. |
| **dsh-session-dashboard** [D] | 3 | hub 178 | Token usage, cost, composition, ranking, **runtime health**. | Runtime health alongside cost. |
| **dsh-budget-handoff** [D] | 1 | awesome 953 | Prices every turn, warns at 80%, **stops the task at 100%**, and writes a handoff. | Stopping *and* leaving a handoff so work resumes elsewhere. |
| **dsh-budget-guard** [D] | 0 | hub 74 | Cost metering with deny/warn enforcement and **peak-valley pricing**. | Peak/off-peak awareness in the gate. |
| **dsh-plugin-token-budget** [D] | 0 | awesome 694 | Read-only command scoring a session's token usage against a budget. | *(read-only; the anti-pattern the goal-budget README argues against)* |
| **@bushizhanghan/dsh-context-budget** [D] | 0 | awesome 718 | Breaks down what a turn pays for AGENTS.md, the skill catalog, tool schemas and runtime context. | **Attribution of context cost by source** — you learn your skill catalog costs more than your prompt. |
| **dsh-long-context-budget** [D] | 1 | downloads-500 | Context budget per session; past 70% prunes tool results, then compacts. | Tiered prune-then-compact response. |
| **@raphelutumn/dsh-change-budget** [D] | 1 | awesome 420 | Per-turn budgets on **file mutations**: distinct files, mutation calls, payload bytes. | Budgeting *blast radius*, not just tokens. |
| **dsh-output-budget** [D] | 0 | awesome 1,159 | Shape-aware tool-output budget — digests git status/diff, listings, search matches before they reach the model. | Shape-aware digestion rather than blind truncation. |

## E. Safety, approval & control

| Plugin | ★ | Downloads | What it does | One feature worth stealing |
|---|---|---|---|---|
| **PerryLink/dsh-auto-review** [R] | 262 | downloads-10k (32,917 npm) | Second-model reviewer on the approval chain. A **read-only** subagent (`read`/`glob`/`grep` only) reads workspace evidence and returns `{decision, reason, riskLevel}`. | **Fail-closed with a reason fed back to the model.** `fallbackPolicy: rejected` on timeout/crash/malformed schema. A `deny` injects the reason into the tool result so the agent understands *why* instead of blindly retrying. Also a **circuit breaker** on consecutive denials, a `never` policy that deterministically rejects before the human chain, and a one-shot `/auto-review approve N` override. |
| **@aiwayds/dsh-approval-policy** [D] | 0 | downloads-1k | Unattended approval gate for subagent, scheduled and cron requests. | **Bounded answer window then a fail-closed default** — an approval that hangs forever is treated as a denial. The single most important idea for *autonomous* teams. |
| **@steelunion/dsh-confirm-gate** [D] | 81 | awesome 757 | Counts persistent operations within a turn and **escalates on the total**: reminder → explicit stop instruction → approval prompt. | Escalation *by accumulated count within a turn*, not by per-call risk. |
| **dsh-approval-reason-dock** [D] | 10 | awesome 2,409 | Adds an optional rejection reason to approval prompts; the text is **steered into the running turn before the rejection is answered**. | Rejection reason reaches the agent *before* it resumes. |
| **dsh-diff-approval** [D] | 18 | awesome 7,360 | Every edit/write is collected into a file list for a **single pending-change review**. | Batch approval of accumulated edits as one reviewable diff. |
| **dsh-approval-gate** [D] | 117 | awesome 3,413 | Flash pre-classifies whether a write/command is irreversible; safe ops auto-approved. | **Irreversibility** as the classification axis. |
| **dsh-phocinae** [D] | 4 | downloads-1k | Local non-generative decision layer: typed verdicts (`noul`/`choice`/`score`) with **calibrated confidence** from a tiny model, plus a tool approval gate. | A ~21 ms local decision model as the cheap first gate, with a confidence floor. |
| **dsh-startlux-decision** [D] | 1 | downloads-100 | Assesses tool-call risk externally; **shadow mode records decisions without enforcing**; errors allow the call through. | **Shadow mode** — run the gate observably before you trust it. |
| **dsh-doublecheck** [D] | 63 | downloads-5k | Delivery quality gate: grill the requirements, test the implementation, prove the delivery, gate the handoff with a **deliverable/rework decision**. | A two-valued delivery verdict (`deliverable` / `rework`) as the gate contract. |
| **dsh-supermax** [D] | 2 | downloads-1k | Opt-in **repeated same-model subagent reviews** before delivery. | Adversarial re-review rounds. |
| **dsh-team-limits** | — | — | *(covered in B)* | |
| **dsh-escalation-review** [D] | 0 | downloads-100 | Reviews tool requests that must run outside the sandbox; **denies automatic approval if review fails**. | Fail-closed on the escalation path specifically. |
| **@duke-dsh-plugins/dsh-agent-approval** [D] | 6 | awesome 2,408 | An **independent approval subagent** judges every sandbox escalation, with audit log. | Independent-judge topology for approvals. |
| **dsh-tiered-approval** [D] | 0 | hub 41 | Static-rule safety net + LLM reviewer + human fallback: auto-allow safe, deny irreversible, ask for the rest. | The three-tier funnel shape. |
| **dsh-approval-ledger** [D] | 1 | hub 148 | Batch approvals with a risk gate and an **auditable decision ledger**. | Approval decisions as a durable ledger. |
| **dsh-permission-rules** (PerryLink family) [D] | — | — | Declarative allow/deny/ask rules with audit; the budget work merged into it. | The budget gate is being folded into a permission-rule engine — a signal that gates belong in one place. |
| **dsh-auto-approve** [D] | 25 | awesome 2,448 | Adds an `auto` permission preset **between** workspace-write and danger-full-access, with a classifier. | A *partial* autonomy rung rather than a binary. |
| **dsh-yolo-mode** [D] | 3 | awesome 1,814 | LLM auto-approval for sandbox escalations with presets and a **fail-closed fallback**. | Fail-closed again — the ecosystem's consistent default. |
| **dsh-approval-toast / dsh-approval-popup / dsh-approval-voice** [D] | 1–3 | awesome 473–3,355 | OS-level notifications and native dialogs for approvals, with approve/reject from the toast. | Getting the approval *out of the app* so unattended work doesn't stall. |
| **dsh-worktree-space** [D] | 16 | downloads-1k | Each task gets its own space across repos, a worktree per repo on one task branch, merges back, and **hands conflicts to an agent**. | Conflict handoff to an agent rather than to the human. |
| **dsh-tower** [D] | 7 | downloads-5k | Plan multi-agent tasks in **isolated worktrees** and merge results through review gates. | Worktree isolation as the default, with review gates on merge. |
| **dsh-queue-pro** [D] | 0 | hub 0 | Starts a queued message as a background subagent lane, **on the current branch when safe or its own branch when it would conflict**. | Automatic conflict-avoidance branch selection. |

---

## Ranked shortlist — the five mechanisms most worth borrowing

### 1. Fence tokens on an append-only event log, with runtime-owned settlement
**Plugin:** `@ready22race/dsh-team-task` [R]

**What it is.** Every dispatch increments a per-node *fence*. All state lives in one append-only `log.jsonl`; snapshots, boards and inboxes are write-through derived views the code never reads back. Completion is settled by the **runtime at the node's idle edge**, whether or not the member calls a completion tool — "tools accelerate, never gate."

**Why it matters.** This is the only plugin in either index that answers the failure modes an agent-teams plugin actually hits in production, and it names them precisely:
- a member finishes but never calls the completion tool → settlement still happens;
- the lead goes offline mid-task → a resident reconciler re-kicks on a timer;
- an early hallucination poisons downstream work → only lead `approve` unlocks dependents;
- **a reassigned worker writes a late result → the stale fence is rejected at the log layer, not by etiquette**;
- crashed process, lost wake-ups, stranded messages → the log is the only truth, and delivery is the scheduler's job.

The fence idea is the load-bearing one. Any coordination built on "trust the message" loses to a late write; fencing makes lateness *structurally impossible to act on*. It also gives you replay-for-free: "team state at time T" is a fold of the log prefix, so debugging a three-hour run is reading, not reconstructing.

**Difficulty: medium-hard.** An append-only log + monotonic fence counter + a fold function is maybe 300–500 lines, and the reconciler timer another ~100. The non-obvious work is deciding what the fence *is* (per node, per dispatch, per attempt) and making every write path carry it. No exotic DSH API is required — this is plain storage plus discipline.

### 2. A review gate that is first-class history: `approve` / `rework` on nodes
**Plugins:** `@ready22race/dsh-team-task` [R], `hunmer/dsh-team-control` [R], `czyt1988/dsh-workflow-orchestrator` [R]

**What it is.** Review is not a status flag, it is a transition with two outcomes. `approve` unlocks dependents. `rework` **sends feedback back to the same node**, and the attempt is retained as history rather than overwriting the previous result. Mechanical nodes can declare `auto_approve` for a fast lane. dsh-workflow-orchestrator adds the complementary piece: a **live graph** where unstarted nodes adopt edits made mid-run while started nodes are never re-run.

**Why it matters.** `nanmicoder/dsh-agent-teams` already has a plan/approve gate, so this is an *increment* rather than a new surface — but the increment is the valuable part. Three things it buys: (a) an audit trail of *why* work was rejected, which is what makes a re-run accountable; (b) rework routing to the same node preserves the context the reviewer was reacting to, which a "create a new task" model destroys; (c) `auto_approve` on mechanical nodes keeps the gate from becoming the bottleneck it exists to prevent.

**Difficulty: low-medium.** `nanmicoder` already has the gate; adding an attempt record, a feedback field, and a rework transition is roughly 200 lines. The live-graph behaviour is harder (~150 more) and only worth it if you already have a canvas.

### 3. Per-member permission presets, with approval escalated to the Lead
**Plugins:** `hunmer/dsh-team-control` [R], `PerryLink/dsh-team-rooms` [R]

**What it is.** A member's permissions are set on the **child session**, not enforced by a coordinator. The coordinator only mirrors and audits. When a member needs something outside its preset, the request is **forwarded up to the Lead**, who allows or denies; the sidecar's approval table is a mirror, not an authority. team-rooms adds the matching boundary rule: **membership is the authorization boundary** — every operation authorizes against the calling session's own membership, and a non-member gets a stable rejection rather than a partial write. Its handoff operation is approval-gated and **fails closed**.

**Why it matters.** The obvious design — a team plugin that gates its own members — is the wrong one, and team-control says so explicitly: *"权限不归 sidecar"* (permissions don't belong to the sidecar). If you duplicate the permission model, you have two sources of truth and one of them is wrong. Keeping permissions on the session and only *routing* approvals upward means host policy, sandbox and approval seams all still apply to members exactly as they do to the lead. That is also why `dsh-auto-review` can interpose on the same chain without anyone coordinating.

**Difficulty: medium.** Requires verifying DSH's `tools.restrict()` / permission-preset API and the `approval/request` answerer chain, then implementing forwarding. ~250–400 lines plus the API verification, which is the real cost.

### 4. A read-only second surface over the host projection, carrying cost the task record can't
**Plugins:** `RealWof/dsh-agent-team-viewer` [R], `rongyishuaige7/dsh-team-kanban` [R]

**What it is.** Read the host's existing `agentTeam` projection and render a board. Never mutate. viewer's README is explicit that it is *"deliberately not a second mutation surface"* — tasks change when the agents' tools change them, and the board follows. Its value is the numbers a task record cannot carry: per-agent run duration, tokens, **agent-hours (`llmMs + toolMs`)**, API-equivalent cost, the **background processes** each agent started, and a whole-tree totals row. kanban contributes live `blockedBy` lineage, a downstream-bottleneck count, a **concurrent-write-conflict warning**, and auto-hide when there are no team tasks.

**Why it matters.** Two reasons. First, it is the cheapest high-value UI work in the whole scan: the data already exists as a projection, so this is client-side rendering plus metric joins. Second, the *posture* is the lesson — a read-only surface cannot disagree with the system of record, cannot deadlock, and needs no migration. kanban's write-conflict warning is the standout detail: it surfaces the exact failure mode (`two teammates editing the same file`) at the moment it is still preventable, which is the only place conflict resolution ever wins.

**Difficulty: low.** ~300 lines of client code. The only real dependency is a pricing table for the money figure — and `dsh-cost-meter` already maintains one (170+ models), so this can be an optional integration rather than a new data source.

### 5. A budget that ends the run, with subagent spend attributed
**Plugins:** `boom-10/dsh-goal-budget` [R], `PerryLink/dsh-budget` [R]

**What it is.** Two complementary halves. **goal-budget** sets token/cost/wall-clock caps on a goal and calls `ctx.goals.block()`, which *"marks an active goal blocked and disarms it"* in the same call — the cap actually stops continuation. Its hard-won detail: subagent usage lives in **other sessions**, so a parent-only ledger records it as zero; it subscribes to `subagent/catalog` and slices each child log at `childCreatedAt` so inherited history is not double-counted. **dsh-budget** contributes the three-scope ledger (session/daily/monthly) with `alert` / `block` / `degrade`, where `degrade` names the cheaper model and `degradeThinking` drops reasoning effort above the warn ratio.

**Why it matters.** The ecosystem has 40+ cost plugins and, as goal-budget's own README puts it, *"they all answer 'how much did I spend' — this one answers 'should this keep running', and acts on the answer."* For an agent-teams plugin the distinction is acute: fan-out is the most expensive thing you can do, and a ledger that cannot see subagent spend is a ledger that cannot see the fan-out. The measured number is the argument — 6 subagents, 28.1M tokens, **4.12% of the parent, recorded as 0**. The design decision to *exclude* subagent wall-clock (it overlaps the parent's turn) is the kind of thing you only get right by getting it wrong first.

**Difficulty: medium.** Token accounting from `assistant/message` plus the `llm/stream` gate or `ctx.goals.block()` is ~300 lines. The `childCreatedAt` slicing is the subtle part and must be done carefully or you double-count the inherited prefix.

---

## "Nothing here" — categories that came back empty

These are real findings, not gaps in the search.

1. **No blackboard.** `blackboard` on `dshopen` returns exactly one hit: CiteCiter's *illustration* blackboard, which is unrelated. There is no shared-blackboard / shared-working-memory pattern for agent teams anywhere in either index. The closest substitutes are team-task's event log, team-rooms' message bus, and team-control's explicit-memory module (one JSON file per memory, CAS writes).

2. **No inter-agent escalation policy.** `escalation` on the wide index returns *sandbox*-escalation approval tooling exclusively — nothing about "a teammate is stuck, escalate to the lead / to the human." The nearest mechanisms are `dsh-team-flow-continuous` (user Steer preempts the lead's wait) and `dsh-whip-supervisor` (a second model nudges a silent main agent). Both are prompt-level, not policy.

3. **No conflict resolution between agents.** `conflict` returns plugin conflicts, profile conflicts, git conflicts and memory-revision conflicts — never two teammates writing the same file. The only real mechanism found is a *warning*: `dsh-team-kanban`'s `⚠` concurrent-write-conflict indicator with hover-linked highlighting, and `dsh-agent-team-viewer`'s write-scope overlap warning in the task dialog. **Nobody resolves it**; both just surface it. `dsh-team-mode`'s per-role write scopes and `dsh-worktree-space` are the only structural preventions.

4. **No DAG visualization as a graph.** Every board in the scan is *columns*, not a graph. The lineage lines are decorative: `dsh-team-kanban` draws bezier curves across columns, SwarmBeat's Graph view groups by thread. The only true dependency-graph renderers are `knotline` and `dsh-plugin-agentflow`, and both are *authoring* canvases (draw lines → execute), not live views of a running team's DAG. team-task's roadmap lists "kanban lanes / DAG overlay / replay slider" as *next* — i.e. it does not exist yet.

5. **No approval-window policy for teams.** `@aiwayds/dsh-approval-policy` exists and does exactly this (bounded answer window, fail-closed default) — but it is scoped to *subagent, scheduled and cron* requests, not to team members. There is no plugin that says "a teammate's approval request expires in N minutes and the task fails closed." For autonomous teams this is the single biggest missing safety mechanism.

6. **`supervisor hierarchy`, `blackboard handoff` and `approval gate permission` all return zero** on `dshopen`. Multi-word queries there are **conjunctive**, so most compound searches return nothing. This is a search-UX trap, not an absence of plugins — always fall back to single terms.

7. **`agent monitor dashboard` returns one result** (`@khglobal/dsh-universe`). The word *monitor* is a dead end in this ecosystem; the density is under **`kanban`** and **`dashboard`**, which return 43 and 221 entries respectively on the wide index. Budget for that when scoping future searches.

---

## Coverage — honest accounting

| Measure | Number |
|---|---|
| Distinct market queries run | **30** (across both indexes) |
| Aggregate index entries advertised | ~16,700 (1,833 + ~14,900, heavily de-duplicated) |
| Entries reviewed with at least a market description **[D]** | **~415** |
| Plugins read in full, README-level **[R]** | **15** |
| Estimated in-scope population (multi-agent / team / orchestration / agent-UI) | **~1,000–1,200** |
| **Coverage of the in-scope population** | **~35–40%** |

**Queries run.** On `dshopen`: `agent team`, `multi agent orchestration`, `swarm`, `task board`, `agent monitor dashboard`, `token cost budget`, `supervisor hierarchy`, `blackboard handoff`, `approval gate permission`, `handoff`, `supervisor`, `blackboard`, `routing`, `subagent`, `workflow`, `worktree`. On the wide index: `agent team`, `orchestrator`, `kanban`, `dashboard`, `budget`, `approval`, `escalation`, `conflict`, `replay`.

**Searches that returned nothing useful.** `supervisor hierarchy` (0), `blackboard handoff` (0), `approval gate permission` (0) — conjunctive semantics. `agent monitor dashboard` (1 result). `blackboard` (1 unrelated hit). `conflict` and `escalation` returned only plugin/git/sandbox domains, never the inter-agent domain. `replay` returned 345 entries, of which the in-scope ones were ~6.

**Known blind spots.** (a) I did not read the READMEs of the two mega-index aggregators' `hub`-only entries where the description was thin — `dsh-multi-orchestrator`, `dsh-cognitive-dashboard`, `codeforge-team` and a handful of others are marked **[D]** on a one-line description alone and may be over- or under-rated. (b) The wide index's `awesome:downloads_30d` is a 30-day figure and is not comparable to `dshopen`'s cumulative bucket labels; I have not normalised them. (c) I did not evaluate any plugin's *code* — every claim here is from its own README or its market description, both of which are self-reported. In particular the star counts in this ecosystem are volatile: `dsh-team-rooms` was retired within a year of release, and `dsh-budget` is frozen and points users at `dsh-cost-meter` instead.

**Recommendation for the parent.** The five shortlisted mechanisms are all *incremental* on top of `@nanmicoder/dsh-agent-teams` except #1, which is architectural. If you want one change with the highest ratio of value to risk, it is **#4** (read-only board with cost/agent-hours) — it touches nothing, cannot break anything, and the data already exists. If you want the change that makes the plugin *correct* rather than merely usable, it is **#1** (fencing) — and it is the one thing on this list that `nanmicoder` structurally cannot express today.
