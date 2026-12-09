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

static void sleep_ms(uint64_t ms) {
  if (ms == 0) return;
  struct timespec req, rem;
  req.tv_sec = (time_t)(ms / 1000ULL);
  req.tv_nsec = (long)((ms % 1000ULL) * 1000000ULL);
  while (nanosleep(&req, &rem) == -1 && errno == EINTR) {
    req = rem;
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

static inline uint64_t mix64(uint64_t x) {
  x += 0x9e3779b97f4a7c15ULL;
  x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ULL;
  x = (x ^ (x >> 27)) * 0x94d049bb133111ebULL;
  return x ^ (x >> 31);
}

static void append_line_fsync(const char *path, const char *line) {
  if (!path || !path[0]) return;
  int fd = open(path, O_WRONLY | O_CREAT | O_APPEND, 0644);
  if (fd < 0) return;
  (void)write_all(fd, line, strlen(line));
  (void)fsync(fd);
  close(fd);
}

static void append_line_nofsync(const char *path, const char *line) {
  if (!path || !path[0]) return;
  int fd = open(path, O_WRONLY | O_CREAT | O_APPEND, 0644);
  if (fd < 0) return;
  (void)write_all(fd, line, strlen(line));
  close(fd);
}

static void escape_json(const char *in, char *out, size_t cap) {
  size_t j = 0;
  for (size_t i = 0; in && in[i] && j + 2 < cap; i++) {
    unsigned char ch = (unsigned char)in[i];
    if (ch == '"' || ch == '\\') {
      out[j++] = '\\';
      out[j++] = (char)ch;
    } else if (ch >= 0x20 && ch < 0x7f) {
      out[j++] = (char)ch;
    }
  }
  out[j] = '\0';
}

static void emit_payload_4k(const char *scenario, uint64_t turn, uint64_t round, uint64_t call_idx) {
  const size_t total = 4096;
  uint64_t seed = mix64(0x57465f5041594c4fULL ^ (turn << 32) ^ (round << 16) ^ call_idx);
  uint64_t tag = mix64(seed ^ 0xdeadbeef12345678ULL);
  char header[160], footer[160];
  int hlen = snprintf(header, sizeof(header), "[wf:s=%s:t=%" PRIu64 ":r=%" PRIu64 ":c=%" PRIu64 ":bytes=%zu]\n",
                      scenario, turn, round, call_idx, total);
  int flen = snprintf(footer, sizeof(footer), "\n[wf:end:%s:%" PRIu64 ":%" PRIu64 ":%" PRIu64 ":%016" PRIx64 "]",
                      scenario, turn, round, call_idx, tag);
  char buf[4096];
  memcpy(buf, header, (size_t)hlen);
  size_t pos = (size_t)hlen;
  size_t end_body = total - (size_t)flen;
  uint64_t s = seed;
  while (pos < end_body) {
    char chunk[96];
    uint64_t v = mix64(s++);
    int n = snprintf(chunk, sizeof(chunk), "ledger_row seq=%08" PRIu64 " digest=%016" PRIx64 " status=ok\n",
                     (uint64_t)(s - seed), v);
    size_t copy = end_body - pos;
    if ((size_t)n < copy) copy = (size_t)n;
    memcpy(buf + pos, chunk, copy);
    pos += copy;
  }
  memcpy(buf + end_body, footer, (size_t)flen);
  (void)write_all(STDOUT_FILENO, buf, total);
}

int main(int argc, char **argv) {
  uint64_t t_start = now_ns();
  if (argc < 5) {
    fprintf(stderr, "usage: %s <scenario> <turn> <round> <call> [tool_id] [effect]\n", argv[0]);
    return 2;
  }
  const char *scenario = argv[1];
  uint64_t turn = strtoull(argv[2], NULL, 10);
  uint64_t round = strtoull(argv[3], NULL, 10);
  uint64_t call_idx = strtoull(argv[4], NULL, 10);
  const char *tool_id = (argc >= 6) ? argv[5] : "";
  const char *effect = (argc >= 7) ? argv[6] : "none";

  const char *exec_log = getenv("WF_EXEC_LOG");
  const char *ledger_path = getenv("WF_LEDGER");
  const char *phase = getenv("WF_PHASE");
  if (!phase || !phase[0]) phase = "clean";
  const char *kill_ready = getenv("WF_KILL_READY");

  char esc_sc[64], esc_id[192], esc_ph[32], esc_ef[32];
  escape_json(scenario, esc_sc, sizeof(esc_sc));
  escape_json(tool_id, esc_id, sizeof(esc_id));
  escape_json(phase, esc_ph, sizeof(esc_ph));
  escape_json(effect, esc_ef, sizeof(esc_ef));

  char line[640];
  snprintf(line, sizeof(line),
    "{\"scenario\":\"%s\",\"phase\":\"%s\",\"event\":\"start\",\"id\":\"%s\",\"turn\":%" PRIu64 ",\"round\":%" PRIu64 ",\"call\":%" PRIu64 ",\"effect\":\"%s\",\"pid\":%ld,\"ts_ns\":%" PRIu64 "}\n",
    esc_sc, esc_ph, esc_id, turn, round, call_idx, esc_ef, (long)getpid(), t_start);
  append_line_fsync(exec_log, line);

  if (strcmp(scenario, "f1") == 0 && turn == 1) {
    if (strcmp(phase, "kill") == 0) {
      if (call_idx < 5) {
        sleep_ms(15ULL * (call_idx + 1));
      } else {
        sleep_ms(20000ULL);
      }
    } else {
      sleep_ms(5ULL);
    }
  } else if (strcmp(scenario, "f2") == 0 && turn == 1) {
    sleep_ms(2ULL);
  } else if (strcmp(effect, "external") == 0) {
    char lrec[640];
    snprintf(lrec, sizeof(lrec),
      "{\"scenario\":\"%s\",\"phase\":\"%s\",\"key\":\"%s\",\"turn\":%" PRIu64 ",\"round\":%" PRIu64 ",\"call\":%" PRIu64 ",\"amount\":1000,\"pid\":%ld,\"ts_ns\":%" PRIu64 "}\n",
      esc_sc, esc_ph, esc_id, turn, round, call_idx, (long)getpid(), now_ns());
    append_line_fsync(ledger_path, lrec);

    char cline[640];
    snprintf(cline, sizeof(cline),
      "{\"scenario\":\"%s\",\"phase\":\"%s\",\"event\":\"complete\",\"id\":\"%s\",\"turn\":%" PRIu64 ",\"round\":%" PRIu64 ",\"call\":%" PRIu64 ",\"effect\":\"external\",\"pid\":%ld,\"ts_ns\":%" PRIu64 "}\n",
      esc_sc, esc_ph, esc_id, turn, round, call_idx, (long)getpid(), now_ns());
    append_line_fsync(exec_log, cline);

    if (strcmp(scenario, "f3") == 0 && strcmp(phase, "kill") == 0 && turn == 1) {
      if (kill_ready && kill_ready[0]) {
        append_line_fsync(kill_ready, "LEDGER_COMMITTED\n");
      }
      sleep_ms(20000ULL);
    }

    char out[256];
    int n = snprintf(out, sizeof(out), "SETTLED:%s amount=1000 [wf:end:%s:%" PRIu64 ":%" PRIu64 ":%" PRIu64 ":ledger_ok]\n",
                     esc_id, esc_sc, turn, round, call_idx);
    if (n > 0) (void)write_all(STDOUT_FILENO, out, (size_t)n);
    uint64_t t_end = now_ns();
    const char *timing_log = getenv("WF_TIMING_LOG");
    if (timing_log && timing_log[0]) {
      char tline[160];
      snprintf(tline, sizeof(tline), "%" PRIu64 " %" PRIu64 " %" PRIu64 " %" PRIu64 " %" PRIu64 "\n",
               turn, round, call_idx, t_start, t_end);
      append_line_nofsync(timing_log, tline);
    }
    return 0;
  }

  emit_payload_4k(scenario, turn, round, call_idx);
  uint64_t t_end = now_ns();
  snprintf(line, sizeof(line),
    "{\"scenario\":\"%s\",\"phase\":\"%s\",\"event\":\"complete\",\"id\":\"%s\",\"turn\":%" PRIu64 ",\"round\":%" PRIu64 ",\"call\":%" PRIu64 ",\"effect\":\"%s\",\"pid\":%ld,\"ts_ns\":%" PRIu64 "}\n",
    esc_sc, esc_ph, esc_id, turn, round, call_idx, esc_ef, (long)getpid(), t_end);
  append_line_fsync(exec_log, line);

  const char *timing_log = getenv("WF_TIMING_LOG");
  if (timing_log && timing_log[0]) {
    char tline[160];
    snprintf(tline, sizeof(tline), "%" PRIu64 " %" PRIu64 " %" PRIu64 " %" PRIu64 " %" PRIu64 "\n",
             turn, round, call_idx, t_start, t_end);
    append_line_nofsync(timing_log, tline);
  }
  return 0;
}
