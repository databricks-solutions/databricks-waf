import { AsyncLocalStorage } from "node:async_hooks";
//#region server/define/evidence-mutation.ts
function memoryEvidenceMutation() {
	const waiting = /* @__PURE__ */ new Map();
	return async (id, work) => {
		if (id == null) return work();
		const before = waiting.get(id) ?? Promise.resolve();
		let release = () => void 0;
		const gate = new Promise((resolve) => release = resolve);
		const tail = before.then(() => gate);
		waiting.set(id, tail);
		await before;
		try {
			return await work();
		} finally {
			release();
			if (waiting.get(id) === tail) waiting.delete(id);
		}
	};
}
/** Bind every protected store call to the transaction that owns the cross-instance lock. */
function definitionEvidenceDatabase(database) {
	const current = new AsyncLocalStorage();
	const db = {
		schema: database.schema,
		end: () => database.end(),
		query: (text, values) => (current.getStore() ?? database).query(text, values),
		async session(work) {
			const sql = current.getStore();
			if (sql != null) return work(sql);
			if (database.session == null) throw new Error("Definition evidence mutations require a transactional database.");
			return database.session(work);
		}
	};
	const mutate = async (id, work) => {
		if (id == null) return work();
		if (database.session == null) throw new Error("Definition evidence mutations require a transactional database.");
		return database.session(async (sql) => {
			await sql.query("select pg_advisory_xact_lock(hashtextextended($1::text, 0))", [`waf.definition-evidence.${database.schema}.${id}`]);
			let failed = false;
			let failure;
			const bound = {
				async query(text, values) {
					try {
						return await sql.query(text, values);
					} catch (cause) {
						failed = true;
						failure = cause;
						throw cause;
					}
				},
				session: (nested) => nested(bound)
			};
			const result = await current.run(bound, work);
			if (failed) throw failure;
			return result;
		});
	};
	return {
		db,
		mutate
	};
}
const inMemoryEvidenceMutation = memoryEvidenceMutation();
//#endregion
export { definitionEvidenceDatabase, inMemoryEvidenceMutation, memoryEvidenceMutation };
