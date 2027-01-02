# Repository Workflow

- For every task that changes project files, run the relevant validation, inspect the final diff, then create a Git commit and push it to the current branch's configured upstream before reporting completion.
- Stage only changes in scope for the current task. Do not include unrelated user changes or secrets such as `.env`, service-account keys, or credentials.
- If there is no configured upstream, the push is rejected, or the user explicitly asks not to commit or push, report the blocker and do not rewrite history or force-push.
