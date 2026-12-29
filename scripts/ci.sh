#!/usr/bin/env bash
# Validate, type-check, test, and compare visuals. Costs no model tokens: no check uses a real model,
# and the real terminal checks run against a local server with a fake key.
#
# SKYGGN_SKIP_TERMINAL=1 leaves the real claude checks out. They show as skipped, not passed.
# SKYGGN_CLAUDE=<path> runs everything on another Claude Code build than the one on the PATH.
# SKYGGN_ALT_CLAUDE=<path> names the second build the tests also run on: by default the Desktop
# app's own, the newest by version under ~/.claude/remote/ccd-cli/, when it is there and differs.
# SKYGGN_ALT_CLAUDE=none leaves that out; a name that is no program to run fails that stage.
# Each build's tests leave out the files that build cannot run (scripts/lib/builds.sh): a skipped
# stage names each one, so a file left out never reads as passed.
# SKYGGN_CI_PART picks the part of a run. all, the default, runs the build part, the commit part and
# then the slow part. build runs every check on a claude build and writes go, the script specs and the
# slow specs as skipped. commit runs go and the script specs alone and calls no claude itself (one spec
# runs claude plugin validate when a claude is on the PATH), and writes the slow specs as skipped. slow
# runs the specs under scripts/specs/slow/ alone, one file at a time: run it before a release. The
# summary of commit or slow reads only that part's stages, each skipped spec test named. stack runs alone
# the native check, which downloads the stack's programs, then the two stack checks on the cache it filled
# (scripts/ci/native.sh); no other part runs it, and its summary reads those three records alone.
# SKYGGN_CI_LANES=1 runs the build part's lanes side by side after its head (scripts/ci/), each
# heavy step under one lock at a time, the two stack checks at offsets of their own
# (SKYGGN_CI_GRAFANA_OFFSET and SKYGGN_CI_ALLOY_OFFSET, 12000 and 13000 by default). Its stages and
# summary read as those of a run one step at a time. A lane that ends before its last step fails the run.
# SKYGGN_CI_LOCK names a lock folder that runs side by side share; a relative one is read from the folder
# ci.sh was started in.
# SKYGGN_CI_SPEC_FILES=<n> runs that many spec files side by side in the commit part; unset or empty,
# node's own default. Any value but a whole number of 1 or more fails the script specs stage. The slow
# part runs one file at a time whatever it says.
set -u
case "${SKYGGN_CI_LOCK:-}" in
  '' | /*) ;;
  *) SKYGGN_CI_LOCK="$PWD/$SKYGGN_CI_LOCK"; export SKYGGN_CI_LOCK ;;
esac
cd "$(dirname "$0")/.."
export NODE_NO_WARNINGS=1
PART="${SKYGGN_CI_PART:-all}"
case "$PART" in
  all | build | commit | slow | stack) ;;
  *) echo "SKYGGN_CI_PART is all, build, commit, slow or stack, not $PART"; exit 2 ;;
esac
# Both stack checks read SKYGGN_GRAFANA_OFFSET: in lanes they would start their stacks on one block.
# The commit and slow parts start no stack check, so they run with the variable set.
if [ "$PART" != commit ] && [ "$PART" != slow ] && [ "${SKYGGN_CI_LANES:-}" = 1 ] && [ -n "${SKYGGN_GRAFANA_OFFSET+set}" ]; then
  echo "SKYGGN_CI_LANES=1 gives each stack check its own offset: unset SKYGGN_GRAFANA_OFFSET, and set SKYGGN_CI_GRAFANA_OFFSET or SKYGGN_CI_ALLOY_OFFSET"
  exit 2
fi
rm -rf .ci && mkdir -p .ci
: > .ci/stages.tsv

# shellcheck source=ci/lib.sh
. scripts/ci/lib.sh

# The commit part: go and the script specs. The build part writes both as skipped: they hang on the
# commit, not the build, so a run of several builds runs them once (SKYGGN_CI_PART=commit). Skipped is
# not passed.
commit_part() {
  if [ "$PART" = build ]; then
    stage go skipped 'left out with SKYGGN_CI_PART=build: run once for this commit, by SKYGGN_CI_PART=commit'
    stage 'script specs' skipped 'left out with SKYGGN_CI_PART=build: run once for this commit, by SKYGGN_CI_PART=commit'
  else
    # shellcheck source=ci/commit.sh
    . scripts/ci/commit.sh
  fi
}

# The slow part: the specs under scripts/specs/slow/. The build and commit parts write it as skipped: it
# runs before a release, not on every change. Skipped is not passed.
slow_part() {
  if [ "$PART" = build ] || [ "$PART" = commit ]; then
    stage 'slow specs' skipped "left out with SKYGGN_CI_PART=$PART: run before a release, by SKYGGN_CI_PART=slow"
  else
    # shellcheck source=ci/slow.sh
    . scripts/ci/slow.sh
  fi
}

# The lanes' lock folder, .ci/.lock, goes once its run is done; one named by SKYGGN_CI_LOCK is shared.
locks_done() {
  if [ -z "${SKYGGN_CI_LOCK:-}" ]; then rm -rf -- "$CI_LOCKS"; fi
}

# The stack part: the native check, then the two stack checks, one after another.
if [ "$PART" = stack ]; then
  # shellcheck source=ci/native.sh
  . scripts/ci/native.sh
  locks_done
  node scripts/ci-summary.mjs --part stack | tee .ci/summary.txt
  exit "${PIPESTATUS[0]}"
fi

# The commit part and the slow part run no build, so the summary reads their own stages alone.
if [ "$PART" = commit ] || [ "$PART" = slow ]; then
  if [ "$PART" = commit ]; then commit_part; fi
  slow_part
  locks_done
  node scripts/ci-summary.mjs --part "$PART" | tee .ci/summary.txt
  exit "${PIPESTATUS[0]}"
fi

if [ "${SKYGGN_CI_LANES:-}" != 1 ]; then
  # One step at a time: the head, the sessions, the stack, the tests, the commit part, then the slow part.
  held heavy . scripts/ci/head.sh
  . scripts/ci/sessions.sh
  . scripts/ci/stack.sh
  . scripts/ci/tests.sh
  commit_part
  slow_part
else
  # The head in the foreground, then three lanes side by side, each with its stage lines in
  # .ci/stages.<lane>.tsv and its output in .ci/lane.<lane>.log. The lanes stay in ci.sh's process group,
  # so a Ctrl-C reaches every lane and every check as it does one step at a time, and a kill of the group
  # ends them all. A stop by INT, TERM or HUP sends TERM once to the whole group when ci.sh leads it, as it
  # does when a terminal starts it, else to each lane and every process under it in ci.sh's group. Each
  # lane keeps its traps, so it ends once its step has ended, never starting another; a step a lane
  # started as the TERM went out gets one too. A process in a group of its own, such as a stack check's
  # tear-down, gets none: its starter waits for it. ci.sh then waits for every process it stopped to end,
  # up to two minutes, so a stack check has torn its stack down before ci.sh exits, and each lane's traps
  # remove its tests' copy and free its lock. What is left of them then gets KILL, and ci.sh waits up to 3 s
  # more for it to be gone.
  CI_STAGES=.ci/stages.head.tsv
  held heavy . scripts/ci/head.sh
  LANES=''
  LEADS=''
  GROUP="$(ps -o pgid= -p "$$" | tr -d ' ')"
  if [ "$GROUP" = "$$" ]; then LEADS=1; fi
  # in_group <pids>: those of the pids, one word with spaces around each, that run in ci.sh's process group
  in_group() {
    ps -A -o pid= -o pgid= | awk -v all="$1" -v g="$GROUP" '$2 == g && index(all, " " $1 " ") { print $1 }'
  }
  # ours <pid…>: those pids and every process under them, of ci.sh's process group alone
  ours() {
    in_group " $(ci_under "$@") "
  }
  lanes_stop() {
    local c l p told new left until
    # ci.sh itself keeps on through the TERM it sends
    trap '' INT TERM HUP
    told=" $(echo $(ours $LANES)) "
    # shellcheck disable=SC2086 # each pid a word
    if [ -n "$LEADS" ]; then kill -TERM -- "-$$"; else kill -TERM $told; fi 2> /dev/null
    until=$((SECONDS + 120))
    while :; do
      # a pid gone from the group is a process that ended, or one a pid was given again
      left="$(in_group "$told")"
      if [ -z "$left" ]; then break; fi
      if [ "$SECONDS" -ge "$until" ]; then
        # shellcheck disable=SC2086 # each pid a word
        kill -KILL $left 2> /dev/null
        # what got KILL is waited for: one killed and still unreaped is still in the group, so up to 3 s
        # more, five looks a second
        until=$((SECONDS + 3))
        # shellcheck disable=SC2086 # each pid a word
        while [ -n "$(in_group " $(echo $left) ")" ] && [ "$SECONDS" -lt "$until" ]; do sleep 0.2; done
        break
      fi
      # a lane's step that was not there when the TERM went out
      new="$(ps -A -o pid= -o ppid= | awk -v lanes=" $LANES " -v told="$told" 'index(lanes, " " $2 " ") && !index(told, " " $1 " ") { print $1 }')"
      if [ -n "$new" ]; then
        # shellcheck disable=SC2086 # each pid a word
        new="$(echo $(ours $new))"
        # shellcheck disable=SC2086 # each pid a word
        kill -TERM $new 2> /dev/null
        told="$told$new "
      fi
      sleep 0.2
    done
    # shellcheck disable=SC2086 # each pid a word
    wait $LANES
    # a lock still named for this run's shells goes too
    CI_ME="$$"
    for l in "$CI_LOCKS"/*; do
      case "$l" in *.gone.*) continue ;; esac
      c="$(cat "$l" 2> /dev/null)"
      p="${c%% *}"
      if [ -n "$p" ]; then case " $$ $LANES " in *" $p "*) ci_drop "$l" "$c" ;; esac; fi
    done
    exit "$1"
  }
  trap 'lanes_stop 130' INT
  trap 'lanes_stop 143' TERM
  trap 'lanes_stop 129' HUP
  # Each lane ends with exit 0 once its last step is done: an exit of another code, by a signal or by
  # an error in a part file, is a lane that ended early.
  (CI_LANE=1; ci_traps; CI_STAGES=.ci/stages.stack.tsv; . scripts/ci/stack.sh; exit 0) > .ci/lane.stack.log 2>&1 < /dev/null &
  LANES="$!"
  (CI_LANE=1; ci_traps; CI_STAGES=.ci/stages.sessions.tsv; . scripts/ci/sessions.sh; exit 0) > .ci/lane.sessions.log 2>&1 < /dev/null &
  LANES="$LANES $!"
  (CI_LANE=1; ci_traps; CI_STAGES=.ci/stages.tests.tsv; . scripts/ci/tests.sh; CI_STAGES=.ci/stages.commit.tsv; commit_part; CI_STAGES=.ci/stages.slow.tsv; slow_part; exit 0) > .ci/lane.tests.log 2>&1 < /dev/null &
  LANES="$LANES $!"
  ENDED=''
  set -- stack sessions tests
  for p in $LANES; do
    wait "$p"
    code=$?
    if [ "$code" != 0 ]; then ENDED="$ENDED $1:$code"; fi
    shift
  done
  trap - INT TERM HUP
  CI_STAGES=.ci/stages.tsv
  # in the order of a run one step at a time
  for lane in head sessions stack tests commit slow; do
    if [ -f ".ci/stages.$lane.tsv" ]; then cat ".ci/stages.$lane.tsv" >> .ci/stages.tsv; fi
  done
  for lane in sessions stack tests; do
    echo "---- the $lane lane: .ci/lane.$lane.log ----"
    cat ".ci/lane.$lane.log"
  done
  for e in $ENDED; do
    stage "the ${e%%:*} lane" failed "it ended with exit ${e#*:} before its last step: see .ci/lane.${e%%:*}.log"
  done
fi
locks_done

node scripts/ci-summary.mjs | tee .ci/summary.txt
CODE="${PIPESTATUS[0]}"
# a lane that ended early fails the run, whatever the summary read
if [ -n "${ENDED:-}" ] && [ "$CODE" = 0 ]; then CODE=1; fi
exit "$CODE"
