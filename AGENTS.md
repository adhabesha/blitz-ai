
## ficx agent rules
- Read docs/SPEC.md, only the sections the current phase needs.
- When the user says "next": run the first unfinished phase in docs/PROMPTS.md (status in docs/PROGRESS.md), then stop.
- Search before opening files; never dump lockfiles, bundles or logs.
- Keep existing features, routes and data. Small diffs, no new framework.
- Secrets only in environment variables or encrypted storage; never commit them.
- Work on branch ficx-agent-setup. Each phase: test, update docs/PROGRESS.md (10 lines max), commit, push. Never merge to main without asking.
- Replies under 10 lines, in plain language for a non-developer.
