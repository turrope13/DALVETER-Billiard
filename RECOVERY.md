# Recovery

Original archive remains in the owner-provided Drive folder; verified duplicate in 00_ORIGINAL. Restore exact bytes by SHA-256 from AGENTS.md. Use latest GitHub candidate branch, verify commit and tree before modifications, then `npm ci --ignore-scripts --no-audit --no-fund`, `npm test`, `npm run typecheck`, `npm run build`. Source-only checkpoint excludes node_modules, dist, hidden platform data and logs not expressly reviewed. Use PROJECT_STATE/TASK_QUEUE to resume, never rerun unmodified failed jobs. Check live agent state; no continuous execution guarantee.
