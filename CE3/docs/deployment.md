# CE3 deployment and merge runbook

## Pre-merge
- Open the pull request from the fork into upstream main. Select **Create a merge commit** to preserve individual commit hashes. Do not squash.
- Require the final GitHub Actions run to pass; inspect the npm audit steps individually and review browser screenshots.
- Record the currently deployed commit and settings in Netlify and Render. Do not copy production secrets into previews or GitHub.
- Verify existing Atlas connectivity and backups. No database migration or credential rotation is required by the folder move; index creation should be monitored. The backend audit currently flags critical MongoDB driver advisories; upgrading Mongoose to a new major version requires separate compatibility tests and is a release blocker to review.
- Confirm upstream main has not changed incompatibly before merging.

## Netlify (existing frontend)
- Keep the existing site, production branch main, and upstream repository.
- Root netlify.toml is authoritative: base CE3, command npm ci --include=dev && npm run build, publish dist relative to base.
- Clear any stale package directory or conflicting UI overrides; check resolved configuration in the build log.
- Preserve the /api/* and /uploads/* proxy rules and SPA fallback.
- Use an approved Deploy Preview to test the branch before promoting. Fork previews may require approval. Do not create or modify real user records using a preview pointed at production.
- Keep environment variables and existing URL. Node 24 is selected by the repository config. Check that no stale dashboard override or NODE_ENV setting prevents frontend dependency installation.

## Render (existing API)
- Keep the existing service and database, not a second production service.
- If Blueprint-managed, confirm the root render.yaml is the selected Blueprint and sync its rootDir CE3/server after the merge.
- If dashboard-managed, set Root Directory to CE3/server, Build Command npm ci --omit=dev, Node version 24.x, Start Command npm start, Health Check Path /api/health.
- Coordinate the root directory change with the merge; the old commit has server/ and the new commit has CE3/server/. Temporarily disable auto-deploy if needed. Do not deploy the old commit with the new source directory.
- Preserve MONGODB_URI, JWT_SECRET, FRONTEND_ORIGIN, STORAGE_DRIVER, GRIDFS_BUCKET_NAME, PUBLIC_BASE_URL and existing service settings. Do not regenerate JWT_SECRET.
- Deploy the new commit; confirm the health check reports status ok and db up before testing the frontend.
- Re-enable auto-deploy after verification using After CI Checks Pass (also set in the Blueprint).

## CI deployment parity
CI parses both root configuration files, verifies their paths and redirect ordering, runs the exact Netlify build, installs only Render production dependencies, and starts the API via npm start in CE3/server with NODE_ENV=production and disposable MongoDB. This does not access hosting dashboards.

## Post-deploy smoke
1. Run `node CE3/scripts/check-deployment.mjs` from the repository root. It makes read-only health and SPA checks against the existing URLs. Both health endpoints must report HTTP 200 and db up.
2. Open landing page and refresh /login.html, /dashboard.html, /room.html and other SPA routes.
3. Use designated test accounts to check login, doubt creation/claim/reply, notifications, session chat/code, and allowed media upload/download.
4. Confirm the actual deployed Git SHA in both dashboards. CI proves the test environment, not production.
5. If a deployment fails, roll back both affected services to their last good deployment and restore old source-directory settings if redeploying an old commit.

## References
- GitHub merge methods: https://docs.github.com/en/pull-requests/reference/pull-request-merges
- Netlify monorepos: https://docs.netlify.com/build/configure-builds/monorepos/
- Netlify deploy previews: https://docs.netlify.com/deploy/deploy-types/deploy-previews/
- Render monorepos: https://render.com/docs/monorepo-support
- Render Blueprint specification: https://render.com/docs/blueprint-spec
- Render rollback: https://render.com/docs/rollbacks
