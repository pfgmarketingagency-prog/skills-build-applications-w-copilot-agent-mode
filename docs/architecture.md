# OctoFit Tracker architecture

OctoFit Tracker is a three-tier application for a school fitness program. The starter code includes API contracts and intentionally incomplete implementation points so you can use GitHub Copilot agent mode in a test-driven loop.

![Three-tier OctoFit architecture](../.github/images/octofit-architecture.svg)

## Tier boundaries

- **Presentation tier**: React 19, Vite, React Router, Bootstrap, and a shared API client in `octofit-tracker/frontend/src`.
- **Logic tier**: Express and TypeScript routes/services in `octofit-tracker/backend/src` expose `/api/*` behavior on port `8000`.
- **Data tier**: Mongoose models and seed data in `octofit-tracker/backend/src/models` and `src/scripts/seed.ts` persist to MongoDB on port `27017`.

## Ports and environment rules

- MongoDB: `27017`
- Express API: `8000`
- Vite frontend: `5173`
- The browser calls relative `/api` paths. Vite proxies them to `http://localhost:8000`, so the unauthenticated API port stays private in Codespaces. `VITE_API_BASE_URL` can override the base URL.

## API contract

| Capability | Method and path | Expected behavior |
| --- | --- | --- |
| Activity tracking | `GET /api/activities`, `POST /api/activities` | List and create valid activity records. POST accepts `userId`, `teamId`, `type`, and `minutes`; `userId` and `teamId` must be well-formed IDs for an existing user and team; otherwise respond with a deliberate 4xx (never a 500 from a cast error). A created activity stores the submitted `user`, `team`, `type`, and `minutes` plus computed `points` and `occurredAt`. |
| Teams | `GET /api/teams`, `POST /api/teams` | List and create teams with members. Created and listed teams keep the submitted `name` and `mascot`. Reject a team without a name with `400`. |
| Leaderboard | `GET /api/leaderboard` | Return teams ordered by the sum of their activity points, highest first. Each entry has `teamName`, `totalPoints`, and a 1-based `rank`. |
| Workout suggestions | `GET /api/workouts/suggestions/:userEmail` | Recommend workouts from recent activity patterns for the matching seeded user's email address. The first suggestion's `focus` matches that user's goal or recent activity, with a `reason` explaining why. An email with no matching user returns a deliberate 4xx (for example, `404`). |

## Implementation decisions

- Presentation tier decision: Implement the route components in `octofit-tracker/frontend/src/components/Activities.tsx`, `Teams.tsx`, `Leaderboard.tsx`, and `Workouts.tsx` using the shared `getJson` helper in `octofit-tracker/frontend/src/api/client.ts`. Keep loading, success, empty, and error presentation in these components, and preserve `App.tsx` routing and Bootstrap/accessible markup. Use an accessible `role="status"` element while requests are pending and a `role="alert"` element for fetch failures. Render meaningful empty text for no activities, no teams, no leaderboard rankings/scores, or no workout suggestions. The workouts view will request `/api/workouts/suggestions/mona%40example.com` through the shared client.
- Logic tier decision: Complete `octofit-tracker/backend/src/services/octofitService.ts` as the explicit business layer and keep thin `/api/*` handlers in `octofit-tracker/backend/src/routes/api.ts`. Return model or reference validation failures with a deliberate 4xx status through `createApp.ts`'s existing error middleware rather than allowing malformed ObjectIds or missing records to become cast errors or 500 responses. Services will expose stable response shapes for activities, teams, leaderboard entries, and workout suggestions.
- Data tier decision: Add required Mongoose validation in `octofit-tracker/backend/src/models/User.ts`, `Team.ts`, `Activity.ts`, and `Workout.ts`. Users require meaningful `name`, `email`, and `fitnessGoal`; teams require `name`, `mascot`, and default `members` to an array; activities require `user`, `team`, `type`, `minutes`, `points`, and `occurredAt`; workouts require `title`, `focus`, `minutes`, and `difficulty`. Update `octofit-tracker/backend/src/scripts/seed.ts` to use stable upserts, preserve sentinel records and their previous team memberships, move the demo Mona fixture to Octocats, remove Mona from any previous demo team, and reconcile seeded activities/workouts without clearing collections.
- Activity tracking approach: `GET /api/activities` lists valid activity records and `POST /api/activities` accepts `userId`, `teamId`, `type`, and `minutes`. `createActivity` must validate empty or malformed input, reject malformed or nonexistent user/team ObjectIds with a 4xx, compute positive `points`, set `occurredAt`, and store the user/team references plus submitted type and minutes. Invalid submissions must create no activity.
- Team management approach: `GET /api/teams` lists teams and `POST /api/teams` validates and creates teams with `name`, `mascot`, and `members`. Missing `name` and missing required schema fields must return `400`; successful team responses keep the submitted name and mascot and expose member ObjectIds as listed in the contract.
- Leaderboard approach: `GET /api/leaderboard` aggregates `Activity` points by team, returns entries ordered highest total first, and includes `teamName`, `totalPoints`, and a 1-based `rank`. Missing activity or team data yields an empty leaderboard rather than a server failure.
- Workout suggestions approach: `GET /api/workouts/suggestions/:userEmail` finds the matching user, rejects an unknown email with a deliberate 4xx such as `404`, and selects workout suggestions that match the user's `fitnessGoal` or recent activity focus. Mona's run activity should lead with endurance/Intervals content and a run/endurance/activity reason; Hubot's strength goal/activity should lead with Strength Circuit content and a strength/activity reason.

## Test plan

- Data-tier command: `npm run test:data --prefix octofit-tracker/backend`
  - The baseline is 4 failed and 1 passed data contract test: the failures show missing required Mongoose fields for `User`, `Team`, `Activity`, and `Workout`; the seed contract already passes, including sentinel preservation and idempotent representative seed behavior.
- API command: `npm run test:api --prefix octofit-tracker/backend`
  - The baseline is 4 failed API contract tests: activity and team input currently return `501` instead of deliberate 4xx responses, leaderboard aggregation returns no entries, and workout suggestions do not match Mona's endurance/run pattern or Hubot's strength pattern.
- Frontend command: `npm test --prefix octofit-tracker/frontend`
  - The baseline is 15 failed presentation contract tests: each route still shows `"Implementation pending"` and therefore misses API data, a loading `role="status"`, empty text, an API failure `role="alert"`, and Mona's workout URL request.
- Backend build command: `npm run build --prefix octofit-tracker/backend`
  - Run after the data and API contracts pass to verify TypeScript, Express, Mongoose, and service/route wiring compile end to end.
- Frontend build command: `npm run build --prefix octofit-tracker/frontend`
  - Run after the frontend contract passes to verify React 19, Vite, React Router, the shared API client, and all capability components compile for production.
