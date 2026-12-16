#!/usr/bin/env bash
# Runs CI on several Claude Code builds side by side, the commit part once, then the slow part once.
#
#   scripts/ci-builds.sh [--entry-proof] <claude> [[--entry-proof] <claude>…]
#
# With no build named, it runs the claude on the PATH, and the newest build under
# ~/.claude/remote/ccd-cli/ (the Desktop app's own) when its version differs. Newest is by version.
#
# Each build runs scripts/ci.sh's build part in lanes (SKYGGN_CI_PART=build SKYGGN_CI_LANES=1
# SKYGGN_ALT_CLAUDE=none), in a copy of the mod of its own outside the repo. Two builds in one folder
# would write each other's types. Build i (0, 1, 2, 3) runs its two stack checks at offsets
# 12000+2000i and 13000+2000i. The builds run no specs: the commit part runs them, and they keep off
# every build's offsets. All the builds share one lock, so one heavy step runs at a time. Once the first
# build's head has run its type-check, its types go into the repo, and the commit part
# (SKYGGN_CI_PART=commit) runs here under the same lock, beside the builds still running. Once every build
# and the commit part have ended, the slow part (SKYGGN_CI_PART=slow) runs alone, in a copy of its own.
# --entry-proof sets SKYGGN_WANT_ENTRY_PROOF=1 for the build named after it alone.
#
# Memory: each run is in a systemd-run user scope with a cap of its own and no swap. The caps together
# stay under what the machine has free as it starts (free's available column), less a 1 GiB margin:
# each build's cap is in proportion to the 4400 MB a build needs (a plugin test round, about 3.4 GB,
# and a stack), the commit part's to the 2048 MB it is given. It refuses to start when that share is
# under those figures. The slow part, which runs once the others have ended, takes the commit part's cap.
# SKYGGN_CI_MEMORY      every run's cap in place of that share, in K, M, G or T (6G, 6000M); it is
#                       refused under the 4400 MB a build needs, and the caps together must still fit
# SKYGGN_CI_UNCAPPED=1  runs with no cap where systemd-run cannot make a user scope
#
# Records: each build's .ci in .ci/builds/<version>/, with what its ci.sh printed in run.log; the
# commit part's own in .ci/, with what it printed in .ci/builds/commit.log; the slow part's .ci in
# .ci/builds/slow/, with what its ci.sh printed in run.log. It prints a line `stamp <id>`
# as it starts, and once every record is written, .ci/builds/stamp holds that id, then the line
# `commit .ci` when the commit part's .ci is of this run. It ends with one line for each build, one for
# the commit part and one for the slow part: passed, passed for what ran with the count and names of the stages skipped, or
# FAILED with why; with the scope's memory peak and its oom kills. An oom kill fails its run. A run that
# leaves a process behind after its ci.sh ended fails, naming each, and those processes are stopped.
# Exits 1 when any run failed, 2 when it could not start.
#
# Every run is in the driver's process group, so a Ctrl-C reaches each, and a kill of the group ends them
# all. A stop by INT, TERM or HUP sends TERM to the whole group when the driver leads it, as it does when a
# terminal starts it, else to each run and every process under it; it waits up to 130 s for each run's
# ci.sh to end, sends KILL to what is left of the runs, waits up to 3 s for that to be gone, then stops the
# scopes. A kill -9 can be caught by nothing: it leaves the work folder in TMPDIR, and any stack a check
# had started.
set -u
fail() { echo "$*" >&2; exit 2; }
USAGE='usage: scripts/ci-builds.sh [--entry-proof] <claude> [[--entry-proof] <claude>…]'
HERE="$PWD"
cd "$(dirname "$0")/.." || fail "no repo above $0"
TREE="$(pwd -P)"
# shellcheck source=lib/builds.sh
. scripts/lib/builds.sh
# ci_under, as ci.sh has it, and ci_under_in
# shellcheck source=ci/lib.sh
. scripts/ci/lib.sh

# A claude as a path: one with a slash is read from where this script was started, a bare name from the PATH.
where() {
  case "$1" in
    /*) echo "$1" ;;
    */*) echo "$HERE/$1" ;;
    *) command -v "$1" 2> /dev/null ;;
  esac
}

BUILDS=()
PROOF=()
want=''
for a in "$@"; do
  case "$a" in
    --entry-proof) want=1 ;;
    -*) fail "$USAGE" ;;
    *)
      b="$(where "$a")"
      [ -n "$b" ] && [ -x "$b" ] || fail "no claude to run at $a"
      BUILDS+=("$b")
      PROOF+=("$want")
      want=''
      ;;
  esac
done
[ -z "$want" ] && [ "${#BUILDS[@]}" -gt 0 ] || [ "$#" -eq 0 ] || fail "--entry-proof names the build after it, and none followed: $USAGE"

if [ "$#" -eq 0 ]; then
  first=''
  if command -v claude > /dev/null 2>&1; then
    first="$(command -v claude)"
    BUILDS+=("$first")
    PROOF+=('')
  fi
  # newest by version, as scripts/ci/tests.sh picks a second build
  newest="$(newest_build "$HOME/.claude/remote/ccd-cli")"
  if [ -n "$newest" ] && { [ -z "$first" ] || [ "$(version_of "$newest")" != "$(version_of "$first")" ]; }; then
    BUILDS+=("$newest")
    PROOF+=('')
  fi
  [ "${#BUILDS[@]}" -gt 0 ] || fail "no claude on the PATH and no build under ~/.claude/remote/ccd-cli/: $USAGE"
fi

# A fifth build's Alloy check would reach port 33345, past 32768, where Linux's default range of temporary
# ports begins. A machine's own range may begin elsewhere.
[ "${#BUILDS[@]}" -le 4 ] || fail "at most four builds at once: a fifth build's stack ports would reach 32768, where Linux's default temporary ports begin"
# Every build's lanes refuse to start with it set: both its stack checks read it.
[ -z "${SKYGGN_GRAFANA_OFFSET+set}" ] || fail "each build gets its own offsets: unset SKYGGN_GRAFANA_OFFSET"

# Each build's version names its copy and its records, so two of one version are refused.
VERSIONS=()
i=0
while [ "$i" -lt "${#BUILDS[@]}" ]; do
  v="$(version_of "${BUILDS[$i]}")"
  [ -n "$v" ] || fail "${BUILDS[$i]} printed no version: each build is named by its version"
  j=0
  while [ "$j" -lt "$i" ]; do
    [ "${VERSIONS[$j]}" != "$v" ] || fail "${BUILDS[$j]} and ${BUILDS[$i]} are both Claude Code $v: name each version once"
    j=$((j + 1))
  done
  VERSIONS+=("$v")
  i=$((i + 1))
done
N="${#BUILDS[@]}"

# The caps, in MB (MiB, as systemd reads M): what a build needs, a plugin test round (about 3.4 GB)
# and a stack; what the commit part is given, go and the specs; and the margin left free.
NEED_BUILD=4400
NEED_COMMIT=2048
MARGIN=1024
# What the machine has free, in MB: free's available column.
free_mb() {
  free -b 2> /dev/null | awk 'NR == 1 { for (i = 1; i <= NF; i++) if ($i == "available") c = i + 1 } $1 == "Mem:" && c { printf "%d\n", $c / 1048576 }'
}
# A size as systemd-run takes it, in K, M, G or T or in bytes, in MB; nothing for anything else.
mb_of() {
  case "$1" in
    *[!0-9KMGT]* | '' | [KMGT]* | *[KMGT]?*) return ;;
    *K) echo $((${1%K} / 1024)) ;;
    *M) echo "${1%M}" ;;
    *G) echo $((${1%G} * 1024)) ;;
    *T) echo $((${1%T} * 1048576)) ;;
    *) echo $(($1 / 1048576)) ;;
  esac
}
CAPPED=1
if ! command -v systemd-run > /dev/null 2>&1; then
  [ "${SKYGGN_CI_UNCAPPED:-}" = 1 ] || fail "no systemd-run here, so no memory cap: SKYGGN_CI_UNCAPPED=1 runs the builds without one"
  echo "no systemd-run here: running with no memory cap (SKYGGN_CI_UNCAPPED=1)"
  CAPPED=''
elif ! systemd-run --user --scope -q -p MemoryMax=100M true > /dev/null 2>&1; then
  [ "${SKYGGN_CI_UNCAPPED:-}" = 1 ] || fail "systemd-run cannot make a user scope with a memory cap here: SKYGGN_CI_UNCAPPED=1 runs the builds without a cap"
  echo "systemd-run cannot make a user scope here: running with no memory cap (SKYGGN_CI_UNCAPPED=1)"
  CAPPED=''
fi
# Each build's cap, CAP_BUILD, and the commit part's, CAP_COMMIT, in MB: together under what is free.
CAP_BUILD=''
CAP_COMMIT=''
if [ -n "$CAPPED" ]; then
  FREE="$(free_mb)"
  [ -n "$FREE" ] || fail "free gave no available memory here, so the caps cannot be sized"
  ROOM=$((FREE - MARGIN))
  if [ -n "${SKYGGN_CI_MEMORY:-}" ]; then
    CAP_BUILD="$(mb_of "$SKYGGN_CI_MEMORY")"
    [ -n "$CAP_BUILD" ] && [ "$CAP_BUILD" -gt 0 ] || fail "SKYGGN_CI_MEMORY is a size in K, M, G or T, such as 6G or 6000M, not $SKYGGN_CI_MEMORY"
    [ "$CAP_BUILD" -ge "$NEED_BUILD" ] || fail "SKYGGN_CI_MEMORY gives each run $CAP_BUILD MB, under the $NEED_BUILD MB a build needs"
    CAP_COMMIT="$CAP_BUILD"
    [ $(((N + 1) * CAP_BUILD)) -le "$ROOM" ] || fail "$((N + 1)) runs of $CAP_BUILD MB (SKYGGN_CI_MEMORY) need $(((N + 1) * CAP_BUILD)) MB, and the machine has $FREE MB free, $ROOM MB less a $MARGIN MB margin: run fewer builds or free memory"
  else
    NEED=$((N * NEED_BUILD + NEED_COMMIT))
    [ "$ROOM" -ge "$NEED" ] || fail "$N builds of $NEED_BUILD MB and the commit part's $NEED_COMMIT MB need $NEED MB, and the machine has $FREE MB free, $ROOM MB less a $MARGIN MB margin: run fewer builds or free memory"
    CAP_BUILD=$((NEED_BUILD * ROOM / NEED))
    CAP_COMMIT=$((NEED_COMMIT * ROOM / NEED))
  fi
fi

# The work folder, outside the repo: a copy under it would be run again by a later plugin test of the
# repo, and the license spec would read it. The stamp names this run in its records.
W="$(mktemp -d "${TMPDIR:-/tmp}/skyggn-ci-builds.XXXXXX")" || fail "no work folder under ${TMPDIR:-/tmp}"
STAMP="$(date +%Y%m%dT%H%M%S)-$$-${W##*.}"
RUNS=''
UNITS=''
# A stop while the repo takes the types leaves neither folder of the swap in .ci: the repo keeps the types
# it had, or the new ones when their rename was done.
types_tidy() {
  if [ ! -e .claude-plugin/types ] && [ -e ".ci/.types-old.$$" ]; then mv ".ci/.types-old.$$" .claude-plugin/types; fi
  rm -rf ".ci/.types-new.$$" ".ci/.types-old.$$"
}
# The mark the commit part's ci.sh removes with the .ci it found: one still there at the end means the
# repo's .ci is of an earlier run.
MARK=".ci/.before-commit.$$"
trap 'types_tidy; rm -f -- "$MARK"; rm -rf -- "$W"' EXIT
# What is left of run $1 once its ci.sh has ended, a pid and a name a line: in a scope, every process
# still in it, one that set up a session of its own too; with no scope, every process seen under the run
# that is still in the driver's process group.
left_of() {
  local i="$1" cg pids='' p mine
  if [ -n "$CAPPED" ]; then
    cg="$(systemctl --user show -p ControlGroup --value "${UNIT[i]}" 2> /dev/null)"
    if [ -n "$cg" ] && [ -r "/sys/fs/cgroup$cg/cgroup.procs" ]; then pids="$(cat "/sys/fs/cgroup$cg/cgroup.procs")"; fi
  else
    mine=" $(ci_under "$$") "
    for p in ${SEEN[i]}; do
      case "$mine" in *" $p "*) continue ;; esac
      if [ "$(ps -o pgid= -p "$p" 2> /dev/null | tr -d ' ')" = "$GROUP" ]; then pids="$pids $p"; fi
    done
  fi
  named "$pids"
}
# Each pid of $1 that runs, with its name, a line.
named() {
  local p
  for p in $(printf '%s\n' $1 | sort -u); do
    ps -o pid= -o comm= -p "$p" 2> /dev/null | sed 's/^ *//'
  done
}
# What is left once every run has ended, with no scope, of the driver's process group when the driver
# leads it: every process in it but the driver and what runs under it. ci.sh's lanes are in its group, so
# a process a lane leaves is found here, though no look saw it under its run.
left_in_group() {
  local mine p pids=''
  [ -z "$CAPPED" ] && [ "$GROUP" = "$$" ] || return 0
  mine=" $(ci_under "$$") "
  for p in $(ps -A -o pid= -o pgid= | awk -v g="$GROUP" '$2 == g { print $1 }'); do
    case "$mine" in *" $p "*) ;; *) pids="$pids $p" ;; esac
  done
  named "$pids"
}
# With no scope, what the runs left in the driver's group whose starters have ended, a pid and a name a
# line: left_of for each run, and left_in_group. A stop waits for these as for its runs. No pipe in it:
# a process of the pipe could be named as left in the group.
strays() {
  local i=0
  [ -z "$CAPPED" ] || return 0
  while [ "$i" -le "$N" ]; do
    if [ -n "${SEEN[i]:-}" ]; then left_of "$i"; fi
    i=$((i + 1))
  done
  left_in_group
}
# Runs what $2 names (left_of, with run $3, left_in_group, or still_in_group, with the pids $3) five times
# a second until it names nothing or $1 seconds have passed, and prints what it named last.
gone_within() {
  local by=$((SECONDS + $1)) left
  shift
  left="$("$@")"
  while [ -n "$left" ] && [ "$SECONDS" -lt "$by" ]; do
    sleep 0.2
    left="$("$@")"
  done
  echo "$left"
}
# Each of the pids $1 still in the driver's process group, with its name, a line: a process that got KILL
# is there until it has been reaped, and a pid gone from the group is a process that ended, or one a pid
# was given again.
still_in_group() {
  local p pids=''
  for p in $1; do
    if [ "$(ps -o pgid= -p "$p" 2> /dev/null | tr -d ' ')" = "$GROUP" ]; then pids="$pids $p"; fi
  done
  named "$pids"
}
# How long a stop and leftover wait for what got KILL to be gone, and leftover for what got TERM, at most.
LEFT_WAIT=3
# A stop ends every run, and its ci.sh ends its lanes on TERM. A ci.sh in lanes waits up to two minutes for
# its stack checks' tear-downs, so the driver waits a little longer for its runs, and with no scope for what
# they left in its group (strays), STOP_WAIT seconds; what is left of them then, in the driver's group, gets
# KILL, so a process that ignores TERM never keeps the driver, and the driver waits up to LEFT_WAIT seconds
# for what got KILL to be gone. A stop takes at most about STOP_WAIT + LEFT_WAIT seconds (133 s), then the
# scopes' stops.
GROUP="$(ps -o pgid= -p "$$" | tr -d ' ')"
STOP_WAIT=130
stop_all() {
  # PIPE too: a reader of the driver's output may be gone with the stop
  trap '' INT TERM HUP PIPE
  local u p kids look left gone stray killed=''
  # the driver's children: its runs, and one started as the stop came, before RUNS names it
  kids="$(ps -A -o pid= -o ppid= | awk -v me="$$" '$2 == me { print $1 }')"
  # shellcheck disable=SC2046,SC2086 # each pid a word
  if [ "$GROUP" = "$$" ]; then
    kill -TERM -- "-$$"
  elif [ -n "$RUNS$kids" ]; then
    # of the driver's group alone: a process in a group of its own, such as a stack check's tear-down, is
    # its starter's to stop
    kill -TERM $(ps -A -o pid= -o pgid= | awk -v all=" $(ci_under $RUNS $kids) $(strays | cut -d' ' -f1 | tr '\n' ' ')" -v g="$GROUP" '$2 == g && index(all, " " $1 " ") { print $1 }')
  fi 2> /dev/null
  gone=$((SECONDS + STOP_WAIT))
  left="$RUNS $kids"
  stray=''
  while [ -n "$left$stray" ]; do
    look="$left"
    left=''
    for p in $look; do
      case " $left " in *" $p "*) continue ;; esac
      # in the driver's group alone: the pid of a run that ended may be another process's by now
      if [ "$(ps -o pgid= -p "$p" 2> /dev/null | tr -d ' ')" = "$GROUP" ]; then left="$left $p"; fi
    done
    stray="$(strays)"
    if [ -z "$left$stray" ]; then break; fi
    if [ "$SECONDS" -ge "$gone" ]; then
      # the runs left, every process under them in the driver's group, and what they left there, each
      # with its name
      # shellcheck disable=SC2086 # each pid a word
      left="$({ named "$(ps -A -o pid= -o pgid= | awk -v all=" $(ci_under $left) " -v g="$GROUP" '$2 == g && index(all, " " $1 " ") { print $1 }')"; echo "$stray"; } | sed '/^$/d' | sort -u)"
      echo "still running $STOP_WAIT s after the stop, so killed: $(echo "$left" | tr '\n' ',' | sed 's/,$//; s/,/, /g')"
      killed="$(echo "$left" | cut -d' ' -f1)"
      # shellcheck disable=SC2086 # each pid a word
      kill -KILL $killed 2> /dev/null
      break
    fi
    sleep 0.2
  done
  # shellcheck disable=SC2086 # each pid a word
  wait $RUNS $kids 2> /dev/null
  # what got KILL, the runs reaped by now: up to LEFT_WAIT seconds for it to be gone before the driver ends
  if [ -n "$killed" ]; then gone_within "$LEFT_WAIT" still_in_group "$killed" > /dev/null; fi
  for u in $UNITS; do
    systemctl --user stop "$u" > /dev/null 2>&1
    systemctl --user reset-failed "$u" > /dev/null 2>&1
  done
  types_tidy
  rm -f -- "$MARK"
  rm -rf -- "$W"
  exit "$1"
}
# From this trap to the last exit code read, neither the driver's own lines nor a function they run, its
# own or one of a file it sources, holds a command substitution or sources a file: bash lets an INT go that
# comes as it collects a command substitution whose command has ended by itself, so a Ctrl-C there would
# not stop the driver. A look at ps, git or systemctl goes to a file under W, and a cgroup file is read
# with read; a process substitution read with `< <(...)` is allowed, as an INT that comes as it ends runs
# the trap. Each line the driver prints from here on is one command's, so what a stop says never shares a
# line. No spec reads this rule: hold to it in each change here.
trap 'stop_all 130' INT
trap 'stop_all 143' TERM
trap 'stop_all 129' HUP

# A copy of the mod: in a git checkout, what a commit would hold plus the uncommitted work;
# otherwise the folder without .git, .ci, node_modules, the engine's types and the tsconfig.json a session
# writes in mod/ when it loads mod/ alone. node_modules is a link.
copy_tree() {
  local to="$1" e top=''
  mkdir -p "$to"
  git rev-parse --show-toplevel > "$W/top" 2> /dev/null
  IFS= read -r top < "$W/top"
  if [ "$top" = "$TREE" ]; then
    # a file deleted from the folder but still in the index is listed too, and left out
    git ls-files -z --cached --others --exclude-standard \
      | while IFS= read -r -d '' e; do if [ -e "$e" ] || [ -L "$e" ]; then printf '%s\0' "$e"; fi; done \
      | tar --null -T - -cf - | tar -xf - -C "$to"
  else
    for e in * .[!.]* ..?*; do
      [ -e "$e" ] || [ -L "$e" ] || continue
      case "$e" in .git | .ci | node_modules) continue ;; esac
      cp -a "$e" "$to/"
    done
    rm -rf "$to/.claude-plugin/types" "$to/mod/.claude-plugin/types" "$to/mod/tsconfig.json"
  fi
  if [ -e node_modules ]; then ln -s "$TREE/node_modules" "$to/node_modules"; fi
  [ -f "$to/scripts/ci.sh" ]
}

HELD=''
i=0
while [ "$i" -lt "$N" ]; do
  HELD="$HELD${HELD:+,}$((12000 + 2000 * i)),$((13000 + 2000 * i))"
  copy_tree "$W/${VERSIONS[$i]}" || fail "could not copy the mod to $W/${VERSIONS[$i]}"
  i=$((i + 1))
done
# the slow part's copy, made with the builds' so it holds the same tree
copy_tree "$W/slow" || fail "could not copy the mod to $W/slow"

# Run i (each build, then the commit part at N and the slow part at N + 1): its pid (PID), scope (UNIT), cap in MB (CAP), and its
# scope's cgroup (CG), memory peak in bytes (PEAK) and oom kills (OOMS), as last read; with no scope, the
# processes seen under it each second (SEEN).
PID=()
SEEN=()
UNIT=()
CAP=()
CG=()
PEAK=()
OOMS=()
# Runs ci.sh in folder $1, its output to $2, as run $3, with the settings after them: in the background,
# under its cap.
start_ci() {
  local dir="$1" log="$2" i="$3"
  shift 3
  SEEN[i]=' '
  CG[i]=''
  PEAK[i]=''
  OOMS[i]=0
  if [ -n "$CAPPED" ]; then
    UNITS="$UNITS ${UNIT[i]}"
    (cd "$dir" && exec env "$@" systemd-run --user --scope -q "--unit=${UNIT[i]}" -p "MemoryMax=${CAP[i]}M" -p MemorySwapMax=0 bash scripts/ci.sh) > "$log" 2>&1 < /dev/null &
  else
    (cd "$dir" && exec env "$@" bash scripts/ci.sh) > "$log" 2>&1 < /dev/null &
  fi
  PID[i]=$!
  RUNS="$RUNS $!"
}
# Reads run $1's scope, while there is one: the largest memory.peak and oom_kill count seen. With no
# scope, notes the processes under the run.
# No command substitution here: the comment at the INT trap says why. A look at ps or systemctl goes to a
# file under W.
memory_of() {
  local i="$1" at p o k v more
  if [ -z "$CAPPED" ]; then
    ps -A -o pid= -o ppid= > "$W/look.ps" || return 0
    ci_under_in "$W/look.ps" "${PID[i]}"
    for p in $CI_UNDER; do case "${SEEN[i]}" in *" $p "*) ;; *) SEEN[i]="${SEEN[i]}$p " ;; esac; done
    return 0
  fi
  if [ -z "${CG[i]}" ]; then
    systemctl --user show -p ControlGroup --value "${UNIT[i]}" > "$W/look.cg" 2> /dev/null
    p=''
    IFS= read -r p < "$W/look.cg"
    CG[i]="$p"
  fi
  [ -n "${CG[i]}" ] || return 0
  at="/sys/fs/cgroup${CG[i]}"
  p=''
  IFS= read -r p 2> /dev/null < "$at/memory.peak"
  o=''
  while read -r k v more || [ -n "$k" ]; do
    if [ "$k" = oom_kill ]; then o="${o:+$o }$v"; fi
  done 2> /dev/null < "$at/memory.events"
  case "$p" in '' | *[!0-9]*) ;; *) if [ -z "${PEAK[i]}" ] || [ "$p" -gt "${PEAK[i]}" ]; then PEAK[i]="$p"; fi ;; esac
  case "$o" in '' | *[!0-9]*) ;; *) if [ "$o" -gt "${OOMS[i]}" ]; then OOMS[i]="$o"; fi ;; esac
}
# Once run $1 has ended: a scope that systemd stopped for an oom kill is kept, failed, with its peak; it
# counts at least one, and the failed scope goes.
memory_end() {
  local i="$1" line result='' peak=''
  [ -n "$CAPPED" ] || return 0
  memory_of "$i"
  while IFS= read -r line; do
    case "$line" in
      Result=*) result="${line#Result=}" ;;
      MemoryPeak=*) peak="${line#MemoryPeak=}" ;;
    esac
  done < <(systemctl --user show -p Result -p MemoryPeak "${UNIT[i]}" 2> /dev/null)
  case "$peak" in '' | *[!0-9]*) ;; *) if [ -z "${PEAK[i]}" ] || [ "$peak" -gt "${PEAK[i]}" ]; then PEAK[i]="$peak"; fi ;; esac
  if [ "$result" = oom-kill ] && [ "${OOMS[i]}" = 0 ]; then OOMS[i]=1; fi
  if [ -n "$result" ] && [ "$result" != success ]; then systemctl --user reset-failed "${UNIT[i]}" > /dev/null 2>&1; fi
}

echo "stamp $STAMP"
# the time through a file, as the looks are, and each line whole in one echo: a stop never shares a line
now=''
date +%H:%M:%S > "$W/now"
IFS= read -r now < "$W/now"
echo "builds: ${VERSIONS[*]}, in $W, $now"
i=0
while [ "$i" -lt "$N" ]; do
  v="${VERSIONS[$i]}"
  UNIT[i]="skyggn-ci-$v-$$.scope"
  CAP[i]="$CAP_BUILD"
  # the entry proof is wanted of this build alone, whatever the caller's environment says
  proof="${PROOF[$i]:+SKYGGN_WANT_ENTRY_PROOF=1}"
  echo "Claude Code $v: ${BUILDS[$i]}, offsets $((12000 + 2000 * i)) and $((13000 + 2000 * i))${CAPPED:+, a cap of $CAP_BUILD MB}${PROOF[$i]:+, the entry proof wanted}"
  # shellcheck disable=SC2086 # proof is one word or none
  start_ci "$W/$v" "$W/run-$v.log" "$i" -u SKYGGN_WANT_ENTRY_PROOF $proof \
    SKYGGN_CLAUDE="${BUILDS[$i]}" SKYGGN_ALT_CLAUDE=none SKYGGN_CI_PART=build SKYGGN_CI_LANES=1 SKYGGN_CI_LOCK="$W/lock" \
    SKYGGN_CI_GRAFANA_OFFSET="$((12000 + 2000 * i))" SKYGGN_CI_ALLOY_OFFSET="$((13000 + 2000 * i))" SKYGGN_CI_HELD_OFFSETS="$HELD"
  i=$((i + 1))
done

# The repo takes the first build's types once its head has laid them, as a plain run leaves the
# types of its build: a copy in .ci first, which git ignores and the commit part's ci.sh clears, then a
# rename.
v="${VERSIONS[0]}"
while :; do
  if grep -q "^type-check	" "$W/$v/.ci/stages.head.tsv" 2> /dev/null; then
    if [ -d "$W/$v/.claude-plugin/types" ]; then
      rm -rf ".ci/.types-new.$$" ".ci/.types-old.$$"
      mkdir -p .ci
      if cp -a "$W/$v/.claude-plugin/types" ".ci/.types-new.$$"; then
        if [ -e .claude-plugin/types ]; then mv .claude-plugin/types ".ci/.types-old.$$"; fi
        mv ".ci/.types-new.$$" .claude-plugin/types
        rm -rf ".ci/.types-old.$$"
        echo "the repo holds the types of Claude Code $v"
      else
        rm -rf ".ci/.types-new.$$"
        echo "could not copy the types of Claude Code $v: the repo keeps the types it has"
      fi
    else
      echo "Claude Code $v laid no types: the repo keeps the types it has"
    fi
    break
  fi
  if ! kill -0 "${PID[0]}" 2> /dev/null; then
    echo "Claude Code $v ended with no type-check: the repo keeps the types it has"
    break
  fi
  i=0
  while [ "$i" -lt "$N" ]; do
    memory_of "$i"
    i=$((i + 1))
  done
  sleep 1
done

date +%H:%M:%S > "$W/now"
IFS= read -r now < "$W/now"
echo "the commit part, in $TREE, $now"
UNIT[N]="skyggn-ci-commit-$$.scope"
CAP[N]="$CAP_COMMIT"
mkdir -p .ci && : > "$MARK"
start_ci "$TREE" "$W/run-commit.log" "$N" -u SKYGGN_CI_LANES -u SKYGGN_WANT_ENTRY_PROOF SKYGGN_CI_PART=commit SKYGGN_CI_LOCK="$W/lock" SKYGGN_CI_HELD_OFFSETS="$HELD"

# Each run's exit code, with its scope read each second until it ends. The slow part starts once every
# build and the commit part have ended, never beside them, and is waited for the same way.
SLOW=$((N + 1))
LAST="$N"
CODES=()
going=$((N + 1))
while [ "$going" -gt 0 ]; do
  i=0
  while [ "$i" -le "$LAST" ]; do
    if [ -z "${CODES[i]:-}" ]; then
      memory_of "$i"
      if ! kill -0 "${PID[i]}" 2> /dev/null; then
        wait "${PID[i]}"
        CODES[i]=$?
        memory_end "$i"
        going=$((going - 1))
      fi
    fi
    i=$((i + 1))
  done
  if [ "$going" = 0 ] && [ "$LAST" = "$N" ]; then
    date +%H:%M:%S > "$W/now"
    IFS= read -r now < "$W/now"
    echo "the slow part, in $W/slow, $now"
    UNIT[SLOW]="skyggn-ci-slow-$$.scope"
    CAP[SLOW]="$CAP_COMMIT"
    start_ci "$W/slow" "$W/run-slow.log" "$SLOW" -u SKYGGN_CI_LANES -u SKYGGN_WANT_ENTRY_PROOF -u SKYGGN_CI_LOCK -u SKYGGN_CI_HELD_OFFSETS SKYGGN_CI_PART=slow
    LAST="$SLOW"
    going=1
  fi
  if [ "$going" -gt 0 ]; then sleep 1; fi
done

# Waits up to five seconds for what $1 names to be gone (left_of, with run $2, or left_in_group), then
# names what is left and stops it: TERM, up to LEFT_WAIT seconds for what $1 still names to be gone, KILL
# to what it names then, and up to LEFT_WAIT seconds again. Each signal goes to what $1 names as it is
# sent, never to a pid kept from before. In a scope, systemctl then stops the scope. At most about
# 5 + 2 × LEFT_WAIT seconds (11 s), and in a scope the scope's stop.
leftover() {
  local n=0 left
  left="$("$@")"
  while [ -n "$left" ] && [ "$n" -lt 5 ]; do
    sleep 1
    n=$((n + 1))
    left="$("$@")"
  done
  if [ -n "$left" ]; then
    echo "$left" | tr '\n' ',' | sed 's/,$//; s/,/, /g'
    # shellcheck disable=SC2046 # each pid a word
    kill -TERM $(echo "$left" | cut -d' ' -f1) 2> /dev/null
    left="$(gone_within "$LEFT_WAIT" "$@")"
    # shellcheck disable=SC2046 # each pid a word
    if [ -n "$left" ]; then kill -KILL $(echo "$left" | cut -d' ' -f1) 2> /dev/null; gone_within "$LEFT_WAIT" "$@" > /dev/null; fi
    if [ "$1" = left_of ] && [ -n "$CAPPED" ]; then
      systemctl --user stop "${UNIT[$2]}" > /dev/null 2>&1
      systemctl --user reset-failed "${UNIT[$2]}" > /dev/null 2>&1
    fi
  fi
}
# The stages summary $1 lists as skipped: their count, then their names, each once, with how many times
# when more.
skipped_in() {
  [ -f "$1" ] || return 0
  sed -n 's/^  SKIPPED  *//p' "$1" | sed 's/: .*//' | awk '
    { if (!($0 in n)) order[++k] = $0; n[$0]++; all++ }
    END {
      if (!all) exit
      s = ""
      for (j = 1; j <= k; j++) s = s (j > 1 ? "; " : "") order[j] (n[order[j]] > 1 ? ", " n[order[j]] " times" : "")
      print all " " (all == 1 ? "stage" : "stages") " skipped (" s ")"
    }'
}
# Run $1's memory, as read: its peak against its cap, and its oom kills.
memory_said() {
  local i="$1" peak='memory peak not read' kills="${OOMS[i]} oom kills"
  [ -n "$CAPPED" ] || { echo 'no memory cap'; return; }
  if [ -n "${PEAK[i]}" ]; then peak="memory peak $((PEAK[i] / 1048576)) MB"; fi
  case "${OOMS[i]}" in 0) kills='no oom kill' ;; 1) kills='1 oom kill' ;; esac
  echo "$peak, cap ${CAP[i]} MB, $kills"
}

# The records: each build's .ci, and what each ci.sh printed. Records of an earlier run go first. The
# commit part's .ci is of this run once its ci.sh has removed the mark with the .ci it found.
OURS=1
if [ -e "$MARK" ]; then OURS=''; fi
rm -rf .ci/builds
mkdir -p .ci/builds
cp "$W/run-commit.log" .ci/builds/commit.log
VERDICTS=()
FAILED=0
i=0
while [ "$i" -le "$SLOW" ]; do
  if [ "$i" -lt "$N" ]; then
    v="${VERSIONS[$i]}"
    rec=".ci/builds/$v"
    log="$rec/run.log"
    if [ -d "$W/$v/.ci" ]; then cp -a "$W/$v/.ci" "$rec"; else mkdir -p "$rec"; fi
    cp "$W/run-$v.log" "$rec/run.log"
    name="Claude Code $v"
    sum="$rec/summary.txt"
  elif [ "$i" = "$N" ]; then
    rec=.ci
    log=.ci/builds/commit.log
    name='the commit part'
    sum="${OURS:+$rec/summary.txt}"
  else
    rec=.ci/builds/slow
    log="$rec/run.log"
    if [ -d "$W/slow/.ci" ]; then cp -a "$W/slow/.ci" "$rec"; else mkdir -p "$rec"; fi
    cp "$W/run-slow.log" "$rec/run.log"
    name='the slow part'
    sum="$rec/summary.txt"
  fi
  echo
  echo "---- $name: $rec/summary.txt ----"
  # its checks, each with its verdict, and its result
  if [ -n "$sum" ] && [ -f "$sum" ]; then grep -E '^  (PASSED|FAILED|SKIPPED) |^RESULT' "$sum"; else echo "no summary of this run: see $log"; sum=''; fi
  memory_of "$i"
  left="$(leftover left_of "$i")"
  code="${CODES[$i]}"
  mem="$(memory_said "$i")"
  skips=''
  if [ -n "$sum" ]; then skips="$(skipped_in "$sum")"; fi
  if [ "${OOMS[i]:-0}" != 0 ]; then
    VERDICTS+=("FAILED  $name: killed for memory at its cap of ${CAP[i]} MB, its ci.sh exited $code${left:+, and processes left then stopped: $left}: see $log ($mem)")
    FAILED=1
  elif [ -n "$left" ]; then
    VERDICTS+=("FAILED  $name: processes left after its ci.sh ended, then stopped: $left ($mem)")
    FAILED=1
  elif [ "$code" != 0 ]; then
    VERDICTS+=("FAILED  $name: its ci.sh exited $code: see ${sum:-$log} ($mem)")
    FAILED=1
  elif [ -z "$sum" ]; then
    VERDICTS+=("FAILED  $name: its ci.sh exited 0 and wrote no summary: see $log ($mem)")
    FAILED=1
  elif [ -n "$skips" ]; then
    VERDICTS+=("passed for what ran  $name: $skips: see $rec/summary.txt ($mem)")
  else
    VERDICTS+=("passed  $name ($mem)")
  fi
  i=$((i + 1))
done
left="$(leftover left_in_group)"
if [ -n "$left" ]; then
  VERDICTS+=("FAILED  processes left in the driver's process group after every run ended, then stopped: $left")
  FAILED=1
fi

# The stamp, last: every record here is of this run, and so is the commit part's .ci when the next line
# says so.
{
  echo "$STAMP"
  if [ -n "$OURS" ]; then echo 'commit .ci'; fi
  rm -f -- "$MARK"
} > .ci/builds/stamp

echo
echo "builds done $(date +%H:%M:%S):"
for line in "${VERDICTS[@]}"; do echo "  $line"; done
exit "$FAILED"
