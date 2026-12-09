#!/usr/bin/env bash
# Validate, type-check, test, and compare visuals. Costs no model tokens: no agent is started,
# and the real terminal checks run against a local server with a fake key.
#
# SKYGGN_SKIP_TERMINAL=1 leaves the real claude checks out. They show as skipped, not passed.
# SKYGGN_CLAUDE=<path> runs everything on another Claude Code build than the one on the PATH.
# SKYGGN_ALT_CLAUDE=<path> names the second build the tests also run on: by default the Desktop
# app's own, when it is there and differs. SKYGGN_ALT_CLAUDE=none leaves that out.
# Each build's tests leave out the files that build cannot run (scripts/lib/builds.sh): a skipped
# stage names each one, so a file left out never reads as passed.
set -u
cd "$(dirname "$0")/.."
export NODE_NO_WARNINGS=1
rm -rf .ci && mkdir -p .ci
: > .ci/stages.tsv

stage() { printf '%s\t%s\t%s\n' "$1" "$2" "${3:-}" >> .ci/stages.tsv; echo "[$2] $1${3:+: $3}"; }

CLAUDE="${SKYGGN_CLAUDE:-claude}"
export SKYGGN_CLAUDE="$CLAUDE"
ENGINE="$("$CLAUDE" --version 2>/dev/null | awk '{print $1}')"
if [ -n "$ENGINE" ]; then stage engine passed "Claude Code $ENGINE"; else stage engine failed "$CLAUDE did not run"; fi

# The mod's outside access must stay on the approved list.
if "$CLAUDE" plugin validate . > .ci/validate.log 2>&1; then stage validate passed; else stage validate failed 'see .ci/validate.log'; fi
# The same report as data, for its warnings: the text's marks change with the terminal.
"$CLAUDE" plugin validate --json . > .ci/validate.json 2> .ci/validate-json.err
sed -n 's/.*register.tsx calls: //p' .ci/validate.log | sed 's/ (via [^)]*)//g' | tr ',' '\n' | sed 's/^ *//' | sort > .ci/calls.txt
if diff -u tests/allowed-calls.txt .ci/calls.txt > .ci/calls.diff; then
  stage 'outside access' passed "$(wc -l < .ci/calls.txt | tr -d ' ') call types, none new"
else
  stage 'outside access' failed 'call types changed: see .ci/calls.diff'
fi

# What the mod listens to must stay on its approved list too. A script splits that line: an
# entry can hold a comma, and engine builds differ in the notes they add to one.
node scripts/inbound-hooks.mjs .ci/validate.log > .ci/hooks.txt
if diff -u tests/allowed-hooks.txt .ci/hooks.txt > .ci/hooks.diff; then
  stage 'inbound hooks' passed "$(wc -l < .ci/hooks.txt | tr -d ' ') hooks, none new"
else
  stage 'inbound hooks' failed 'hooks changed: see .ci/hooks.diff'
fi

# What validate warns of must stay on the known list: a new warning fails, though validate passes.
if node scripts/validate-warnings.mjs .ci/validate.json > .ci/warnings.txt; then
  stage 'validate warnings' passed "$(grep -c '^known: ' .ci/warnings.txt) warnings, each on the known list"
else
  stage 'validate warnings' failed 'a new warning, or a report it could not read: see .ci/warnings.txt'
fi

# The real terminal check goes first: loading the mod is also what lays the engine's types.
if [ "${SKYGGN_SKIP_TERMINAL:-}" = 1 ]; then
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/terminal.json
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/background.json
  printf '{"missing":"left out with SKYGGN_SKIP_TERMINAL=1","proofs":{}}' > .ci/agents.json
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/workflows.json
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/backdrop.json
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/grafana.json
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/grafana-alloy.json
else
  node scripts/terminal-check.mjs
  node scripts/background-check.mjs
  node scripts/agent-check.mjs
  node scripts/workflow-check.mjs
  # The backdrop's put-back at a start, read through a fixture mod's clear. Skipped, never passed, on a
  # build with no theme (before 2.1.330), where it proves only that the session starts clean.
  node scripts/backdrop-check.mjs
  # Its own stack on its own ports (SKYGGN_GRAFANA_OFFSET, 12000 by default): a person's own stack
  # and history are never touched. Without the stack's binaries in the cache it is skipped.
  node scripts/grafana-check.mjs
  # Alloy in the collector's place and forwarding to stand-in remotes: its own stack at offset
  # 13000 unless SKYGGN_GRAFANA_OFFSET says otherwise. What each list of groups sends is proven
  # on a real claude behind a fake model in tmux; without either it runs every other proof and
  # ends skipped, naming the one it left out. Without the stack's binaries and Alloy in the cache
  # it is skipped.
  node scripts/grafana-alloy-check.mjs
fi

# The type-check says whose types it used. They are the engine's own only once this build has
# loaded the mod: against another build's it shows as skipped, not passed.
IFS=$'\t' read -r TYPES_STATUS TYPES_WHY < <(node scripts/type-check.mjs "$ENGINE")
stage 'type-check' "${TYPES_STATUS:-failed}" "${TYPES_WHY:-the type-check did not run}"

# ---- the tests, a build at a time ----
# shellcheck source=lib/builds.sh
. scripts/lib/builds.sh
# Runs the tests on one build from a copy of the mod outside the repo, without the files that build cannot
# run, and says what it left out as a skipped stage: left out is not passed. Outside the repo, because a
# copy under it would be run again by a later plugin test of the repo.
tests_on() {
  local cl="$1" log="$2" v copy f
  # a claude named by a path from here is still found from the copy
  case "$cl" in /*) ;; */*) cl="$PWD/$cl" ;; esac
  v="$(version_of "$cl")"
  # with no copy nothing runs, and a log with no counts fails the tests' check
  copy="$(mktemp -d "${TMPDIR:-/tmp}/skyggn-ci-tests.XXXXXX")" || { echo "no copy of the mod to run the tests from" > "$log"; return; }
  # the copy goes on a stop too: an interrupt, a kill or a closed terminal while the tests run
  trap "rm -rf -- '$copy'; exit 130" INT
  trap "rm -rf -- '$copy'; exit 143" TERM
  trap "rm -rf -- '$copy'; exit 129" HUP
  trap "rm -rf -- '$copy'" EXIT
  cp -a .claude-plugin hooks types tsconfig.json package.json tests "$copy/"
  while IFS= read -r f; do
    if [ -f "$copy/tests/$f" ]; then
      rm "$copy/tests/$f"
      stage "tests left out on Claude Code ${v:-of no version}" skipped "tests/$f left out: $(left_out_why "$v")"
    fi
  done < <(left_out "$v")
  (cd "$copy" && "$cl" plugin test .) > "$log" 2>&1
  rm -rf "$copy"
  trap - INT TERM HUP EXIT
}
# ---- end of the tests ----

tests_on "$CLAUDE" .ci/test.log
tail -4 .ci/test.log

# The same tests on a second engine build, when one is around: mods are on by default from
# Claude Code 2.1.287 in the terminal and 2.1.286 in the Desktop app, and the mods API gains events
# and methods from release to release. The Desktop app keeps its own build beside the one on the PATH.
ALT="${SKYGGN_ALT_CLAUDE:-$(ls -t "$HOME"/.claude/remote/ccd-cli/* 2>/dev/null | head -1)}"
if [ "$ALT" = none ] || [ -z "$ALT" ] || [ ! -x "$ALT" ]; then
  stage 'tests on a second engine' skipped 'no second Claude Code build found: set SKYGGN_ALT_CLAUDE'
else
  ALT_ENGINE="$("$ALT" --version 2>/dev/null | awk '{print $1}')"
  if [ "$ALT_ENGINE" = "$ENGINE" ]; then
    stage 'tests on a second engine' skipped "the other build found is also $ENGINE"
  else
    tests_on "$ALT" .ci/test-alt.log
    ALT_PASS="$(sed -n 's/^ *\([0-9][0-9]*\) pass$/\1/p' .ci/test-alt.log | tail -1)"
    ALT_FAIL="$(sed -n 's/^ *\([0-9][0-9]*\) fail$/\1/p' .ci/test-alt.log | tail -1)"
    if [ "${ALT_FAIL:-1}" = 0 ] && [ "${ALT_PASS:-0}" -gt 0 ]; then
      stage 'tests on a second engine' passed "Claude Code $ALT_ENGINE: $ALT_PASS passed, 0 failed"
    else
      stage 'tests on a second engine' failed "Claude Code ${ALT_ENGINE:-unknown}: ${ALT_PASS:-0} passed, ${ALT_FAIL:-?} failed: see .ci/test-alt.log"
    fi
  fi
fi

# The dashboards' Go code (cmd/, internal/): go mod verify, gofmt, go vet and go test, offline from
# the module cache. Without Go 1.26, or without the SDK in the module cache, it shows as skipped;
# SKYGGN_WANT_GO=1 fails it instead. What each command said is in .ci/go.log.
IFS=$'\t' read -r GO_STATUS GO_WHY < <(node scripts/go-check.mjs)
stage go "${GO_STATUS:-failed}" "${GO_WHY:-the go check printed no stage: see .ci/go.log}"

# Every spec file at once but the look's, then the look's by itself: it holds itself to four
# minutes of wall clock, which it can miss on time alone beside the others. One stage, one log,
# failed if either part fails. Both load scripts/specs/no-network.mjs first, through NODE_OPTIONS,
# which every node child inherits: a connection off this computer is refused.
SPECS_REST=0; SPECS_LOOK=0
NO_NETWORK="--import=\"$PWD/scripts/specs/no-network.mjs\" ${NODE_OPTIONS:-}"
NODE_OPTIONS="$NO_NETWORK" node --test $(ls scripts/specs/*.spec.mjs | grep -v '/look\.spec\.mjs$') > .ci/specs.log 2>&1 || SPECS_REST=1
NODE_OPTIONS="$NO_NETWORK" node --test scripts/specs/look.spec.mjs >> .ci/specs.log 2>&1 || SPECS_LOOK=1
if [ "$SPECS_REST" = 0 ] && [ "$SPECS_LOOK" = 0 ]; then stage 'script specs' passed; else stage 'script specs' failed 'see .ci/specs.log'; fi

node scripts/visual.mjs .ci/test.log > .ci/visual.log 2>&1

node scripts/ci-summary.mjs | tee .ci/summary.txt
exit "${PIPESTATUS[0]}"
