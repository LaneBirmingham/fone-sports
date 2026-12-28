# Coordinating in GitHub Copilot

Start it with `/coordinator` and the outcome you want. Features differ by surface,
version and company policy, so use what this session really has.

| To do | Copilot CLI | VS Code |
| --- | --- | --- |
| Start a worker | the `task` tool, in the background if offered | the subagent tool |
| Run several at once | several background tasks; the user can also turn on `/fleet` | several subagents in one step |
| See or stop workers | `/tasks` (typed by the user) | in the chat view |
| Hand over a whole job | `/delegate` (typed by the user) opens a pull request from the cloud | a cloud agent session, if allowed |

- **Subagents share your checkout.** For writers side by side, make the worktrees
  yourself and give each worker its absolute path:
  `git worktree add ../<repo>-<job> -b <branch> <base>`. Tell it to work only
  there. If permissions block that folder, the CLI user can allow it with `/add-dir`;
  otherwise run writers one at a time.
- **Workers may block you.** Where there is no background mode, tell the user
  before a long batch, and keep batches short enough to answer between them.
- **Nothing wakes you after the session ends.** The state file is how the next
  session picks up: "continue as coordinator" is enough to resume from it.
- **No subagents at all?** Do the jobs in order yourself, a branch each. For a fresh
  review, ask the user to open a new session on the diff.
- **Company rules come first.** Use only approved models, tools and services. Follow
  the repo's instructions, branch protection and required reviewers, and stop at an
  open pull request unless told to merge.
