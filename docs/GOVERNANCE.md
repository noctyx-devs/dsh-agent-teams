# Governance

Agent Teams keeps the authority boundary in DeepSeek Harness. The plugin does not
maintain a parallel delegation allowlist and never expands `allowedAgentPresets`.

## Role policies

The preset graph is the source of truth for tool visibility. Specialist presets
mount only the tools required by their remit. The engineering reviewer has
filesystem reads enabled and writes, edits, and patches disabled. The research
scout and documentation writer have narrower tool surfaces; leaf roles do not
receive the user-approval tool and route user-owned decisions through their leads.

## Approval windows

The host plugin listens to DSH's `tools/pre-execute` waterfall and returns
`{ kind: "ask" }` for actions that need a human decision. DSH's native approval
service grants only `allowed-once`; rejection, cancellation, a missing answerer,
or an unavailable approval service fails closed.

Approval is requested for destructive operations (delete/move/rename), external
side effects, persistent Harness configuration changes, protected files such as
credentials and deployment configuration, and destructive shell commands.

Ordinary workspace edits remain under DSH's filesystem sandbox policy. This
avoids prompting twice when DSH already needs approval for a sandbox escalation.

## Audit

The Coordination view reconstructs a readable action timeline from DSH's
persisted Session events:

- tool call and result pairs, with the actor, action summary, returned excerpt,
  and outcome;
- approval requests, including the reason presented to the human;
- the matching one-shot approval outcome.

The panel keeps a bounded recent window per active team Session. The underlying
Session event history remains the durable record; the panel is a recent view,
not a second audit database. Returned text is shortened and common credential
patterns are redacted before display.

## Boundaries and remaining work

- The closed `allowedAgentPresets` graph is unchanged.
- No agent can widen its own delegation boundary at runtime.
- The approval hook can ask for a decision or delegate; it cannot grant a
  permission itself.
- A missing approval channel is a denial, not an implicit approval.
- DSH's task-board `writeScopes` remain advisory; the filesystem sandbox
  enforces workspace boundaries, not per-task path lists. Per-task path
  enforcement is not implemented here.
- Model-class pinning remains under DSH's model-selection configuration; this
  plugin does not add a model-routing restriction.
- In-app role authoring (draft preset + roster entry, confirm, write, reload)
  remains unimplemented. A new preset must not widen the master's
  `allowedAgentPresets` automatically.

[executed on device: DESKTOP-ID0FINK (0a0098c4-e591-481f-9230-e5341aae73e2)]