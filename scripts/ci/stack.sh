# shellcheck shell=bash
# The stack lane: the Alloy check, the longest step of a run. Sourced by scripts/ci.sh after the
# sessions, or in a lane of its own with SKYGGN_CI_LANES=1.
#
# Alloy in the collector's place and forwarding to stand-in remotes: its own stack at offset 13000
# unless SKYGGN_GRAFANA_OFFSET says otherwise, and in lanes at SKYGGN_CI_ALLOY_OFFSET, 13000 by
# default, given to this check alone. What each list of groups sends is proven on a real claude behind
# a fake model in tmux; without either it runs every other proof and ends skipped, naming the one it
# left out. Without the stack's binaries and Alloy in the cache it is skipped.
if [ "${SKYGGN_SKIP_TERMINAL:-}" = 1 ]; then
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/grafana-alloy.json
elif [ "${SKYGGN_CI_LANES:-}" = 1 ]; then
  SKYGGN_GRAFANA_OFFSET="${SKYGGN_CI_ALLOY_OFFSET:-13000}" node scripts/grafana-alloy-check.mjs
else
  node scripts/grafana-alloy-check.mjs
fi
