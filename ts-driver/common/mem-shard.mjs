// Pure in-memory GateShard + BlobHost + no-op SqlHost for genuine no-persistence in-memory baselines
// (ts-do-mem in workerd and ts-vercel-mem in Node). Zero SQLite, zero ctx.storage, zero disk/tmpfs I/O.
// No Node APIs, so the same module runs in both workerd and Node.

const HASH_BYTES = 32;
const CHECK_BYTES = 8;
const EPOCH = 1;

function hex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

function gateCheck(gate) {
  if (gate.byteLength < CHECK_BYTES) return 0n;
  const view = new DataView(gate.buffer, gate.byteOffset + gate.byteLength - CHECK_BYTES, CHECK_BYTES);
  return view.getBigUint64(0, true);
}

function unpackChunks(packed) {
  const rows = [];
  let offset = 0;
  while (offset < packed.length) {
    if (offset + HASH_BYTES > packed.length) throw new Error("mem-shard: truncated chunk hash");
    const hash = packed.subarray(offset, offset + HASH_BYTES);
    offset += HASH_BYTES;
    let length = 0;
    let shift = 0;
    while (offset < packed.length) {
      const byte = packed[offset++];
      length += (byte & 0x7f) * (2 ** shift);
      if ((byte & 0x80) === 0) break;
      shift += 7;
    }
    if (offset + length > packed.length) throw new Error("mem-shard: truncated chunk body");
    rows.push([hash, new Uint8Array(packed.subarray(offset, offset + length))]);
    offset += length;
  }
  return rows;
}

export function createMemShard() {
  const sessions = new Map();
  const templates = new Map();

  const getSession = (session) => {
    const key = typeof session.key === "bigint" ? session.key : BigInt(session.key);
    let s = sessions.get(key);
    if (!s) {
      s = { last: 0, root: 0, check: 0n, gates: new Map(), chunksByPos: new Map(), chunksByHash: new Map() };
      sessions.set(key, s);
    }
    return s;
  };

  return {
    claim(session) {
      const s = getSession(session);
      return { epoch: EPOCH, last: s.last, root: s.root };
    },
    tip(session) {
      const key = typeof session.key === "bigint" ? session.key : BigInt(session.key);
      const s = sessions.get(key);
      if (!s || s.last === 0) return null;
      return { check: s.check, head: { epoch: EPOCH, last: s.last, root: s.root } };
    },
    async append(request) {
      const s = getSession(request.session);
      if (
        request.epoch !== request.head.epoch ||
        request.head.epoch !== EPOCH ||
        request.seq !== request.head.last + 1 ||
        s.last !== request.head.last
      ) {
        return { head: { epoch: EPOCH, last: s.last, root: s.root }, status: "fenced" };
      }
      const nextRoot = request.compaction ? request.seq : request.head.root;
      s.last = request.seq;
      s.root = nextRoot;
      s.check = gateCheck(request.gate);
      s.gates.set(request.seq, new Uint8Array(request.gate));
      if (request.chunks && request.chunks.length > 0) {
        const rows = unpackChunks(request.chunks);
        for (let ord = 0; ord < rows.length; ord++) {
          const [hash, body] = rows[ord];
          s.chunksByPos.set(request.seq + ":" + ord, body);
          s.chunksByHash.set(hex(hash), body);
        }
      }
      if (request.compaction && nextRoot > 1) {
        for (const seq of s.gates.keys()) {
          if (seq < nextRoot) s.gates.delete(seq);
        }
      }
      return { head: { epoch: EPOCH, last: s.last, root: s.root }, status: "committed" };
    },
    live(session) {
      const s = getSession(session);
      const head = { epoch: EPOCH, last: s.last, root: s.root };
      const gates = [];
      if (s.last > 0) {
        const first = s.root === 0 ? 1 : s.root;
        for (let seq = first; seq <= s.last; seq++) {
          const g = s.gates.get(seq);
          if (g) gates.push(g);
        }
      }
      return { gates, head };
    },
    chunks(request) {
      const s = getSession(request.session);
      return request.keys.map((k) => {
        const byPos = s.chunksByPos.get(k.seq + ":" + k.ord);
        if (byPos) return byPos;
        const byHash = s.chunksByHash.get(hex(k.hash));
        if (byHash) return byHash;
        throw new Error("mem-shard: missing chunk " + k.seq + ":" + k.ord);
      });
    },
    putTemplate(request) {
      templates.set(hex(request.digest), new Uint8Array(request.body));
    },
    template(digest) {
      return templates.get(hex(digest)) ?? null;
    },
  };
}

// threshold: the blob threshold the runtime would take from a real SQL host's value_limit. noopSqlHost has none, and
// without one AgentRuntime falls back to Number.MAX_SAFE_INTEGER, which the wasm32 runtime rejects as a usize.
export function createMemBlobs(threshold = 8_388_608) {
  const map = new Map();
  return {
    threshold,
    put(key, bytes) {
      if (!map.has(key)) map.set(key, new Uint8Array(bytes));
    },
    get(key) {
      return map.get(key) ?? null;
    },
  };
}

export function noopSqlHost() {
  return {
    sole_writer: false,
    transaction(kind, operation) {
      throw new Error("in-memory baseline must not touch SQLite (" + kind + "/" + operation + ")");
    },
  };
}
