# shellcheck shell=bash
# What scripts/ci.sh and its part files share: the stage line, the lock a heavy step holds, and the
# tests on one build. Sourced from the repo's top folder, by ci.sh, and by scripts/ci-builds.sh for
# ci_under and ci_under_in.

# A stage's line: in .ci/stages.tsv, or in the file CI_STAGES names (a lane's own), and on the screen.
stage() { printf '%s\t%s\t%s\n' "$1" "$2" "${3:-}" >> "${CI_STAGES:-.ci/stages.tsv}"; echo "[$2] $1${3:+: $3}"; }

# What a stop must not leave behind: the tests' copy of the mod or the stack part's cache (CI_WORK), a lock this shell holds
# (CI_HELD) and the mark of a drop it is making (CI_MARK). A stop by INT, TERM or HUP removes them and ends
# the shell with 130, 143 or 129; an exit removes them too. A lane keeps the traps all along (CI_LANE), so
# a stop ends it once its step has ended, before it starts another.
CI_WORK=''
CI_HELD=''
CI_MARK=''
CI_LANE=''
CI_ME=''
CI_NONCE=''
ci_free() {
  if [ -n "$CI_HELD" ] && [ "$(cat "$CI_HELD" 2> /dev/null)" = "$CI_ME $CI_NONCE" ]; then rm -f -- "$CI_HELD"; fi
  CI_HELD=''
}
ci_clean() {
  if [ -n "$CI_WORK" ]; then rm -rf -- "$CI_WORK"; fi
  CI_WORK=''
  if [ -n "$CI_MARK" ] && [ "$(cat "$CI_MARK" 2> /dev/null)" = "$CI_ME $CI_NONCE" ]; then rm -f -- "$CI_MARK"; fi
  CI_MARK=''
  ci_free
}
# A second signal neither cuts the clean-up short nor starts it again: the programs it runs, such as rm,
# start with INT, TERM and HUP ignored too.
ci_end() {
  trap '' INT TERM HUP
  ci_clean
  exit "$1"
}
ci_traps() {
  trap 'ci_end 130' INT
  trap 'ci_end 143' TERM
  trap 'ci_end 129' HUP
  trap 'ci_clean' EXIT
}
# The traps go once nothing is left to remove, but in a lane.
ci_untrap() {
  if [ -z "$CI_WORK$CI_HELD$CI_MARK$CI_LANE" ]; then trap - INT TERM HUP EXIT; fi
}

# ci_make <file>: makes the file, holding this shell's pid and a number of its own, only when no file is
# there. bash's noclobber (set -C) opens it with O_EXCL, so of any number of shells at once exactly one
# makes it. No other program decides: a mkdir may answer 0 to two callers at once.
ci_make() {
  local rc on=''
  case "$-" in *C*) on=1 ;; esac
  set -C
  { echo "$CI_ME $CI_NONCE" > "$1"; } 2> /dev/null
  rc=$?
  if [ -z "$on" ]; then set +C; fi
  return "$rc"
}
# ci_drop <file> <what it held>: removes a lock, or the mark of a drop, whose maker is gone, only while it
# still holds what was read from it. Only the shell that makes the mark <file>.gone.<what it held> may
# remove it, so of two takers that read the same holder one removes the file, and the other never removes
# the file made after it. A mark whose own maker is gone, stopped as it dropped, is dropped the same way;
# one that stays empty for five looks lost its maker as it was made. Answers 0 when the file may be gone
# now, so the caller tries again at once, and 1 while another taker is at it.
CI_EMPTY_AT=''
CI_EMPTIES=0
ci_drop() {
  local mark="$1.gone.${2// /.}" seen
  if ci_make "$mark"; then
    CI_MARK="$mark"
    if [ "$(cat "$1" 2> /dev/null)" = "$2" ]; then rm -f -- "$1"; fi
    rm -f -- "$mark"
    CI_MARK=''
    return 0
  fi
  seen="$(cat "$mark" 2> /dev/null)"
  # gone since the try
  if [ -z "$seen" ] && [ ! -e "$mark" ]; then return 0; fi
  if [ -z "$seen" ]; then
    if [ "$CI_EMPTY_AT" = "$mark" ]; then CI_EMPTIES=$((CI_EMPTIES + 1)); else CI_EMPTY_AT="$mark" CI_EMPTIES=1; fi
    if [ "$CI_EMPTIES" -lt 5 ]; then return 1; fi
    CI_EMPTY_AT=''
  elif kill -0 "${seen%% *}" 2> /dev/null; then
    return 1
  fi
  ci_drop "$mark" "$seen"
}

# held <lock> <command…> runs a step that must not run beside another of its kind. `heavy` is the head,
# the workflow check, each round of the tests and the specs; `grafana` is the Grafana check, and in the stack part each of that part's three checks. With
# SKYGGN_CI_LANES=1, or a lock folder named by SKYGGN_CI_LOCK, the step first takes the lock: the file
# <lock folder>/<lock>, made by ci_make, holding the holder's pid. The lock folder is SKYGGN_CI_LOCK,
# else .ci/.lock; with none to be made, or one removed while the step waits, held says so and answers 1,
# and the step does not run. A lock whose holder is gone is taken over, and the lock is freed when the step
# ends, fails or is stopped. A heavy step but the head runs under nice -n 10, so the light steps keep the CPU
# when they need it. Otherwise held just runs the command. One lock at a time in a shell. The step runs
# with no SKYGGN_CI_ setting in its environment, so nothing it starts, such as a spec's own ci.sh, takes
# this run's lock, lanes or part.
CI_LOCKS="${SKYGGN_CI_LOCK:-$PWD/.ci/.lock}"
held() {
  local name="$1" lock seen pid nice='' rc waited='' empty=0 v flags hidden='' told=''
  shift
  for v in ${!SKYGGN_CI_@}; do
    flags="$(declare -p "$v")"
    flags="${flags#declare -}"
    case "${flags%% *}" in *x*) export -n "$v"; hidden="$hidden $v" ;; esac
  done
  if [ "${SKYGGN_CI_LANES:-}" != 1 ] && [ -z "${SKYGGN_CI_LOCK:-}" ]; then
    "$@"
    rc=$?
    for v in $hidden; do export "$v"; done
    return "$rc"
  fi
  # this shell's own pid, a lane's too: $$ is the first shell's in every subshell
  CI_ME="$(exec sh -c 'echo "$PPID"')"
  CI_NONCE="$RANDOM$RANDOM"
  lock="$CI_LOCKS/$name"
  if ! mkdir -p "$CI_LOCKS"; then
    echo "no lock folder at $CI_LOCKS: the step did not run"
    for v in $hidden; do export "$v"; done
    return 1
  fi
  ci_traps
  until ci_make "$lock"; do
    seen="$(cat "$lock" 2> /dev/null)"
    if [ -z "$seen" ] && [ ! -e "$lock" ]; then
      # freed since the try: try again at once
      if [ -d "$CI_LOCKS" ]; then continue; fi
      # the folder went too, so no try can make the lock
      echo "no lock folder at $CI_LOCKS: the step did not run"
      for v in $hidden; do export "$v"; done
      ci_untrap
      return 1
    fi
    pid="${seen%% *}"
    # a lock with no pid is one being taken; one that stays so for five looks lost its holder as it was taken
    if [ -z "$seen" ]; then empty=$((empty + 1)); else empty=0; fi
    if { [ -n "$pid" ] && ! kill -0 "$pid" 2> /dev/null; } || [ "$empty" -ge 5 ]; then
      if [ "$told" != "x$seen" ]; then
        echo "the $name lock's holder${pid:+, pid $pid,} is gone: taking it over"
        told="x$seen"
      fi
      empty=0
      # another taker is at it: a look each second, as for a live holder
      if ci_drop "$lock" "$seen"; then continue; fi
      sleep 1
      continue
    fi
    if [ -z "$waited" ]; then
      echo "waiting for the $name lock${pid:+, held by pid $pid}"
      waited=1
    fi
    sleep 1
  done
  CI_HELD="$lock"
  if [ "$name" = heavy ]; then nice='nice -n 10'; fi
  case "$(type -t "$1")" in
    file) $nice "$@" ;;
    # a function runs the programs it starts under CI_NICE
    function) CI_NICE="$nice" "$@" ;;
    # the head, sourced: never under nice
    *) "$@" ;;
  esac
  rc=$?
  for v in $hidden; do export "$v"; done
  ci_free
  ci_untrap
  return "$rc"
}

# spec_run <stage> <glob> <log> [<files>]: every spec file the glob names, in one run of node --test, each
# file in a process of its own: one stage, one log, failed when node fails. The shell expands the glob:
# node handed it quoted would read it as its own pattern. The run loads scripts/specs/no-network.mjs first,
# through NODE_OPTIONS, which every node child inherits: a connection off this computer is refused. A heavy
# step. The specs' own stacks keep off the ports of the offsets SKYGGN_SPEC_HELD_OFFSETS lists, the stack
# checks' offsets of a run in lanes beside them: SKYGGN_CI_HELD_OFFSETS, else SKYGGN_CI_GRAFANA_OFFSET and
# SKYGGN_CI_ALLOY_OFFSET (12000 and 13000 by default). <files>, a whole number of 1 or more, is how many
# spec files run side by side (node's --test-concurrency); with none given it is SKYGGN_CI_SPEC_FILES, and
# unset or empty, node's own default. Any other value fails the stage, and no spec runs.
#
# CI_SPEC_LIMIT, in ms, is node's --test-timeout: how long its runner gives each spec file, and each test
# with no timeout of its own. A file stuck in a wait of its own, such as a spawnSync that never returns,
# runs none of its own timers, so only the runner can stop it: the file is named as failed and the files
# after it still run. --test-force-exit lets the run end though a process the stuck file started still holds
# its output. It ends each file once the tests registered so far are done, so a spec has no top-level await
# after its first test, and without waiting for reports still on their way to the runner, so
# scripts/specs/blocking-output.mjs, loaded after the guard, has a spec file write each before it goes on. Ten
# minutes is several times what the longest file takes, and well under a hosted job's limit.
CI_SPEC_LIMIT=600000
spec_run() {
  local name="$1" glob="$2" log="$3" files ran=0 guard offsets
  if [ "$#" -ge 4 ]; then files="$4"; else files="${SKYGGN_CI_SPEC_FILES:-}"; fi
  guard="--import=\"$PWD/scripts/specs/no-network.mjs\" --import=\"$PWD/scripts/specs/blocking-output.mjs\" ${NODE_OPTIONS:-}"
  offsets="${SKYGGN_CI_HELD_OFFSETS:-${SKYGGN_CI_GRAFANA_OFFSET:-12000},${SKYGGN_CI_ALLOY_OFFSET:-13000}}"
  case "$files" in
    '') set -- ;;
    *[!0-9]*) ran=wrong ;;
    # digits, one of them not 0: node is handed the number without its leading zeros
    *[1-9]*) set -- --test-concurrency="${files#"${files%%[1-9]*}"}" ;;
    *) ran=wrong ;;
  esac
  if [ "$ran" = 0 ]; then
    # shellcheck disable=SC2086 # the glob, expanded here
    SKYGGN_SPEC_HELD_OFFSETS="$offsets" NODE_OPTIONS="$guard" held heavy node "$@" --test --test-timeout="$CI_SPEC_LIMIT" --test-force-exit $glob > "$log" 2>&1 || ran=1
  fi
  case "$ran" in
    0) stage "$name" passed ;;
    1) stage "$name" failed "see $log" ;;
    *) stage "$name" failed 'SKYGGN_CI_SPEC_FILES takes a whole number, 1 or more' ;;
  esac
}

# ci_under <pid…>: the pids given and every process under them, their children's children too.
ci_under() {
  local all=" $* " table p pp more=1
  table="$(ps -A -o pid= -o ppid=)"
  while [ "$more" = 1 ]; do
    more=0
    while read -r p pp; do
      case "$all" in *" $pp "*) case "$all" in *" $p "*) ;; *) all="$all$p " more=1 ;; esac ;; esac
    done << EOF
$table
EOF
  done
  echo $all
}
# ci_under_in <file> <pid…>: the same, of the table `ps -A -o pid= -o ppid=` wrote to the file, in CI_UNDER.
ci_under_in() {
  local table="$1" p pp more=1
  shift
  CI_UNDER=" $* "
  while [ "$more" = 1 ]; do
    more=0
    while read -r p pp; do
      case "$CI_UNDER" in *" $pp "*) case "$CI_UNDER" in *" $p "*) ;; *) CI_UNDER="$CI_UNDER$p " more=1 ;; esac ;; esac
    done < "$table"
  done
}

# ---- the tests, a build at a time ----
# shellcheck source=../lib/builds.sh
. scripts/lib/builds.sh
# Runs the tests on one build from a copy of the mod outside the repo, without the files that build cannot
# run, and says what it left out as a skipped stage: left out is not passed. Outside the repo, because a
# copy under it would be run again by a later plugin test of the repo. Beside the copy is a throwaway
# config, as scripts/run-tests.sh gives each file, so the person's own config is neither read nor written.
tests_on() {
  local cl="$1" log="$2" v work copy cfg f
  # a claude named by a path from here is still found from the copy
  case "$cl" in /*) ;; */*) cl="$PWD/$cl" ;; esac
  v="$(version_of "$cl")"
  # with no copy nothing runs, and a log with no counts fails the tests' check
  work="$(mktemp -d "${TMPDIR:-/tmp}/skyggn-ci-tests.XXXXXX")" || { echo "no copy of the mod to run the tests from" > "$log"; return; }
  # the copy and the config go on a stop too: an interrupt, a kill or a closed terminal while the tests run
  CI_WORK="$work"
  ci_traps
  copy="$work/mod"
  cfg="$work/config"
  mkdir "$copy" "$cfg"
  cp -a .claude-plugin mod tsconfig.json package.json tests "$copy/"
  while IFS= read -r f; do
    if [ -f "$copy/tests/$f" ]; then
      rm "$copy/tests/$f"
      stage "tests left out on Claude Code ${v:-of no version}" skipped "tests/$f left out: $(left_out_why "$v")"
    fi
  done < <(left_out "$v")
  # shellcheck disable=SC2086 # CI_NICE is empty, or nice and its two words
  (cd "$copy" && CLAUDE_CONFIG_DIR="$cfg" ${CI_NICE:-} "$cl" plugin test .) > "$log" 2>&1
  rm -rf "$work"
  CI_WORK=''
  ci_untrap
}
# ---- end of the tests ----
