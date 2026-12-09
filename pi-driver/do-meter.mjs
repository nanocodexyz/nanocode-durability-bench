// Durable Object SQLite cursor meter with /idle route and strict DO 2 MiB
// SQLite value-limit metering added.
// Wraps ctx.storage so every sql.exec cursor is kept until the end of the request: rowsRead and rowsWritten are the
// Durable Object billing units. Bytes bound into write statements are counted the same way as measure-turns.ts; bytes
// read = the size of every value the cursors hand to JS (strings as UTF-8, blobs by length, numbers 8), as the Postgres
// driver counts column bytes. Counting costs CPU, so it is off unless /open asks for it (count_bytes), and run.mjs
// measures bytes read in a separate, untimed reopen.
export const DO_2MIB_LIMIT = 2_097_152;
const WRITE = /^\s*(?:WITH\b[\s\S]*?\)\s*)?(INSERT(?:\s+OR\s+\w+)?\s+INTO|UPDATE|DELETE\s+FROM|REPLACE\s+INTO)\s+["'`]?(\w+)["'`]?/i;
const TE = new TextEncoder();
const size = (v) => (typeof v === "string" ? TE.encode(v).byteLength : v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? v.byteLength : v === null || v === undefined ? 0 : 8);

// Computes the maximum bound bytes destined for any single SQLite row in a write statement.
// Handles single-row INSERT/REPLACE/UPDATE, INSERT ... SELECT, and multi-row INSERT ... VALUES (...), (...).
function maxBoundRowBytes(query, verb, sizes, stmtBytes) {
	if (/^DELETE\b/i.test(verb)) return 0;
	if (/^(?:INSERT|REPLACE)\b/i.test(verb)) {
		const vm = /\bVALUES\s*(?=\()/i.exec(query);
		if (vm) {
			const tupleParams = [];
			let i = vm.index + vm[0].length;
			while (i < query.length) {
				while (i < query.length && /\s/.test(query[i])) i++;
				if (query[i] !== "(") break;
				let depth = 0;
				let params = 0;
				let quote = null;
				while (i < query.length) {
					const ch = query[i];
					if (quote) {
						if (ch === quote) {
							if (query[i + 1] === quote) { i += 2; continue; }
							quote = null;
						}
					} else if (ch === "'" || ch === '"') {
						quote = ch;
					} else if (ch === "(") {
						depth++;
					} else if (ch === ")") {
						depth--;
						if (depth === 0) { i++; break; }
					} else if (ch === "?") {
						params++;
					}
					i++;
				}
				tupleParams.push(params);
				while (i < query.length && /\s/.test(query[i])) i++;
				if (query[i] === ",") { i++; continue; }
				break;
			}
			if (tupleParams.length > 1) {
				const totalParams = tupleParams.reduce((a, b) => a + b, 0);
				if (totalParams === sizes.length) {
					let maxRow = 0;
					let off = 0;
					for (const cnt of tupleParams) {
						let rowSum = 0;
						for (let k = 0; k < cnt; k++) rowSum += sizes[off + k];
						off += cnt;
						if (rowSum > maxRow) maxRow = rowSum;
					}
					return maxRow;
				}
			}
		}
	}
	return stmtBytes;
}

export function metered(storage, opts = {}) {
	const sql = storage.sql;
	let cursors = [];
	const queries = {};
	const blank = () => ({
		statements: 0,
		write_statements: 0,
		bytes_bound: 0,
		bytes_read: 0,
		max_single_value_bytes: 0,
		max_row_bound_bytes: 0,
		max_statement_bound_bytes: 0,
		do_2mib_violations: 0,
		tables: {},
	});
	let now = blank();
	const lifetime = { max_single_value_bytes: 0, max_row_bound_bytes: 0, max_statement_bound_bytes: 0, do_2mib_violations: 0 };
	let counting = false;
	let enforce2mib = opts.enforce_2mib === true;
	let last2mibError = null;

	const counted = (cursor) => {
		if (!counting) return cursor;
		const row = (r) => {
			if (r && typeof r === "object") for (const v of Array.isArray(r) ? r : Object.values(r)) now.bytes_read += size(v);
			return r;
		};
		const step = (it) => ({
			next: () => {
				const s = it.next();
				if (!s.done) row(s.value);
				return s;
			},
			toArray: () => [...step(it)],
			[Symbol.iterator]() {
				return this;
			},
		});
		return new Proxy(cursor, {
			get(target, key) {
				if (key === "next") return () => { const s = target.next(); if (!s.done) row(s.value); return s; };
				if (key === "one") return () => row(target.one());
				if (key === "toArray") return () => target.toArray().map(row);
				if (key === "raw") return () => step(target.raw());
				if (key === Symbol.iterator) return () => step(target[Symbol.iterator]());
				const v = Reflect.get(target, key, target);
				return typeof v === "function" ? v.bind(target) : v;
			},
		});
	};
	const exec = (query, ...bindings) => {
		const match = WRITE.exec(query);
		if (match) {
			const verb = match[1];
			const table = match[2];
			let stmtBytes = 0;
			let overSz = 0;
			const sizes = new Array(bindings.length);
			for (let i = 0; i < bindings.length; i++) {
				const sz = size(bindings[i]);
				sizes[i] = sz;
				stmtBytes += sz;
				if (sz > now.max_single_value_bytes) now.max_single_value_bytes = sz;
				if (sz > lifetime.max_single_value_bytes) lifetime.max_single_value_bytes = sz;
				if (sz > DO_2MIB_LIMIT) {
					now.do_2mib_violations++;
					lifetime.do_2mib_violations++;
					if (sz > overSz) overSz = sz;
				}
			}
			const rowBytes = maxBoundRowBytes(query, verb, sizes, stmtBytes);
			if (rowBytes > now.max_row_bound_bytes) now.max_row_bound_bytes = rowBytes;
			if (rowBytes > lifetime.max_row_bound_bytes) lifetime.max_row_bound_bytes = rowBytes;
			if (stmtBytes > now.max_statement_bound_bytes) now.max_statement_bound_bytes = stmtBytes;
			if (stmtBytes > lifetime.max_statement_bound_bytes) lifetime.max_statement_bound_bytes = stmtBytes;
			if (overSz === 0 && rowBytes > DO_2MIB_LIMIT) {
				now.do_2mib_violations++;
				lifetime.do_2mib_violations++;
			}
			if (enforce2mib && (overSz > 0 || rowBytes > DO_2MIB_LIMIT)) {
				const detail = overSz > 0
					? "binding value " + overSz + " bytes"
					: "row bound bytes " + rowBytes + " bytes";
				const err = new Error("SQLITE_TOOBIG: " + detail + " exceeds Cloudflare DO 2 MiB (2097152 B) limit in " + query.slice(0, 80));
				last2mibError = err;
				throw err;
			}
			const cursor = counted(sql.exec(query, ...bindings));
			cursors.push([cursor, query]);
			now.statements++;
			now.write_statements++;
			now.bytes_bound += stmtBytes;
			const t = (now.tables[table] ??= { statements: 0, bytes: 0 });
			t.statements++;
			t.bytes += stmtBytes;
			return cursor;
		}
		const cursor = counted(sql.exec(query, ...bindings));
		cursors.push([cursor, query]);
		now.statements++;
		return cursor;
	};
	const msql = new Proxy(sql, {
		get(target, key) {
			if (key === "exec") return exec;
			const v = Reflect.get(target, key, target);
			return typeof v === "function" ? v.bind(target) : v;
		},
	});
	const store = new Proxy(storage, {
		get(target, key) {
			if (key === "sql") return msql;
			const v = Reflect.get(target, key, target);
			return typeof v === "function" ? v.bind(target) : v;
		},
	});
	const take = () => {
		let rows_read = 0;
		let rows_written = 0;
		for (const [c, query] of cursors) {
			rows_read += c.rowsRead;
			rows_written += c.rowsWritten;
			const q = (queries[query.replace(/\s+/g, " ").slice(0, 100)] ??= { n: 0, rows_read: 0, rows_written: 0 });
			q.n++;
			q.rows_read += c.rowsRead;
			q.rows_written += c.rowsWritten;
		}
		const out = { ...now, rows_read, rows_written };
		cursors = [];
		now = blank();
		return out;
	};
	const tables = () => {
		const out = {};
		for (const { name } of sql.exec("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").toArray()) {
			out[name] = Number(sql.exec('SELECT count(*) AS n FROM "' + name + '"').one().n);
		}
		return out;
	};
	return {
		store,
		take,
		tables,
		queries: () => queries,
		size: () => sql.databaseSize,
		count: (on) => (counting = on === true),
		enforce: (on) => (enforce2mib = on === true),
		limits: () => ({ ...lifetime }),
		lastError: () => last2mibError,
	};
}
export async function observe(url, event) {
	if (!url) return;
	const response = await fetch(url, { method: "POST", body: JSON.stringify(event) });
	await response.arrayBuffer();
}
export async function sha256(bytes) {
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function route(request, env) {
	try {
		const name = new URL(request.url).searchParams.get("object") ?? "agent";
		return await env.OBJ.get(env.OBJ.idFromName(name)).fetch(request);
	} catch (error) {
		return Response.json({ error: String(error?.stack ?? error) }, { status: 500 });
	}
}
export async function serve(object, request) {
	try {
		const url = new URL(request.url);
		const body = request.method === "POST" ? await request.json() : {};
		if (url.pathname === "/evict") object.ctx.abort("evict");
		const handler = {
			"/open": object.open,
			"/turn": object.turn,
			"/wait_idle": object.waitIdle,
			"/idle": object.idle,
			"/stats": object.stats,
		}[url.pathname];
		if (!handler) return Response.json({ error: "no route " + url.pathname }, { status: 404 });
		return Response.json(await handler.call(object, body));
	} catch (error) {
		const lim = object.meter ? object.meter.limits() : {};
		const err = object.meter?.lastError?.() ?? error;
		return Response.json({ error: String(err?.stack ?? err), ...lim }, { status: 500 });
	}
}
