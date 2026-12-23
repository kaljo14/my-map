# Architecture backlog · low priority

**Deferred for the MVP as of 23 December 2026.** There is no active recovery or reliability schedule. Reassess before onboarding users or if operational issues block product testing. Existing access controls and safeguards remain in effect.

The review below is historical. The serving database and backup procedure have changed since 18 December. See the [completed database drill](completed-2026-12.md#database-restore-drill) and the current runbook in `map-infra/docs/postgresql.md`.

Team review · 18 December 2026

This plan covers the whole map stack across `my-map`, `neofyis-geopulse` and `map-infra`. The first goal is to recover the service from a lost host without losing more than a day of data. Establish which database serves users and how much load the Pi can sustain before automating backups.

## Architecture and evidence

- **Client and routing.** The Vue 3 and TypeScript client uses Pinia, MapLibre and Clerk. Nginx forwards authenticated API and tile traffic to separate Envoy proxies. See `my-map/src/main.ts`, `my-map/nginx.conf.template` and `map-infra/apps/frontend/deployment.yaml`. The workspace Compose entry point includes `my-map/docker-compose.yml`. Local guest and review modes must stay local.
- **Data and tiles.** The Go GeoPulse service runs under the historical name `places-scraper`. It applies embedded migrations at startup, registers generated and hand-written HTTP routes and queries PostgreSQL/PostGIS. Martin reads spatial data from the same database. The legacy tileserver is intentionally scaled down. See `neofyis-geopulse/cmd/main.go` and `map-infra/apps/martin/deployment.yaml`.
- **Rentals.** The Address.bg comparison job runs seven times daily on Sofia time against a published snapshot. It neither publishes nor sends notifications. Cadastral candidates require independent review. See `map-infra/apps/places-scraper/rental-shadow.yaml` and `my-map/docs/rental-cadastre-plan.md`.
- **Operations.** Flux reconciles production bundles from main on a single 4 GB Pi running K3s. Host provisioning, credentials, DNS and Cloudflare routing also matter during recovery. See `map-infra/clusters/production/workloads.yaml` and `map-infra/docs/host-recovery.md`. The separate internal documentation site is useful context but can lag deployment manifests.

The review used frontend `9286979`, GeoPulse `117382b` and the locally cached infrastructure `origin/main` at `2fa4cd2`. The infrastructure checkout was a feature branch. Related worktrees represent alternative revisions of the same repository. The December drill is documented separately on `ops/backup-rehearsal` in `docs/postgresql.md`. These are repository observations and historical reports. Verify the running Flux revision, images, database targets and schedules before implementation.

## What changed during discussion

The team initially considered giving rental publication its own priority. The rehearsal report changed the ranking. A Pi backup caused API timeouts and pod restarts, and even an offloaded transfer created pressure. Capacity therefore gets its own workstream. Monitoring must distinguish successful comparisons from fresh published data. Publication stays disabled pending a review and rollback exercise.

The team also separated database recovery from service recovery. The reported off-site restore took 57 seconds on a Mac and checked schema 51, counts and a SQL-generated tile. It did not exercise sign-in, the HTTP API or Martin on a replacement host. Older gap notes also predate Ansible provisioning, active Prometheus and several readiness probes. Build on that work and verify the missing steps.

## Deferred work

Estimates are engineering days. The checks below define completion. Targets are proposals to validate in rehearsal.

### 1. Establish database ownership and disaster recovery · 4–7 days

Infrastructure main points the suspended backup job at the database namespace. The documented serving instance lives in database-restore outside Flux. The rehearsal branch changes the target. Resuming the wrong revision could create apparently successful backups of unrelated data.

Evidence in `map-infra` includes `docs/living-map.md`, `infrastructure/database/backups/settings.env` and `infrastructure/database/backups/cronjob.yaml`.

- [ ] Trace both GeoPulse and Martin to the serving database and volume. Record ownership, change procedure and recovery dependencies. Protect the current volume from replacement and reconcile the intended backup configuration with Git.
- [ ] Verify a current off-site copy of the serving data and independent access to recovery credentials. Validate roles, schema, manual listings, rental history, spatial views and representative counts.
- [ ] Rebuild an isolated replacement using existing host automation. Restore data and access configuration, sign in, load a populated Martin tile and check API data. Time the entire exercise.
- [ ] Demonstrate at most **24 hours of data loss** and **4 hours to restore service**. Enable recurring jobs only after priority 3 passes and backup freshness is monitored.

### 2. Enforce authorization across entry points · 3–6 days

The API proxy verifies Clerk tokens, while its role policy is commented out. Authentication alone does not establish who may import or edit data. Inventory deployed routes before drawing conclusions about actual access.

See `map-infra/apps/places-scraper/envoy-config.yaml`, `neofyis-geopulse/cmd/main.go` and `neofyis-geopulse/internal/handler/rental_review.go`.

- [ ] Define allowed actions for anonymous users, map viewers, data viewers, editors and administrators. Classify read-only POST searches separately from mutations.
- [ ] Enforce permissions at the proxy and application where appropriate. Restrict direct backend access and verify the comparison role can only read required data. Keep shared local review credentials out of production.
- [ ] Test allowed and denied reads, imports, edits and deletes through the deployed routing path. Verify missing and invalid credentials fail and denied writes leave data unchanged.

### 3. Measure Pi capacity before scheduling heavy work · 3–5 days

Use `map-infra/docs/pi-workload-budget.md`, `operations/postgres-performance/audit.sql` and the rehearsal report. Single-replica deployments also make rollout interruptions visible to users.

- [ ] Baseline API and tile p95 latency, errors, memory, I/O pressure, disk headroom, database connections and restarts during representative map use.
- [ ] Test backup transfer, rental comparison and rollout loads individually on a representative isolated stack. Compare offloading and staggered schedules. Set numeric stop thresholds from baseline measurements before testing overlap.
- [ ] Accept only a repeatable schedule with no timeouts or restarts attributable to the workload and latency within agreed limits. If it fails, keep automation paused and evaluate moving work or upgrading the host.

### 4. Detect failures outside the host · 2–4 days

In `map-infra/apps/monitoring`, Prometheus has one replica while Alertmanager and Blackbox have zero in the reviewed main manifests. Verify any external coverage independently.

- [ ] Add an off-host availability check and independent alert delivery. Assign a responder and link each alert to its recovery procedure.
- [ ] Track backup age for the correct database, disk pressure, comparison failures and age of the published dataset separately. Make deliberate publication pauses visible.
- [ ] Simulate a host outage, stale backup and missed comparison. Confirm receipt and recovery notifications even when the Pi cannot report.

### 5. Gate releases on an integrated upgrade and rollback · 4–7 days

The frontend workflow can push a digest to infrastructure main. GeoPulse runs migrations before serving. Independent build checks cannot prove that the images, schema and routing work together.

See `my-map/.github/workflows/docker-publish.yml`, `neofyis-geopulse/.github/workflows/ci.yml` and `map-infra/apps/frontend/deployment.yaml`.

- [ ] Run frontend tests, type checks and build on pull requests alongside relevant backend and manifest checks. Require reviewed promotion of compatible image digests.
- [ ] Upgrade a disposable previous schema with representative data. Verify sign-in, role restrictions, API results and a nonempty tile through the frontend. Add frontend readiness and verify existing API and Martin probes.
- [ ] Prove failed migrations or smoke checks block promotion. Rehearse rollback with compatible images and document when data restoration is required. Measure rollout interruption on the Pi budget.

## Historical estimate · unscheduled

| Window | Work and exit decision |
| --- | --- |
| Week 1 | Inventory the serving database and Flux state, protect the volume, verify an off-site copy, start external uptime checks and capture the load baseline. |
| Weeks 2–3 | Test offloading, enforce permissions and rehearse a replacement host. Schedule backups only with demonstrated headroom and freshness alerts. |
| Weeks 4–5 | Require integrated release checks, rehearse rollback and verify off-host alert delivery through failure drills. |
| Weeks 6–8 | Review publication freshness and comparison differences. Consider a controlled publication only after approval and rollback testing. Use measured headroom to decide on hardware and prioritize maintainability work. |

## Deferred debt

Keep the comparison pilot read-only until reviewers can explain missing, changed and withdrawn offers and recover the previous snapshot. Then consider a limited publication with explicit ownership. Split complex map interactions behind regression tests, bring hand-written API routes under contract checks and refresh documentation against deployed revisions. Defer broad platform changes until the measurements show which constraint matters.
