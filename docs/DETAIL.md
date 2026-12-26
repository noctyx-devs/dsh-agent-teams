# Agent Teams

Agent Teams adds nineteen agent presets to DeepSeek Harness: one master orchestrator, six specialist
team leads, and twelve leaf members. Pick **Master Orchestrator** as the session preset and the master
classifies the request, briefs the right team leads, and returns one consolidated answer.

## What the bundle adds

- **One entry point.** `lead-orchestrator` never does the work itself. It classifies the request,
  routes each piece to a team lead by preset id, gives every lead a self-contained brief (goal,
  deliverable, acceptance criteria, constraints, write scope), starts independent delegations
  together, and integrates the results.
- **Six teams with a fixed roster.** Research, engineering, analysis, design, QA, and documentation.
  Each lead owns its domain, spawns only its own two members, and reports a structured result to the
  master: what was produced, the evidence, and the open risks.
- **Twelve leaf executors.** Members have no delegation tool at all, so the tree cannot grow past the
  roster. Each has a sharp persona, a quality bar, and a fixed output format.
- **One shared task board.** The master mounts the Agent Teams board with `defaultEnabled: true`, so
  the master and every descendant create, claim, and complete tasks in one durable DAG.
- **No shell at the top.** The master has read, search, web, skill, goal, schedule, todo, cordis, and
  presentation tools, but no `pwsh`/`bash` and no background-job tools. It verifies; teams execute.

## Roster

| Preset id | Role | Spawns |
|---|---|---|
| `lead-orchestrator` | Master Orchestrator | the six team leads |
| `team-research` | Research Team Lead | `research-scout`, `research-analyst` |
| `team-engineering` | Engineering Team Lead | `eng-coder`, `eng-reviewer` |
| `team-analysis` | Analysis Team Lead | `analysis-data`, `analysis-model` |
| `team-design` | Design Team Lead | `design-ux`, `design-content` |
| `team-qa` | QA Team Lead | `qa-tester`, `qa-verifier` |
| `team-docs` | Documentation Team Lead | `docs-writer`, `docs-editor` |
| `research-scout` | Source discovery and extraction | none |
| `research-analyst` | Cited synthesis of gathered sources | none |
| `eng-coder` | One scoped implementation plus its checks | none |
| `eng-reviewer` | Read-only diff review, ranked defects | none |
| `analysis-data` | Reproducible data collection and summary | none |
| `analysis-model` | Modeling and stress-testing of conclusions | none |
| `design-ux` | Structure, states, and interaction | none |
| `design-content` | Names, labels, and copy | none |
| `qa-tester` | Check execution and failure reproduction | none |
| `qa-verifier` | Independent re-check of claimed fixes | none |
| `docs-writer` | Drafts one scoped section | none |
| `docs-editor` | Verifies and unifies the document | none |

## How to use it

1. Install the bundle, then open **Plugins** and enable **Agent Teams**.
2. Start a new session and choose **Master Orchestrator** as the preset.
3. Turn on **Use Agent Teams** in the session's model and reasoning menu. The master's preset sets
   `defaultEnabled: true`, so new root sessions start with the board on; the menu shows the current
   state and can turn it off.
4. Give the master the goal and the acceptance criteria. It routes to the leads, tracks the plan on
   the shared board, and reports one consolidated answer. Watch progress on the task board and in
   the subagent conversations.

## Limitations

- **Preset ids only.** The model sees `agent_preset` ids, not descriptions, so a lead's purpose must
  be legible from its id. Misspelled or unavailable ids fail at delegation time, not at load time.
- **Fixed roster.** A lead cannot spawn outside its two members, and members cannot delegate. Adding
  a team means editing the bundle and reinstalling it.
- **One process, one checkout.** Members share the workspace and the filesystem. Write scopes on the
  task board are advisory warnings, not locks: the integrating agent must review the final diff.
- **No shell at the master.** The master cannot run a command itself; verification that needs a
  command goes through a team.
- **Depth is capped.** The master's delegation cap is 3 and each lead's is 2, so the tree is at most
  master, lead, member.
- **Team mode is per root session.** Descendants follow the root's selection; turning it off hides
  the board tools and guidance from later steps without deleting tasks.
- **Not verified here.** The bundle was validated structurally (YAML parse, row shape, package
  existence, allowlist wiring) but not installed or exercised in a live session.
