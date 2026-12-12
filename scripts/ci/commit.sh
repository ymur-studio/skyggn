# shellcheck shell=bash
# The commit part: go and the script specs. It starts no Claude Code session; access.spec.mjs runs
# claude plugin validate when a claude is on the PATH. Sourced by scripts/ci.sh, last in a run, or
# alone with SKYGGN_CI_PART=commit.

# The dashboards' Go code (cmd/, internal/): go mod verify, gofmt, go vet and go test, offline from
# the module cache. Without Go 1.26, or without the SDK in the module cache, it shows as skipped;
# SKYGGN_WANT_GO=1 fails it instead. What each command said is in .ci/go.log.
IFS=$'\t' read -r GO_STATUS GO_WHY < <(node scripts/go-check.mjs)
stage go "${GO_STATUS:-failed}" "${GO_WHY:-the go check printed no stage: see .ci/go.log}"

# Every spec file in one run, each in a process of its own, the look spec among them: it holds
# itself to four minutes of its own processor time. One stage, one log, failed when node
# fails. The summary names each spec test node skipped there, with its reason. The run loads
# scripts/specs/no-network.mjs first, through NODE_OPTIONS, which every node child inherits: a
# connection off this computer is refused. A heavy step. The specs' own stacks keep
# off the ports of the offsets SKYGGN_SPEC_HELD_OFFSETS lists, the stack checks' offsets of a run in
# lanes beside them: SKYGGN_CI_HELD_OFFSETS, else SKYGGN_CI_GRAFANA_OFFSET and SKYGGN_CI_ALLOY_OFFSET
# (12000 and 13000 by default). SKYGGN_CI_SPEC_FILES, a whole number of 1 or more, is how many spec
# files run side by side (node's --test-concurrency); unset or empty, node's own default. Any other
# value fails the stage, and no spec runs.
SPECS=0
NO_NETWORK="--import=\"$PWD/scripts/specs/no-network.mjs\" ${NODE_OPTIONS:-}"
HELD_OFFSETS="${SKYGGN_CI_HELD_OFFSETS:-${SKYGGN_CI_GRAFANA_OFFSET:-12000},${SKYGGN_CI_ALLOY_OFFSET:-13000}}"
SPEC_FILES="${SKYGGN_CI_SPEC_FILES:-}"
case "$SPEC_FILES" in
  '') SKYGGN_SPEC_HELD_OFFSETS="$HELD_OFFSETS" NODE_OPTIONS="$NO_NETWORK" held heavy node --test scripts/specs/*.spec.mjs > .ci/specs.log 2>&1 || SPECS=1 ;;
  *[!0-9]*) SPECS=wrong ;;
  # digits, one of them not 0: node is handed the number without its leading zeros
  *[1-9]*) SKYGGN_SPEC_HELD_OFFSETS="$HELD_OFFSETS" NODE_OPTIONS="$NO_NETWORK" held heavy node --test-concurrency="${SPEC_FILES#"${SPEC_FILES%%[1-9]*}"}" --test scripts/specs/*.spec.mjs > .ci/specs.log 2>&1 || SPECS=1 ;;
  *) SPECS=wrong ;;
esac
case "$SPECS" in
  0) stage 'script specs' passed ;;
  1) stage 'script specs' failed 'see .ci/specs.log' ;;
  *) stage 'script specs' failed 'SKYGGN_CI_SPEC_FILES takes a whole number, 1 or more' ;;
esac
