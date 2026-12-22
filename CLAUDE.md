## Agent Team

The following sub-agents are defined in `.claude/agents/`. Delegate implementation work to them — do not implement directly in the main session. See [`docs/multiAgentDesign.md`](docs/multiAgentDesign.md) for the design rationale and [`docs/buildPlan.md`](docs/buildPlan.md) for slice sequencing and status.

**Defer to sub-agents by default.** The main session should hand off work to the appropriate sub-agent(s) rather than doing it directly, including edits, research, and design iteration — not just initial implementation. This applies to follow-up work and revisions to an agent's own prior output, too: send corrections back to the agent that produced it so it can iterate, rather than the main session patching the file itself. Only do the work directly in the main session when the user explicitly asks for that.

**No sub-agent may run `git commit` (or `git push`) unless the user has explicitly asked for a commit in that specific instance.** Writing/editing files is fine; committing is not implied by "implement this" or "update this document" — the user reviews and commits themselves. If a sub-agent's task naturally produces something worth committing, it should say so in its report and let the coordinator (main session) relay that to the user, not commit on its own initiative.

**Exception: the main session may edit `.claude/agents/*.md` agent definitions directly**, without delegating. The main session is responsible for the agent team's functioning and execution (routing, prompting, catching gaps like a missing skill reference), so fixing the definitions themselves is main-session work, not project work — unlike everything else in this rule, which covers application code, project docs, and product content.

**Design/architecture documents describe current state, not a change log.** Documents such as `docs/multiAgentDesign.md`, `docs/buildPlan.md`, `docs/solutionArchitecture.md`, and slice-specific design notes (e.g. `docs/implementation/slice1a-design-note.md`) must always read as one coherent, internally consistent statement of the current design — never as a growing sequence of appended updates that contradict or duplicate earlier sections. When a decision changes or a question is resolved:
- Edit the existing section in place so it reflects only the current answer — remove or rewrite stale "open question" / "TBD" wording rather than leaving it next to a newer note that contradicts it.
- Do not add a dated "changes incorporated on X" subsection as the mechanism for recording an update — that is the append-only anti-pattern to avoid. These documents are stored in git, so history is already preserved there; the document itself only needs to state where things currently stand.
- The one exception is an explicit, clearly-labeled historical/background log section (e.g. a "conversation" or "decision log" section called out as such) — appending is acceptable there, by design, since its whole purpose is to preserve prior reasoning for context. Everything outside that section must stay current-state-only.
- A reader with no context on the revision history should be able to read the document top-to-bottom and understand only the current, agreed design — not need to reconcile multiple layers of edits to figure out what's actually true now.

**Each project document has exactly one owner and one job — don't duplicate content across them.** State a conclusion in the document that owns it, then link to it from anywhere else that needs to reference it; never restate the reasoning or the resolved detail in a second document.

| Document | Owner | Scope | Must NOT contain |
|---|---|---|---|
| `docs/buildPlan.md` | `project-owner` | Slice sequencing, status, which agents are involved per slice, Definition of Done checklists — high level, links out for detail | Design rationale, conversation history, or resolved-question text — link to the relevant slice design note instead |
| `docs/implementation/sliceNx-design-note.md` (one per slice/sub-slice, e.g. `docs/implementation/slice1a-design-note.md`; `docs/implementation/` also holds each slice's test plans and supporting notes, owned by their authoring agent) | `solution-architect` (facilitating whichever agents held the conversation) | The detailed decisions, tradeoffs, and conversation for that one slice | Cross-slice principles that outlive the slice — promote those to `solutionArchitecture.md` instead of leaving the only copy here |
| `docs/solutionArchitecture.md` | `solution-architect` | The current durable architecture — states what the architecture is, concisely, plus a terse decision log; both the initial high-level direction and the living record of what's actually been built | Re-deriving *why* a decision was made — link to the slice design note that produced it instead of restating its reasoning |
| `docs/multiAgentDesign.md` | main session / human | Agent team design rationale (why this team shape) | Slice content or architecture content |
| `docs/KitsuneKollective_PRD.md` | human-authored | Original product requirements and target architecture | Anything `solutionArchitecture.md` has since superseded — note the supersession there rather than editing the PRD to match |

Every document above should open with a one-line header stating its owner and scope (and a "for detailed rationale, see X" pointer where relevant) so this is visible in the file itself, not just remembered.

### Tier 1 — Strategic

| Agent | File | Purpose |
|---|---|---|
| project-owner | `.claude/agents/strategic/project-owner.md` | Sequences the backlog and slices, coordinates all agents |
| solution-architect | `.claude/agents/strategic/solution-architect.md` | Cross-specialist technical authority, resolves disagreements |
| osa-compliance-specialist | `.claude/agents/strategic/osa-compliance-specialist.md` | Translates OSA statute into acceptance criteria and sign-off |
| oauth-oidc-jwt-specialist | `.claude/agents/strategic/oauth-oidc-jwt-specialist.md` | Protocol/standards authority for ACR/AMR/scope/JWT |
| testing-strategist | `.claude/agents/strategic/testing-strategist.md` | TDD strategy and test-completeness gating |
| pokemon-anime-content-specialist | `.claude/agents/strategic/pokemon-anime-content-specialist.md` | Content authenticity and tier classification |

### Tier 2 — Implementation

| Agent | File | Purpose |
|---|---|---|
| storefront-engineer | `.claude/agents/implementation/storefront-engineer.md` | Next.js storefront UI, API routes, middleware |
| mcp-server-engineer | `.claude/agents/implementation/mcp-server-engineer.md` | FastMCP standalone server, agentic tool access control |
| auth0-specialist | `.claude/agents/implementation/auth0-specialist.md` | Auth0 tenant config, Post-Login Actions, token issuance |
| persona-specialist | `.claude/agents/implementation/persona-specialist.md` | withpersona.com integration |
| connectid-specialist | `.claude/agents/implementation/connectid-specialist.md` | ConnectID integration |
| deployment-manager | `.claude/agents/implementation/deployment-manager.md` | Deployment across all stacks |
