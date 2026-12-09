#!/bin/bash
# prio.sh CMD...: raise this process to nice ${PRIO_NICE:--10} (needs passwordless sudo for renice) and exec CMD as the
# same user with the same environment, so timed runs keep their CPU share when unrelated nice-0 work (builds) shares
# the machine. Measured runs still take the measurement lock.
sudo -n renice -n "${PRIO_NICE:--10}" -p $$ >/dev/null || echo "prio.sh: renice failed, running at $(nice)" >&2
exec "$@"
