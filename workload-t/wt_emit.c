#define _POSIX_C_SOURCE 200809L
#include <errno.h>
#include <fcntl.h>
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

static uint64_t now_ns(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return (uint64_t)ts.tv_sec * 1000000000ULL + (uint64_t)ts.tv_nsec;
}

#define SPIKE_2_4_MIB 2516582u
#define BURST_512_KIB 524288u

static const char B64[65] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

static const char *const VOCAB[256] = {
  "fn","pub","async","await","struct","impl","trait","enum","match","return","let","mut","const","static","type","where",
  "import","export","default","class","interface","extends","implements","function","Promise","Result","Option","Error","Ok","Err","Some","None",
  "src/runtime/gate_log.rs","src/cloudflare/GateShard.ts","src/cloudflare/Sql.ts","src/storage/sqlite.rs","src/storage/postgres.rs","src/agent/loop.rs","src/tools/dispatch.rs","src/session/resume.rs",
  "crates/nanocode-gates/src/lib.rs","crates/nanocode-gatelog/src/codec.rs","crates/nanocode-store-sqlite/src/lib.rs","crates/nanocode-store-sql/src/pg.rs","packages/runtime/src/durable.ts","tests/crash_recovery.rs","benches/workload_t.rs","Cargo.toml",
  "SELECT","INSERT","UPDATE","DELETE","BEGIN","COMMIT","ROLLBACK","PRAGMA","CREATE","TABLE","INDEX","VALUES","WHERE","ORDER","LIMIT","WITHOUT",
  "ROWID","BLOB","INTEGER","TEXT","PRIMARY","KEY","FOREIGN","UNIQUE","TRANSACTION","IMMEDIATE","DEFERRED","WAL","FULL","NORMAL","CHECKPOINT","VACUUM",
  "checkpoint","snapshot","segment","manifest","compact","reopen","replay","evict","fence","epoch","lease","cursor","spill","chunk","frame","digest",
  "blake3","zstd","fastcdc","splitmix64","sha256","crc32","varint","leb128","protobuf","json","sse","http2","grpc","tcp","tls","fsync",
  "fdatasync","write_bytes","read_bytes","wchar","rchar","rows_read","rows_written","statements","bound_bytes","peak_rss_mb","heap_used","wasm_memory","isolate_limit","headroom","latency_ms","throughput",
  "INFO","DEBUG","WARN","ERROR","TRACE","PASS","FAIL","SKIP","OK","RUNNING","FINISHED","ABORTED","RETRY","TIMEOUT","COMMITTED","PERSISTED",
  "tool_use","tool_result","content_block","input_json_delta","text_delta","message_start","message_delta","message_stop","end_turn","stop_reason","usage","input_tokens","output_tokens","cache_read","cache_write","request_id",
  "session_id","turn_id","round_idx","call_idx","seq_no","root_seq","parent_id","batch_id","shard_id","worker_id","object_id","node_id","tx_id","lsn","offset","length",
  "0x0001","0x00ff","0x1000","0x4000","0x8000","2048","4096","8192","16384","32768","65536","131072","524288","2097152","2516582","134217728",
  "diff","index","@@","-142,7","+142,11","---","+++","a/src/gate.rs","b/src/gate.rs","assert_eq!","expect","unwrap","map_err","collect","iter","into_iter",
  "tokio::spawn","futures::join_all","Arc::clone","Mutex::lock","RwLock::read","AtomicU64","Ordering::AcqRel","Vec::with_capacity","HashMap::new","BTreeMap::new","BufWriter::new","File::sync_all","Connection::open","Pool::acquire","SqlHost::transaction","GateStore::append",
  "test_parallel_fanout","test_mid_turn_kill","test_2mib_spill","test_chunk_dedup","test_cold_resume","test_wal_checkpoint","test_orphan_cleanup","test_byte_retention","elapsed=1.42ms","elapsed=0.38ms","elapsed=4.91ms","status=200","status=204","bytes=8192","bytes=32768","bytes=131072",
  "worker","durable","object","sqlite","postgres","journal","append","truncate","verify","parity","stream","buffer","socket","handle","metric","sample"
};

static inline uint64_t next_u64(uint64_t *s) {
  *s += 0x9e3779b97f4a7c15ULL;
  uint64_t z = *s;
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
  return z ^ (z >> 31);
}

static inline uint64_t mix64(uint64_t x) {
  uint64_t s = x;
  return next_u64(&s);
}

static inline void b64_32(uint64_t *s, char out[32]) {
  uint64_t a = next_u64(s);
  uint64_t b = next_u64(s);
  uint64_t c = next_u64(s);
  for (int i = 0; i < 11; i++) out[i] = B64[(a >> (i * 5)) & 63ULL];
  for (int i = 0; i < 11; i++) out[11 + i] = B64[(b >> (i * 5)) & 63ULL];
  for (int i = 0; i < 10; i++) out[22 + i] = B64[(c >> (i * 5)) & 63ULL];
}

static void gen_structured(uint64_t seed, char *buf, size_t len) {
  uint64_t s = seed;
  size_t pos = 0;
  size_t tok = 0;
  while (pos < len) {
    const char *w = VOCAB[next_u64(&s) & 255ULL];
    if (tok > 0) {
      buf[pos++] = (tok % 12 == 0) ? '\n' : ' ';
      if (pos >= len) break;
    }
    size_t wlen = strlen(w);
    size_t copy = len - pos;
    if (wlen < copy) copy = wlen;
    memcpy(buf + pos, w, copy);
    pos += copy;
    tok++;
  }
}

static void gen_mutated_shared(uint64_t seed, uint64_t turn, uint64_t round, uint64_t call_idx, char *buf, size_t len) {
  char base[65536];
  gen_structured(0x5348415245445f42ULL, base, sizeof(base));
  size_t base_off = (size_t)((round * 16384ULL) % 32768ULL);
  size_t avail = sizeof(base) - base_off;
  size_t copy = len < avail ? len : avail;
  memcpy(buf, base + base_off, copy);
  if (copy < len) memset(buf + copy, '.', len - copy);

  size_t patch_len = len < 4096 ? len : 4096;
  size_t max_off = (len > patch_len) ? (len - patch_len) : 1;
  size_t patch_off = (size_t)((turn * 4096ULL + round * 1024ULL + call_idx * 128ULL) % max_off);
  gen_structured(seed, buf + patch_off, patch_len);
}

static void gen_mixed_entropy(uint64_t seed, char *buf, size_t len) {
  uint64_t s = seed;
  size_t pos = 0;
  size_t line_idx = 0;
  char line[512];
  while (pos < len) {
    size_t llen = 0;
    if (line_idx % 10 < 7) {
      for (int i = 0; i < 10; i++) {
        if (i > 0) line[llen++] = ' ';
        const char *w = VOCAB[next_u64(&s) & 255ULL];
        size_t wlen = strlen(w);
        memcpy(line + llen, w, wlen);
        llen += wlen;
      }
      line[llen++] = '\n';
    } else {
      uint64_t h1 = next_u64(&s);
      uint64_t h2 = next_u64(&s);
      char r[32];
      b64_32(&s, r);
      int n = snprintf(line, sizeof(line), "trace=%016" PRIx64 ":%016" PRIx64 " b64=%.32s\n", h1, h2, r);
      llen = (n > 0) ? (size_t)n : 0;
    }
    size_t copy = len - pos;
    if (llen < copy) copy = llen;
    memcpy(buf + pos, line, copy);
    pos += copy;
    line_idx++;
  }
}

static int write_all(int fd, const char *buf, size_t len) {
  size_t off = 0;
  while (off < len) {
    ssize_t n = write(fd, buf + off, len - off);
    if (n < 0) {
      if (errno == EINTR) continue;
      return -1;
    }
    off += (size_t)n;
  }
  return 0;
}

static void log_exec(const char *log_path, const char *tool_id, uint64_t turn, uint64_t round, uint64_t call_idx) {
  int fd = open(log_path, O_WRONLY | O_CREAT | O_APPEND, 0644);
  if (fd < 0) return;
  char escaped[256];
  size_t ei = 0;
  for (size_t i = 0; tool_id && tool_id[i] && ei + 2 < sizeof(escaped); i++) {
    unsigned char ch = (unsigned char)tool_id[i];
    if (ch == '"' || ch == '\\') {
      escaped[ei++] = '\\';
      escaped[ei++] = (char)ch;
    } else if (ch >= 0x20 && ch < 0x7f) {
      escaped[ei++] = (char)ch;
    }
  }
  escaped[ei] = '\0';
  char rec[512];
  int n = snprintf(rec, sizeof(rec),
    "{\"id\":\"%s\",\"turn\":%" PRIu64 ",\"round\":%" PRIu64 ",\"call\":%" PRIu64 ",\"pid\":%ld}\n",
    escaped, turn, round, call_idx, (long)getpid());
  if (n > 0) {
    (void)write_all(fd, rec, (size_t)n);
    (void)fsync(fd);
  }
  close(fd);
}

int main(int argc, char **argv) {
  uint64_t t_start = now_ns();
  if (argc < 4) {
    fprintf(stderr, "usage: %s <turn> <round> <call_idx> [tool_id]\n", argv[0]);
    return 2;
  }
  uint64_t turn = strtoull(argv[1], NULL, 10);
  uint64_t round = strtoull(argv[2], NULL, 10);
  uint64_t call_idx = strtoull(argv[3], NULL, 10);
  const char *tool_id = (argc >= 5) ? argv[4] : "";

  const char *log_path = getenv("WT_EXEC_LOG");
  if (log_path && log_path[0] != '\0') {
    log_exec(log_path, tool_id, turn, round, call_idx);
  }

  size_t total_bytes;
  const char *kind;
  int kind_code;
  if (call_idx < 6) {
    total_bytes = 8192;
    kind = "structured_code";
    kind_code = 0;
  } else if (call_idx == 6) {
    total_bytes = 32768;
    kind = "mutated_shared";
    kind_code = 1;
  } else {
    uint64_t turn_num = turn + 1;
    total_bytes = 131072;
    if (round == 2) {
      if (turn_num % 10 == 0) total_bytes = SPIKE_2_4_MIB;
      else if (turn_num % 10 == 5) total_bytes = BURST_512_KIB;
    }
    kind = "mixed_entropy";
    kind_code = 2;
  }

  uint64_t seed = mix64(0x545f574f524b4c4fULL ^ (turn << 32) ^ (round << 16) ^ call_idx);
  uint64_t tag = mix64(seed ^ 0xcafebabe12345678ULL);

  char header[128];
  char footer[128];
  int hlen = snprintf(header, sizeof(header), "[wt:t=%" PRIu64 ":r=%" PRIu64 ":c=%" PRIu64 ":kind=%s:bytes=%zu]\n",
                      turn, round, call_idx, kind, total_bytes);
  int flen = snprintf(footer, sizeof(footer), "\n[wt:end:%" PRIu64 ":%" PRIu64 ":%" PRIu64 ":%016" PRIx64 "]",
                      turn, round, call_idx, tag);
  if (hlen < 0 || flen < 0 || (size_t)hlen + (size_t)flen > total_bytes) {
    fprintf(stderr, "invalid size calculation\n");
    return 1;
  }

  char *buf = (char *)malloc(total_bytes);
  if (!buf) {
    perror("malloc");
    return 1;
  }
  memcpy(buf, header, (size_t)hlen);
  size_t body_len = total_bytes - (size_t)hlen - (size_t)flen;
  if (kind_code == 0) {
    gen_structured(seed, buf + hlen, body_len);
  } else if (kind_code == 1) {
    gen_mutated_shared(seed, turn, round, call_idx, buf + hlen, body_len);
  } else {
    gen_mixed_entropy(seed, buf + hlen, body_len);
  }
  memcpy(buf + hlen + body_len, footer, (size_t)flen);

  if (write_all(STDOUT_FILENO, buf, total_bytes) != 0) {
    perror("write");
    free(buf);
    return 1;
  }
  uint64_t t_end = now_ns();
  const char *timing_log = getenv("WT_TIMING_LOG");
  if (timing_log && timing_log[0]) {
    int fd = open(timing_log, O_WRONLY | O_CREAT | O_APPEND, 0644);
    if (fd >= 0) {
      char line[160];
      int n = snprintf(line, sizeof(line), "%" PRIu64 " %" PRIu64 " %" PRIu64 " %" PRIu64 " %" PRIu64 "\n",
                       turn, round, call_idx, t_start, t_end);
      if (n > 0) {
        ssize_t ignored = write(fd, line, (size_t)n);
        (void)ignored;
      }
      close(fd);
    }
  }
  free(buf);
  return 0;
}
