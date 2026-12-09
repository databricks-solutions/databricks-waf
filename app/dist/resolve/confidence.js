import { decidedByAnswer } from "./finding.js";
import { classOf } from "./evidence-class.js";
//#region server/resolve/confidence.ts
/** An attestation within this many days of its review date is called out as expiring. */
const EXPIRING_WITHIN_DAYS = 30;
/**
* What a finding rests on, and what limits it.
*
* An `unmeasurable` finding gets `none` and no limitations. Nothing was established, so there is
* nothing to qualify — and `unmeasured` already says which of the five kinds of gap it is, which is
* the question a reader actually has there. Listing limitations against it would read as though a
* better-covered scan would have produced an answer, which is true for one of the five kinds and
* false for the other four.
*/
function confidenceOf(finding, circumstances = {}) {
	if (finding.outcome === "not-applicable" && finding.retirement != null) return {
		standing: "none",
		because: `Methodology retirement effective ${finding.retirement.effectiveDate}; no tenant setting was measured. Source: ${finding.retirement.source}`,
		limitations: []
	};
	if (finding.outcome === "unmeasurable") return {
		standing: "none",
		because: "Nothing was established, so there is no confidence to report.",
		limitations: []
	};
	const limitations = limitationsOf(finding, circumstances);
	const standing = standingOf(finding, limitations);
	return {
		standing,
		because: because(standing, limitations),
		limitations
	};
}
function standingOf(finding, limitations) {
	if (classOf(finding) === "attested") return "stated";
	return limitations.length === 0 ? "established" : "qualified";
}
/**
* Narrowest first, which is the order a reader needs rather than the order they are computed in.
*
* The list can hold more than one and they compound: a sampled reading of one workspace, imported,
* is three separate statements about what may not be concluded and collapsing them to the worst
* would drop two of them.
*/
function limitationsOf(finding, circumstances) {
	const limitations = [];
	const attested = finding.attested;
	if (attested != null && decidedByAnswer(attested)) {
		limitations.push({
			kind: "attested",
			says: attested.bearing === "co-signed" ? `This app measured it up to partial, which is as far as the platform can show. ${attested.by} answered that the rest is met, recorded ${on(attested.at)}, and that answer is what lifts it to a pass. ${attested.owner} is accountable for it.` : `This is ${attested.by}'s answer about the practice, recorded ${on(attested.at)}, not something this app read. ${attested.owner} is accountable for it.`
		});
		const days = daysUntil(attested.reviewBy, circumstances.asOf);
		if (days != null && days <= EXPIRING_WITHIN_DAYS) limitations.push({
			kind: "expiring",
			says: days <= 0 ? `The answer was due for review ${on(attested.reviewBy)} and no longer counts.` : `The answer is due for review ${on(attested.reviewBy)}, in ${String(days)} ${days === 1 ? "day" : "days"}, after which it stops counting.`
		});
	}
	const sampled = sampling(finding.coverage);
	if (sampled != null) limitations.push(sampled);
	const sources = importedWorkspaces(finding.evidence);
	const narrow = narrowReach(finding.coverage.reach, sources);
	if (narrow != null) limitations.push(narrow);
	const imported = importedAt(finding.evidence);
	if (imported != null) limitations.push({
		kind: "imported",
		says: `An administrator collected this ${collectedFrom(sources)}against an authority this app cannot hold, and imported it. It describes the estate as it stood ${on(imported)}, and this app cannot re-read it to check.`
	});
	if (circumstances.carriedForward === true) limitations.push({
		kind: "carried",
		says: "This run did not measure this pillar. The outcome and its evidence are from the run named on it."
	});
	return limitations;
}
function sampling(coverage) {
	if (coverage.mode !== "sampled") return void 0;
	return {
		kind: "sampled",
		says: `Read over ${coverage.examined != null && coverage.population != null ? `${String(coverage.examined)} of ${String(coverage.population)}` : "part of the population"}, so the outcome describes what was examined rather than the whole of it.${coverage.basis != null ? ` ${coverage.basis}` : ""}`
	};
}
/**
* A reach narrower than the account, which is what the reader of a multi-workspace estate assumes.
*
* An unstated reach is a limitation too, and the sentence says whose fault it is: a collector that
* did not declare what it was a statement about leaves the reader unable to tell a complete account
* reading from a single-workspace one, and that gap is this app's rather than the estate's.
*/
function narrowReach(reach, sources = []) {
	if (reach === "account") return void 0;
	if (reach === "metastore") return {
		kind: "reach",
		says: "Read from the Unity Catalog metastore attached to this workspace. An account with metastores in more than one region needs this app installed once per region before this covers all of them."
	};
	if (reach === "workspace") return {
		kind: "reach",
		says: sources.length === 0 ? "Read from this workspace only. It says nothing about the others in the account." : `Read from ${workspaces(sources)} only. It says nothing about the others in the account.`
	};
	return {
		kind: "reach",
		says: "The collector did not declare which part of the estate this is a statement about, which is a gap in this app."
	};
}
/**
* The workspaces the outcome-bearing imported evidence was collected from, sorted and each once.
*
* Empty when none of it names one: an account-level reading is about the account, and evidence this
* app read itself is about the workspace the scan says it is.
*/
function importedWorkspaces(evidence) {
	const named = evidence.filter((one) => one.bearing !== "detail" && one.evidenceClass === "admin-collected").map((one) => one.provenance?.workspaceId).filter((id) => id != null);
	return [...new Set(named)].sort();
}
/** `workspace 1`, `workspaces 1 and 2`, `workspaces 1, 2 and 3`. */
function workspaces(ids) {
	if (ids.length === 1) return `workspace ${ids[0] ?? ""}`;
	return `workspaces ${ids.slice(0, -1).join(", ")} and ${ids[ids.length - 1] ?? ""}`;
}
/**
* Where an administrator's reading was made, with its trailing space, for the sentence that says it was imported.
*
* Nothing when no workspace is named, rather than a guess: that is an account-level reading, or a scan
* stored before the workspace was recorded, and a sentence claiming either would be wrong for the other.
*/
function collectedFrom(sources) {
	return sources.length === 0 ? "" : `from ${workspaces(sources)} `;
}
/** When the outcome-bearing imported evidence was collected, or nothing when none of it was. */
function importedAt(evidence) {
	const bearing = evidence.filter((one) => one.bearing !== "detail" && one.evidenceClass === "admin-collected");
	if (bearing.length === 0) return void 0;
	return bearing.reduce((oldest, one) => one.collectedAt < oldest ? one.collectedAt : oldest, bearing[0].collectedAt);
}
function because(standing, limitations) {
	if (standing === "established") return "Read by this app from the sources named below, over the whole of the estate it can see. Nothing qualifies it.";
	if (standing === "stated") return limitations.filter((one) => one.kind !== "attested" && one.kind !== "expiring").length === 0 ? "The outcome is somebody’s answer about the practice rather than a reading, so it is as good as their account of it." : "The outcome is somebody’s answer about the practice rather than a reading, and what is recorded beside it is qualified too.";
	return limitations.length === 1 ? "Read by this app, with one limit on what it establishes." : `Read by this app, with ${String(limitations.length)} limits on what it establishes.`;
}
function daysUntil(when, asOf) {
	if (asOf == null) return void 0;
	return Math.ceil((when.getTime() - asOf.getTime()) / 864e5);
}
/** The date alone. A finding shows several and a time on each would be noise. */
function on(date) {
	return `on ${date.toISOString().slice(0, 10)}`;
}
//#endregion
export { confidenceOf };
