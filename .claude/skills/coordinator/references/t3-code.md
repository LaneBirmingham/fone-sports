# Coordinating in T3 Code

T3's own tool instructions win if they differ from this page.

| To do | Use |
| --- | --- |
| Start a worker | `delegate_task`, `mode: "async"`. Call `orchestrator_capabilities` once first |
| Give a writer its own checkout | `isolation: "worktree"`. Never make the child's worktree in the shell |
| Get a fresh reviewer | a new `delegate_task`, `role: "review"`, its own worktree. Have it start `<branch>-review` from the author's commit, so it can fix small faults |
| Send a worker fixes or a new rule | `t3_thread_send` to its `childThreadId` |
| Stop a worker | `task_cancel` |
| Wait | end your turn; a finished worker wakes this thread |
| Follow a pull request | `watch_pull_request`, from this thread only |

- Workers are children of this thread. Make separate top-level threads only if the
  user asks for them.
- A worktree starts from this checkout's current commit, without uncommitted edits.
  A worker building on another branch needs that branch or commit in its brief.
- Workers use your model and settings unless the user names others.
- When you mention a worker, use its thread link, so the user can open it.

## While the user is away

Only when they ask for work to carry on without them, such as overnight:

- Settle with them what to finish, what may be started after that, and any
  spending limit. Put it in the state file.
- Set one `schedule_task` bound to this thread, every 30 to 60 minutes: restart
  what stalled, land what is ready, start the next queued job. It is a safety net
  for missed wake-ups, not a progress report, so say nothing if all is well.
- Decide what you safely can and note it. Leave the rest as numbered questions.
- Turn the schedule off when the work is done or the user says to wrap up.
