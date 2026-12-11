# Deploy automatically from main

The **Deploy Vercel Preview** workflow uses the exact SHA from a successful **Verify** run triggered by a push to `main`. An older run skips deployment once a newer commit is on `main`. Failed verification blocks deployment. The workflow waits for a Preview build, checks that the deployment challenges an unauthenticated request, and moves the protected demo alias to the verified deployment, and records both URLs and the SHA in the Actions summary. Rerun Verify on the current `main` SHA to retry.

Use the GitHub environment `vercel-preview`, restricted to `main`. Store a project-scoped Vercel access token as the `VERCEL_TOKEN` environment secret and set `VERCEL_ORG_ID` `VERCEL_PROJECT_ID`, `VERCEL_TEAM_SLUG`, and `VERCEL_PREVIEW_ALIAS` as environment variables. Point the alias at a protected Preview before enabling the workflow and set `DESK_HOSTED_DEMO_HOST` to the same hostname in Vercel Preview. Rotate the token before expiry. The repository disables Vercel’s native Git deploys so GitHub Actions controls automatic deployment even if the project is connected to Git later.

When ready to release, open the verified deployment in Vercel and select **Promote to Production**. Vercel rebuilds with the Production environment settings. Apply the existing release checks before promotion.
