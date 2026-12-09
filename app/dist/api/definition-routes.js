import { inMemoryEvidenceMutation } from "../define/evidence-mutation.js";
import { DefinitionError, JourneyHasAnswersError, archive, becomesAutomated, currentVersion, define, isJourney, journeyFrom, resolveScope, revise, unarchive } from "../define/definition.js";
import { DefinitionConflict } from "../define/store.js";
import { SetupError, ready, resumeAt, standingOf, troubles } from "../define/setup.js";
import { preflight } from "../define/preflight.js";
//#region server/api/definition-routes.ts
const NO_STORE = "This installation is not keeping assessment definitions, so there is nowhere to put one. Bind a database and restart, and the definitions you create will survive a deploy.";
const NO_DRAFTS = "This installation is not keeping unfinished assessments, so leaving this page loses what you have written. Bind a database and restart, and you will be able to come back to it.";
const ANSWERS_UNREADABLE = "The answers recorded against this assessment could not be read, so whether it can become automated is not known. Nothing was changed. Retry, and check the database connection if it keeps failing.";
/**
* A lookback the preview passes to `resolveScope` and that `resolveScope` never reads.
*
* The signature takes a whole `Measurement` because the scope resolution belongs with the definition
* and not with the preview, and widening it to take a scope alone would be a change to the domain to
* suit one caller. One is used rather than thirty so that a reader who goes looking cannot mistake it
* for a default the preview is applying.
*/
const MIN_LOOKBACK_FOR_PREVIEW = 1;
/**
* Answers with a refusal this route decided on, and closes the act with the same word.
*
* These are the refusals a gate cannot make: the id is unknown, the version is stale. They are not
* failures of the app and they are not the gate turning somebody away — they are an act that was
* permitted and did not happen, which is what `failed` means in `AuditOutcome`.
*
* The body's `error` doubles as the audit reason, and that is the whole point of the helper. Two
* vocabularies for one refusal drift apart, and the one that drifts unnoticed is the one in the log,
* because nobody reads it until the day it matters. `settle` would catch a missed close and write
* `http-404`; this is what makes the row say `unknown-definition` instead.
*/
async function refuse(response, act, status, error, message, extra = {}) {
	await act.failed(error);
	response.status(status).json({
		error,
		message,
		...extra
	});
}
function registerDefinitionRoutes(app, options) {
	const now = options.now ?? (() => /* @__PURE__ */ new Date());
	const newId = options.newId ?? (() => crypto.randomUUID());
	/**
	* Every definition, with its full version history.
	*
	* Archived ones included. The picker filters them out of what a new run may start from, but the
	* list is also how somebody finds last quarter's assessment to see what it covered, and an
	* archived definition is exactly the one they are looking for.
	*/
	app.get("/api/definitions", async (_request, response) => {
		const store = options.definitions;
		if (store == null) {
			response.json({
				definitions: [],
				durable: false,
				storage: NO_STORE
			});
			return;
		}
		try {
			const definitions = await store.all();
			response.json({
				definitions: definitions.map(present),
				durable: store.durable,
				...options.definitionStorage != null ? { storage: options.definitionStorage } : {}
			});
		} catch (cause) {
			options.respondToFailure(response, cause);
		}
	});
	app.post("/api/definitions", async (request, response) => {
		const store = options.definitions;
		if (store == null) {
			response.status(503).json({
				error: "definitions-unavailable",
				message: NO_STORE
			});
			return;
		}
		let act;
		try {
			const permission = await options.permitted(request, response, "definition.create");
			const { actor } = permission;
			act = permission.act;
			const draft = draftFrom(request.body);
			measurable(draft.measurement, options);
			targetable(draft.targets, options);
			const definition = define(draft, newId(), now(), actor);
			await store.create(definition);
			await act.performed({
				kind: "definition",
				id: definition.id
			});
			await forget(options, actor, void 0);
			response.status(201).json(present(definition));
		} catch (cause) {
			await act?.failed(cause);
			respond(response, cause, options);
		}
	});
	/**
	* A revision, as a new version rather than an edit.
	*
	* The version number the author last saw is required in the body, and that is the concurrency
	* control. Two people revising from the same read both send 1, the first append lands as 2, and
	* the second is told it is working from a stale copy — rather than the last write silently
	* standing and the other author's change disappearing from an audit record.
	*/
	app.post("/api/definitions/:id/versions", async (request, response) => {
		const store = options.definitions;
		if (store == null) {
			response.status(503).json({
				error: "definitions-unavailable",
				message: NO_STORE
			});
			return;
		}
		let act;
		try {
			const id = request.params.id ?? "";
			const permission = await options.permitted(request, response, "definition.revise", { target: {
				kind: "definition",
				id
			} });
			const { actor } = permission;
			act = permission.act;
			await (await (options.withDefinitionEvidenceMutation ?? inMemoryEvidenceMutation)(id, async () => {
				const existing = await store.get(id);
				if (existing == null) return () => refuse(response, permission.act, 404, "unknown-definition", `No assessment with id ${id}.`);
				const body = asObject(request.body);
				const from = body.fromVersion;
				if (typeof from !== "number" || !Number.isInteger(from)) throw new DefinitionError("A revision has to say which version it was made from, so a change made against a copy somebody else has already replaced can be refused rather than applied.");
				const current = currentVersion(existing);
				if (from !== current.version) return () => refuse(response, permission.act, 409, "stale-definition", `This was revised from version ${String(from)}, and version ${String(current.version)} is now current — ${current.createdBy} changed it. Re-read it and decide against what they changed.`, { currentVersion: current.version });
				const revision = revisionFrom(body);
				if (revision.measurement != null) measurable(revision.measurement, options);
				targetable(revision.targets, options);
				let answers;
				if (becomesAutomated(existing, revision)) try {
					answers = await options.answersOnRecord?.(id) ?? [];
				} catch {
					return () => refuse(response, permission.act, 503, "attestations-unavailable", ANSWERS_UNREADABLE);
				}
				const revised = revise(existing, revision, now(), actor, answers);
				const added = revised.versions.at(-1);
				if (added == null) throw new DefinitionError("The revision produced no version.");
				await store.appendVersion(id, added);
				return async () => {
					await permission.act.performed({
						kind: "definition",
						id
					});
					await forget(options, actor, id);
					response.status(201).json(present(revised));
				};
			}))();
		} catch (cause) {
			await act?.failed(cause);
			respond(response, cause, options);
		}
	});
	app.post("/api/definitions/:id/archive", async (request, response) => {
		const store = options.definitions;
		if (store == null) {
			response.status(503).json({
				error: "definitions-unavailable",
				message: NO_STORE
			});
			return;
		}
		let act;
		try {
			const id = request.params.id ?? "";
			const target = {
				kind: "definition",
				id
			};
			act = (await options.permitted(request, response, "definition.archive", { target })).act;
			const existing = await store.get(id);
			if (existing == null) {
				await refuse(response, act, 404, "unknown-definition", `No assessment with id ${id}.`);
				return;
			}
			const at = now();
			await store.archive(id, at);
			await act.performed(target);
			response.json(present(archive(existing, at)));
		} catch (cause) {
			await act?.failed(cause);
			respond(response, cause, options);
		}
	});
	/**
	* Put an archived definition back.
	*
	* Its own route and its own audited action rather than a flag on the archive route, because the two
	* are different acts and the log is read to answer "who closed this". `POST /archive` with
	* `{ archived: false }` records one action for both and leaves that question needing the body of
	* every event to answer it.
	*
	* Reopening something already open succeeds rather than 409s. The button only appears on an archived
	* row, so the way to arrive here is a double submit or a stale page, and in both the caller wants
	* the definition open and it is. Refusing would report a failure for a state the caller asked for.
	*/
	app.post("/api/definitions/:id/unarchive", async (request, response) => {
		const store = options.definitions;
		if (store == null) {
			response.status(503).json({
				error: "definitions-unavailable",
				message: NO_STORE
			});
			return;
		}
		let act;
		try {
			const id = request.params.id ?? "";
			const target = {
				kind: "definition",
				id
			};
			act = (await options.permitted(request, response, "definition.unarchive", { target })).act;
			const existing = await store.get(id);
			if (existing == null) {
				await refuse(response, act, 404, "unknown-definition", `No assessment with id ${id}.`);
				return;
			}
			await store.unarchive(id);
			await act.performed(target);
			response.json(present(unarchive(existing)));
		} catch (cause) {
			await act?.failed(cause);
			respond(response, cause, options);
		}
	});
	/**
	* Whether this assessment can run as the caller, before anyone runs it.
	*
	* A mutation gate on a route that changes nothing, deliberately. It executes statements against the
	* customer's warehouse as the caller, which is the same authority a scan needs and not something a
	* reader of the app should be able to spend on their behalf.
	*/
	app.post("/api/definitions/:id/preflight", async (request, response) => {
		const store = options.definitions;
		if (store == null) {
			response.status(503).json({
				error: "definitions-unavailable",
				message: NO_STORE
			});
			return;
		}
		if (options.probeFor == null || options.sources == null) {
			response.status(503).json({
				error: "preflight-unavailable",
				message: "This installation has no SQL warehouse bound, so there is nothing to check the grants against. Bind one and the preflight will run."
			});
			return;
		}
		let act;
		try {
			const id = request.params.id ?? "";
			const target = {
				kind: "definition",
				id
			};
			const permission = await options.permitted(request, response, "definition.preflight", { target });
			const { actor } = permission;
			act = permission.act;
			const definition = await store.get(id);
			if (definition == null) {
				await refuse(response, act, 404, "unknown-definition", `No assessment with id ${id}.`);
				return;
			}
			const measurement = currentVersion(definition).measurement;
			const { checks, signals } = options.sources(measurement);
			const latest = await options.store.latest();
			const directory = latest == null ? void 0 : directoryFrom(latest.estate);
			const unreadable = directory == null ? latest?.estate.undeterminedReason : void 0;
			const result = await preflight({
				definition,
				identity: actor,
				checks,
				signals,
				...directory != null ? { directory } : {},
				...unreadable != null ? { directoryUnreadable: unreadable } : {}
			}, options.probeFor(request, actor), now());
			await act.performed(target);
			response.json({
				...presentPreflight(result),
				...latest != null ? { scopeAsOf: latest.startedAt.toISOString() } : {}
			});
		} catch (cause) {
			await act?.failed(cause);
			respond(response, cause, options);
		}
	});
	/**
	* Everything the caller has part-written, with what is left to do on each.
	*
	* Gated, and gated on a read, which is the one place in this file that needs saying. The gate is
	* not protecting the app from a write here — it is establishing *whose* drafts these are from an
	* identity the app verified rather than from a header the caller set. A draft holds a scope
	* somebody is part-way through proposing and has not shown anyone, and handing one to whoever
	* asserts the right email would be a disclosure this app has no reason to risk to save a round
	* trip on a page nobody loads in a loop.
	*
	* The list rather than one draft, because the page needs it: an author with an unfinished revision
	* of last quarter's assessment should be told so where the assessments are, not only after
	* navigating into the one they happened to remember.
	*/
	app.get("/api/definitions/drafts", async (request, response) => {
		const store = options.drafts;
		if (store == null) {
			response.json({
				drafts: [],
				durable: false,
				storage: NO_DRAFTS
			});
			return;
		}
		let act;
		try {
			const permission = await options.permitted(request, response, "draft.read");
			const { actor } = permission;
			act = permission.act;
			const drafts = await store.mine(actor);
			await act.performed();
			response.json({
				drafts: await Promise.all(drafts.map((draft) => presentDraft(draft, options))),
				durable: store.durable,
				...options.definitionStorage != null ? { storage: options.definitionStorage } : {}
			});
		} catch (cause) {
			await act?.failed(cause);
			respond(response, cause, options);
		}
	});
	/**
	* Keeps what has been written so far.
	*
	* A `PUT` rather than a `POST` because it is idempotent by design: the key is the author and the
	* target, so saving twice leaves one draft rather than two. The author is taken from the gate and
	* never from the body — a draft that could name its own owner would be a draft one caller could
	* write into another's list.
	*
	* Nothing here is validated into a definition. That is the point of a draft: a lookback of nothing
	* and a name of nothing are legitimate states to be in half way through, and the response says
	* what is still missing rather than refusing to remember it.
	*/
	app.put("/api/definitions/drafts", async (request, response) => {
		const store = options.drafts;
		if (store == null) {
			response.status(503).json({
				error: "drafts-unavailable",
				message: NO_DRAFTS
			});
			return;
		}
		let act;
		try {
			const permission = await options.permitted(request, response, "draft.save");
			const { actor } = permission;
			act = permission.act;
			const draft = draftContentFrom(request.body, actor, now());
			await store.save(draft);
			await act.performed(draft.definitionId != null ? {
				kind: "definition",
				id: draft.definitionId
			} : void 0);
			response.json(await presentDraft(draft, options));
		} catch (cause) {
			await act?.failed(cause);
			respond(response, cause, options);
		}
	});
	/**
	* Throws away what has been written.
	*
	* Deleted rather than marked abandoned, unlike everything else this app stores. Nothing references
	* a draft, so nothing dangles — and a draft kept after its author decided against it means the
	* wizard offers to resume work they walked away from, every time they visit.
	*/
	app.delete("/api/definitions/drafts", async (request, response) => {
		const store = options.drafts;
		if (store == null) {
			response.status(503).json({
				error: "drafts-unavailable",
				message: NO_DRAFTS
			});
			return;
		}
		let act;
		try {
			const permission = await options.permitted(request, response, "draft.discard");
			const { actor } = permission;
			act = permission.act;
			const of = targetFrom(request.query.for);
			await store.discard(actor, of);
			await act.performed(of != null ? {
				kind: "definition",
				id: of
			} : void 0);
			response.status(204).end();
		} catch (cause) {
			await act?.failed(cause);
			respond(response, cause, options);
		}
	});
	/**
	* What a scope would cover, before it is saved.
	*
	* A `POST` for a read, which wants a reason. The alternative was a `GET` with the workspace ids in
	* the query string, and an account with five hundred workspaces selected puts eight kilobytes
	* there — past what some proxies in front of this app will forward, and the failure would be a
	* preview that worked for small estates and broke for exactly the large ones that need it.
	*
	* Resolved against the last scan's directory rather than a live read, and `asOf` says when that
	* was. A live read means a second path into the collector, and the place a live check belongs is
	* the preflight — which is a separate action because it spends the customer's warehouse.
	*/
	app.post("/api/definitions/scope", async (request, response) => {
		let act;
		try {
			act = (await options.permitted(request, response, "scope.preview")).act;
			const scope = scopeFrom(asObject(request.body).scope);
			const latest = await options.store.latest();
			const directory = latest == null ? void 0 : directoryFrom(latest.estate);
			if (directory == null) {
				response.json({
					assessed: [],
					omitted: [],
					outOfScope: 0,
					complete: false,
					description: "What this scope covers is not known yet, because nothing has read the account directory to hold it against.",
					...latest != null ? { asOf: latest.startedAt.toISOString() } : {},
					unavailable: latest == null ? "No scan has run yet, so there is no account directory to resolve this scope against. Run one, and this will say what the scope covers." : latest.estate.undeterminedReason ?? "The last scan could not read the account directory, so there is nothing to resolve this scope against."
				});
				return;
			}
			const resolution = resolveScope({
				scope,
				lookbackDays: MIN_LOOKBACK_FOR_PREVIEW
			}, directory);
			const named = {
				assessed: resolution.assessed.map((workspace) => ({
					workspaceId: workspace.workspaceId,
					name: workspace.name
				})),
				omitted: resolution.omitted.map((workspace) => ({
					workspaceId: workspace.workspaceId,
					...workspace.name != null ? { name: workspace.name } : {},
					reason: workspace.reason
				})),
				outOfScope: resolution.outOfScope.length,
				complete: resolution.complete,
				description: resolution.description,
				...latest != null ? { asOf: latest.startedAt.toISOString() } : {}
			};
			await act.performed();
			response.json(named);
		} catch (cause) {
			await act?.failed(cause);
			respond(response, cause, options);
		}
	});
	/**
	* The workspaces a definition can name, and whether an assessment could cover each.
	*
	* The last scan's directory is reused when there is one, with the date it was read. A fresh install
	* has no such record, so it issues the collector's one bounded directory statement on demand. It
	* does not start a scan: the reader must be able to choose a narrow scope before any scan begins.
	*/
	app.get("/api/workspaces", async (request, response) => {
		try {
			const latest = await options.store.latest();
			if (latest == null) {
				const current = await options.currentDirectory?.(request);
				if (current?.directory == null) {
					response.json({
						workspaces: [],
						...current != null ? { asOf: current.asOf.toISOString() } : {},
						unavailable: current?.unavailable ?? "No scan has run yet, and this installation cannot read the account directory on demand."
					});
					return;
				}
				response.json({
					workspaces: selectableDirectory(current.directory),
					asOf: current.asOf.toISOString()
				});
				return;
			}
			const { estate } = latest;
			if (estate.undeterminedReason != null) {
				response.json({
					workspaces: [],
					asOf: latest.startedAt.toISOString(),
					unavailable: estate.undeterminedReason
				});
				return;
			}
			const workspaces = [
				...estate.assessed.map((workspace) => selectable(workspace, true)),
				...(estate.outOfScope ?? []).map((workspace) => selectable(workspace, true)),
				...estate.excluded.map((workspace) => selectable(workspace, false))
			].sort((a, b) => a.name.localeCompare(b.name));
			response.json({
				workspaces,
				asOf: latest.startedAt.toISOString()
			});
		} catch (cause) {
			options.respondToFailure(response, cause);
		}
	});
}
/**
* The last scan's estate as a directory the domain can resolve a scope against.
*
* A translation rather than a second source: `resolveScope` takes the shape the collector produces,
* and the estate summary is that shape after the scan flattened it for storage.
*
* The home region has to come across. `resolveScope` reads its absence as "this deployment could not
* establish which region it reads" and says so — a caveat about an assessment possibly spanning regions
* that bill separately. Dropping the field here would print that caveat on every preflight and every
* scope preview in an account whose region the scan had established, which is a warning a reader cannot
* act on and would learn to ignore.
*
* `regionUnverified` cannot come across, and comes back empty rather than invented. The summary keeps a
* count and this field is a set of workspaces, so there is no way to say which ones without naming
* workspaces nobody measured — and the count is already in front of the reader, in the estate note on
* the run this directory came from.
*/
function directoryFrom(estate) {
	if (estate.undeterminedReason != null) return void 0;
	const live = [...estate.assessed, ...estate.outOfScope ?? []].map((workspace) => row(workspace, true));
	const excluded = estate.excluded.map((workspace) => ({
		...row(workspace, false),
		reason: workspace.reason ?? "not-running"
	}));
	return {
		workspaces: [...live, ...excluded],
		live,
		excluded,
		regionUnverified: [],
		outOfScope: [],
		...estate.region != null ? { homeRegion: estate.region } : {}
	};
}
function row(workspace, live) {
	return {
		workspaceId: workspace.id,
		name: workspace.name,
		...workspace.url != null ? { url: workspace.url } : {},
		status: workspace.status,
		live
	};
}
function presentPreflight(result) {
	return {
		ranAt: result.ranAt.toISOString(),
		ranAs: result.ranAs,
		definitionId: result.definitionId,
		version: result.version,
		fingerprint: result.fingerprint,
		ready: result.ready,
		verdict: result.verdict,
		sources: result.sources.map((source) => ({
			table: source.table,
			schema: source.schema,
			reading: source.reading,
			detail: source.detail,
			...source.grant != null ? { grant: source.grant } : {},
			blocks: source.blocks
		})),
		blocked: result.blocked.map((check) => ({
			controlId: check.controlId,
			pillarId: check.pillarId,
			needs: check.needs
		})),
		...result.scope.undeterminedReason == null ? { scope: {
			assessed: result.scope.assessed.map((workspace) => workspace.workspaceId),
			omitted: result.scope.omitted.map((workspace) => ({
				workspaceId: workspace.workspaceId,
				...workspace.name != null ? { name: workspace.name } : {},
				reason: workspace.reason
			})),
			outOfScope: result.scope.outOfScope.length,
			complete: result.scope.complete,
			description: result.scope.description
		} } : {}
	};
}
function selectable(workspace, assessable) {
	return {
		id: workspace.id,
		name: workspace.name,
		...workspace.url != null ? { url: workspace.url } : {},
		status: workspace.status,
		assessable,
		...workspace.reason != null ? { reason: workspace.reason } : {}
	};
}
/** The collector's live directory in the same payload shape as a stored scan's flattened estate. */
function selectableDirectory(directory) {
	const live = new Set(directory.live.map((workspace) => workspace.workspaceId));
	const excluded = new Map(directory.excluded.map((workspace) => [workspace.workspaceId, workspace.reason]));
	return directory.workspaces.map((workspace) => selectable({
		id: workspace.workspaceId,
		name: workspace.name,
		...workspace.url != null ? { url: workspace.url } : {},
		status: workspace.status,
		...excluded.get(workspace.workspaceId) != null ? { reason: excluded.get(workspace.workspaceId) } : {}
	}, live.has(workspace.workspaceId))).sort((left, right) => left.name.localeCompare(right.name));
}
function respond(response, cause, options) {
	if (cause instanceof DefinitionConflict) {
		response.status(409).json({
			error: "stale-definition",
			message: cause.message
		});
		return;
	}
	if (cause instanceof JourneyHasAnswersError) {
		response.status(409).json({
			error: cause.kind,
			message: cause.message,
			answersOnRecord: cause.answers
		});
		return;
	}
	if (cause instanceof SetupError || cause instanceof DefinitionError) {
		response.status(400).json({
			error: "invalid-definition",
			message: cause.message
		});
		return;
	}
	options.respondToFailure(response, cause);
}
/**
* Forgets this author's draft for a target, and does not fail the request if it cannot.
*
* Called after a definition has been created or revised, which is the operation the caller asked for
* and which has already succeeded. Failing the response now would tell an author their assessment was
* not saved when it was, and they would write it again — so the draft is left behind instead, which
* costs them one dismissal.
*/
async function forget(options, author, definitionId) {
	try {
		await options.drafts?.discard(author, definitionId);
	} catch {}
}
/**
* The draft, plus what the wizard needs to know about it that is not stored.
*
* The standing needs the assessment being revised, which is a read of the definition store, so this
* is async and a draft of a new assessment skips the read. A store that is absent or that throws
* leaves the standing as `gone`, which is the honest answer: the app cannot see the assessment this
* revises, and whether that is because it was removed or because the database is unreachable is not
* something it can tell from here.
*/
async function presentDraft(draft, options) {
	const definition = draft.definitionId == null ? void 0 : await read(options, draft.definitionId);
	const { standing, warning } = standingOf(draft, definition);
	const name = definition == null ? void 0 : currentVersion(definition).attribution.name;
	return {
		...draft.definitionId != null ? { definitionId: draft.definitionId } : {},
		...draft.fromVersion != null ? { fromVersion: draft.fromVersion } : {},
		...draft.name != null ? { name: draft.name } : {},
		...draft.purpose != null ? { purpose: draft.purpose } : {},
		...draft.owners != null ? { owners: draft.owners } : {},
		...draft.scope != null ? { scope: draft.scope } : {},
		...draft.lookbackDays != null ? { lookbackDays: draft.lookbackDays } : {},
		...draft.pillars != null ? { pillars: draft.pillars } : {},
		...draft.targets != null ? { targets: draft.targets } : {},
		...draft.journey != null ? { journey: draft.journey } : {},
		...draft.note != null ? { note: draft.note } : {},
		savedAt: draft.savedAt.toISOString(),
		...name != null ? { definitionName: name } : {},
		ready: ready(draft),
		troubles: troubles(draft).map((one) => ({
			step: one.step,
			trouble: one.trouble
		})),
		resumeAt: resumeAt(draft),
		standing,
		...warning != null ? { warning } : {}
	};
}
/**
* Refuses a measurement naming a pillar this build does not measure.
*
* Refused rather than narrowed. A definition that names one real pillar and one imaginary one is not a
* definition of the real one — the author meant both, and quietly measuring half of what they asked for
* produces a score that is not of what its own definition says it is of. The message names what was not
* recognised and what is, because the usual cause is a rename between builds and the fix is a word.
*/
function measurable(measurement, options) {
	const measured = options.pillars;
	if (measured == null || measurement.pillars == null) return;
	const unknown = measurement.pillars.map((id) => id.trim()).filter((id) => id !== "" && !measured.includes(id));
	if (unknown.length === 0) return;
	throw new DefinitionError(`This build does not measure ${unknown.join(", ")}. It measures ${measured.join(", ")}. An assessment that named a pillar nothing measures would report a score of the pillars it could measure, under a name that claimed more.`);
}
/**
* Refuses a target for a pillar this build does not measure.
*
* Separate from `measurable` above because the two guard different fields against the same catalogue,
* and folding them together would report a target's typo as a fault in the measurement — sending the
* author to the pillar list, which is correct, and to the wrong step of it.
*
* A target for a real pillar the *assessment* leaves out is the domain's to refuse, not this one's:
* that rule has to hold for a stored version too. This one only knows what this build can measure at
* all, which is the part the catalogue is the authority for.
*/
function targetable(targets, options) {
	const measured = options.pillars;
	if (measured == null || targets == null) return;
	const unknown = targets.map((target) => target.pillar).filter((pillar) => !measured.includes(pillar));
	if (unknown.length === 0) return;
	throw new DefinitionError(`This build does not measure ${unknown.join(", ")}, so a target for ${unknown.length === 1 ? "it" : "them"} could never be reported against. It measures ${measured.join(", ")}.`);
}
async function read(options, id) {
	try {
		return await options.definitions?.get(id);
	} catch {
		return;
	}
}
/**
* A request body into a draft, keeping whatever is there and refusing whatever is malformed.
*
* The distinction from `draftFrom` is the whole reason both exist. That one refuses a body missing a
* lookback, because a definition without one cannot be fingerprinted. This one keeps a body missing
* everything, because that is what a draft is — but it still refuses a lookback of `"thirty"`, since
* storing it would put a value in front of `troubles` that the author never typed and get back a
* complaint about a number they did not choose.
*/
function draftContentFrom(body, author, savedAt) {
	const raw = asObject(body);
	const { definitionId, fromVersion, name, purpose, owners, lookbackDays, pillars, journey, note } = raw;
	if (definitionId != null && typeof definitionId !== "string") throw new SetupError("A revision names the assessment it revises by id.");
	if (typeof definitionId === "string" && definitionId.trim() === "") throw new SetupError("A revision names the assessment it revises by id. Leave the id out altogether for a new assessment rather than sending an empty one.");
	if (definitionId != null && fromVersion == null) throw new SetupError("A revision has to say which version it was started from, so it can be told later that somebody else has changed the assessment since.");
	if (fromVersion != null && (typeof fromVersion !== "number" || !Number.isInteger(fromVersion))) throw new SetupError("A version is a whole number.");
	if (name != null && typeof name !== "string") throw new SetupError("A name is text.");
	if (purpose != null && typeof purpose !== "string") throw new SetupError("A purpose is a sentence.");
	if (owners != null && !isStrings(owners)) throw new SetupError("Owners are named by their identities.");
	if (lookbackDays != null && typeof lookbackDays !== "number") throw new SetupError("A lookback is a number of days.");
	if (pillars != null && !isStrings(pillars)) throw new SetupError("Pillars are named by their ids.");
	if (note != null && typeof note !== "string") throw new SetupError("A note is a sentence.");
	if (journey != null && !isJourney(journey)) throw new SetupError("An assessment is either guided or automated, so a draft holds one of those two.");
	const scope = draftScopeFrom(raw.scope);
	const targets = draftTargetsFrom(raw.targets);
	return {
		author,
		...definitionId != null ? { definitionId } : {},
		...fromVersion != null ? { fromVersion } : {},
		...name != null ? { name } : {},
		...purpose != null ? { purpose } : {},
		...owners != null ? { owners } : {},
		...scope != null ? { scope } : {},
		...lookbackDays != null ? { lookbackDays } : {},
		...pillars != null ? { pillars } : {},
		...targets != null ? { targets } : {},
		...journey != null ? { journey } : {},
		...note != null ? { note } : {},
		savedAt
	};
}
/**
* Targets as a draft holds them, which is looser than a definition's.
*
* A row with a score and no date is kept rather than dropped, for the reason an empty `selected` scope
* is kept: an author who typed 80 and went to ask when the programme board wants it should find the 80
* when they come back. Dropping the half-written row instead would make the wizard look like it had
* silently disagreed with them.
*
* What is still refused is a value of the wrong type, on the same grounds as `lookbackDays`: an
* `atLeast` of `"eighty"` stored here comes back to the author as a complaint about a number they
* never typed.
*/
function draftTargetsFrom(raw) {
	if (raw == null) return void 0;
	if (!Array.isArray(raw)) throw new SetupError("Targets are a list, one per pillar.");
	return raw.map((entry) => {
		const target = asObject(entry);
		if (typeof target.pillar !== "string") throw new SetupError("A target names the pillar it is for.");
		if (target.atLeast != null && typeof target.atLeast !== "number") throw new SetupError("A target is a score out of a hundred.");
		if (target.by != null && typeof target.by !== "string") throw new SetupError("A target date is a day.");
		return {
			pillar: target.pillar,
			...target.atLeast != null ? { atLeast: target.atLeast } : {},
			...target.by != null ? { by: target.by } : {}
		};
	});
}
/**
* Scope as a draft holds it, which is looser than a definition's.
*
* `selected` with no workspaces yet is kept rather than rejected or turned into account reach.
* Rejecting it would mean an author who ticked "these workspaces" and went to ask a colleague which
* ones could not save; turning it into account reach would silently widen the scope they had just
* started to narrow.
*/
function draftScopeFrom(raw) {
	if (raw == null) return void 0;
	const scope = asObject(raw);
	if (scope.kind !== "account" && scope.kind !== "selected") throw new SetupError("A scope is either the whole account or a set of workspaces that was chosen.");
	const workspaceIds = scope.workspaceIds;
	if (workspaceIds != null && !isStrings(workspaceIds)) throw new SetupError("A selected scope names its workspaces by id.");
	return {
		kind: scope.kind,
		...workspaceIds != null ? { workspaceIds } : {}
	};
}
/**
* The target from a query string, where absent means the new assessment.
*
* Express hands back a string, an array of strings when the parameter is repeated, or a parsed object
* when it looks like one. Anything but a single string is refused rather than coerced: `?for[]=a&for[]=b`
* coerced to `a` would discard whichever draft the second one named.
*/
function targetFrom(raw) {
	if (raw == null) return void 0;
	if (typeof raw !== "string") throw new SetupError("An unfinished assessment is named by one id.");
	return raw === "" ? void 0 : raw;
}
function present(definition) {
	return {
		id: definition.id,
		versions: definition.versions.map(presentVersion),
		...definition.archivedAt != null ? { archivedAt: definition.archivedAt.toISOString() } : {}
	};
}
function presentVersion(version) {
	const { scope } = version.measurement;
	return {
		version: version.version,
		fingerprint: version.fingerprint,
		createdAt: version.createdAt.toISOString(),
		createdBy: version.createdBy,
		measurement: {
			scope: {
				kind: scope.kind,
				...scope.kind === "selected" ? { workspaceIds: scope.workspaceIds } : {}
			},
			lookbackDays: version.measurement.lookbackDays,
			...version.measurement.pillars != null ? { pillars: version.measurement.pillars } : {}
		},
		attribution: version.attribution,
		...version.targets != null ? { targets: version.targets.map((target) => ({
			pillar: target.pillar,
			atLeast: target.atLeast,
			by: target.by.toISOString()
		})) } : {},
		...version.journey != null ? { journey: version.journey } : {},
		...version.note != null ? { note: version.note } : {}
	};
}
function asObject(body) {
	if (body == null || typeof body !== "object" || Array.isArray(body)) throw new DefinitionError("An assessment is described by an object.");
	return body;
}
/**
* A request body into a draft, refusing rather than defaulting.
*
* Nothing here is filled in on the caller's behalf beyond the pillar list's absence, which the
* domain already treats as a meaningful value. A missing lookback defaulted to ninety days would put
* a number nobody chose into the fingerprint every run is compared on.
*/
function draftFrom(body) {
	const raw = asObject(body);
	const journey = journeyFrom(raw.journey);
	return {
		measurement: measurementFrom(raw.measurement),
		attribution: attributionFrom(raw.attribution),
		...raw.targets != null ? { targets: targetsFrom(raw.targets) } : {},
		...journey != null ? { journey } : {}
	};
}
function revisionFrom(body) {
	const note = body.note;
	if (body.measurement == null && body.attribution == null && body.targets == null && body.journey == null) throw new DefinitionError("A revision has to change the measurement, the attribution, the targets or the journey.");
	const journey = journeyFrom(body.journey);
	return {
		...body.measurement != null ? { measurement: measurementFrom(body.measurement) } : {},
		...body.attribution != null ? { attribution: attributionFrom(body.attribution) } : {},
		...body.targets != null ? { targets: targetsFrom(body.targets) } : {},
		...journey != null ? { journey } : {},
		...typeof note === "string" ? { note } : {}
	};
}
/**
* Targets off a request body, refusing anything that is not one.
*
* The date is the reason this is more than a cast. It arrives as a string and the domain holds a
* `Date`, and an unparseable one has to be refused here rather than turned into an `Invalid Date` for
* `normaliseTargets` to reject with a less useful message — this one can name the pillar.
*
* What is deliberately *not* checked here is whether the pillar exists or is in the assessment. The
* first belongs with the catalogue and is done where the other pillar-existence checks are done; the
* second is a cross-field rule the domain owns, because it has to hold for a stored version as well
* as for a request.
*/
function targetsFrom(raw) {
	if (!Array.isArray(raw)) throw new DefinitionError("Targets are a list, one per pillar.");
	return raw.map((entry) => {
		const target = asObject(entry);
		const pillar = target.pillar;
		if (typeof pillar !== "string" || pillar.trim() === "") throw new DefinitionError("A target names the pillar it is a target for.");
		if (typeof target.atLeast !== "number") throw new DefinitionError(`The target for ${pillar} has to say what score it commits to.`);
		if (typeof target.by !== "string" && !(target.by instanceof Date)) throw new DefinitionError(`The target for ${pillar} has to say by when.`);
		const by = target.by instanceof Date ? target.by : new Date(target.by);
		if (Number.isNaN(by.getTime())) throw new DefinitionError(`The date on the ${pillar} target could not be read as a date.`);
		return {
			pillar: pillar.trim(),
			atLeast: target.atLeast,
			by
		};
	});
}
function measurementFrom(raw) {
	const measurement = asObject(raw);
	const lookbackDays = measurement.lookbackDays;
	if (typeof lookbackDays !== "number") throw new DefinitionError("An assessment has to say how far back it looks.");
	const pillars = measurement.pillars;
	if (pillars != null && !isStrings(pillars)) throw new DefinitionError("Pillars are named by their ids.");
	return {
		scope: scopeFrom(measurement.scope),
		lookbackDays,
		...pillars != null ? { pillars } : {}
	};
}
function scopeFrom(raw) {
	const scope = asObject(raw);
	if (scope.kind === "account") return { kind: "account" };
	if (scope.kind === "selected") {
		const workspaceIds = scope.workspaceIds;
		if (!isStrings(workspaceIds)) throw new DefinitionError("A selected scope names its workspaces by id.");
		const named = workspaceIds.map((id) => id.trim()).filter((id) => id !== "");
		if (named.length === 0) throw new DefinitionError("A selected scope names at least one workspace. An assessment that covers nothing measures nothing; to cover everything, scope it to the account instead.");
		return {
			kind: "selected",
			workspaceIds: named
		};
	}
	throw new DefinitionError("A scope is either the whole account or a set of workspaces that was chosen.");
}
function attributionFrom(raw) {
	const { name, purpose, owners } = asObject(raw);
	if (typeof name !== "string") throw new DefinitionError("An assessment needs a name somebody can ask for it by.");
	if (purpose != null && typeof purpose !== "string") throw new DefinitionError("A purpose is a sentence.");
	if (owners != null && !isStrings(owners)) throw new DefinitionError("Owners are named by their identities.");
	return {
		name,
		...typeof purpose === "string" ? { purpose } : {},
		owners: owners ?? []
	};
}
function isStrings(value) {
	return Array.isArray(value) && value.every((one) => typeof one === "string");
}
//#endregion
export { registerDefinitionRoutes };
