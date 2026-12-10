export const DO_8MB_LIMIT = 8_000_000

export function wrapSqlStorage(rawSql, { enforceLimitBytes = DO_8MB_LIMIT } = {}) {
  let rowsWritten = 0
  let rowsRead = 0
  let execCalls = 0
  let maxSingleValueBytes = 0
  let limitViolations = 0
  const enc = new TextEncoder()

  function checkVal(v) {
    let len = 0
    if (typeof v === "string") len = enc.encode(v).byteLength
    else if (v instanceof ArrayBuffer) len = v.byteLength
    else if (ArrayBuffer.isView(v)) len = v.byteLength
    if (len > maxSingleValueBytes) maxSingleValueBytes = len
    if (enforceLimitBytes && len > enforceLimitBytes) {
      limitViolations++
      throw new Error(`SQLITE_TOOBIG: value size ${len} exceeds ${enforceLimitBytes}`)
    }
  }

  const sql = new Proxy(rawSql, {
    get(target, prop, receiver) {
      if (prop === "exec") {
        return function (query, ...bindings) {
          execCalls++
          for (const b of bindings) checkVal(b)
          let cursor; try { cursor = target.exec(query, ...bindings) } catch (e) { console.error("[sql err]", String(query).slice(0,80), e); throw e }
          rowsWritten += cursor.rowsWritten || 0
          rowsRead += cursor.rowsRead || 0
          return cursor
        }
      }
      const val = Reflect.get(target, prop, target)
      return typeof val === "function" ? val.bind(target) : val
    },
  })

  return {
    sql,
    reset() {
      rowsWritten = 0
      rowsRead = 0
      execCalls = 0
    },
    snapshot() {
      return { rowsWritten, rowsRead, execCalls, maxSingleValueBytes, limitViolations }
    },
  }
}
