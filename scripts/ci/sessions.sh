# shellcheck shell=bash
# The sessions lane: the real-engine checks that start claude sessions, one after another. Sourced by
# scripts/ci.sh after the head, or in a lane of its own with SKYGGN_CI_LANES=1.
if [ "${SKYGGN_SKIP_TERMINAL:-}" = 1 ]; then
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/background.json
  printf '{"missing":"left out with SKYGGN_SKIP_TERMINAL=1","proofs":{}}' > .ci/agents.json
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/workflows.json
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/backdrop.json
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/install.json
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/grafana.json
else
  node scripts/background-check.mjs
  node scripts/agent-check.mjs
  # Nine sessions, as many at a time as the processors less one (at least one): a heavy step.
  held heavy node scripts/workflow-check.mjs
  # The backdrop's put-back at a start, read through a fixture mod's clear. Skipped, never passed, on a
  # build with no theme (before 2.1.330), where it proves only that the session starts clean.
  node scripts/backdrop-check.mjs
  # The install by name: a commit of this tree in a local repo that answers for the repository's address,
  # installed into a throwaway config, the copy held to mod/ in that commit file for file, no package
  # manager asked, and one session on it whose pane's foot says the tree's version. Offline in a network
  # namespace with loopback alone where one can be made; elsewhere git is held to local paths, and Claude
  # Code's own HTTPS downloads still go out.
  node scripts/install-check.mjs
  # Its own stack on its own ports (SKYGGN_GRAFANA_OFFSET, 12000 by default): a person's own stack
  # and history are never touched. Without the stack's binaries in the cache it is skipped. In lanes it
  # runs at SKYGGN_CI_GRAFANA_OFFSET, 12000 by default, given to this check alone, and under the grafana
  # lock, so builds run side by side never start two plain stacks at once.
  if [ "${SKYGGN_CI_LANES:-}" = 1 ]; then
    SKYGGN_GRAFANA_OFFSET="${SKYGGN_CI_GRAFANA_OFFSET:-12000}" held grafana node scripts/grafana-check.mjs
  else
    held grafana node scripts/grafana-check.mjs
  fi
fi
