#!/usr/bin/env bash
# Runs the mod's tests one file at a time, each in a scratch copy of the mod, under a memory cap
# (1400M unless SKYGGN_TEST_MEMORY says otherwise), one after another, each with a throwaway
# CLAUDE_CONFIG_DIR, so no one file can take the machine's memory and no login is touched.
#
#   scripts/run-tests.sh [file.test.tsx ...]          every file under tests/ when none is named
#
# SKYGGN_CLAUDE    the claude to run (the one on the PATH unless set)
# SRC              the mod (this repo unless set); TESTS the folder the test files come from (SRC/tests)
# WORK             a scratch folder of your own (a new one under the temp folder unless set)
# OUT              where the logs go (WORK/logs unless set): one per file, and all.log of the files this run ran
# SKYGGN_TEST_MEMORY    the cap, as systemd-run takes it (1400M)
# SKYGGN_TEST_UNCAPPED=1  runs with no cap where systemd-run cannot make one
#
# The build gate (scripts/lib/builds.sh): a file this build cannot run is left out with a line saying so.
# A file named that this build cannot run is refused, and so is a folder whose every file was left out.
#
# Prints one line a file and a TOTAL line; exits 1 when any test failed, 2 when it could not run,
# and 2 at once, naming the folder, when a copy or a config it made cannot be removed.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="${SRC:-$(dirname "$HERE")}"
TESTS="${TESTS:-$SRC/tests}"
CL="${SKYGGN_CLAUDE:-claude}"
CAP="${SKYGGN_TEST_MEMORY:-1400M}"
fail() { echo "$*" >&2; exit 2; }
# removes each folder named, and stops the run, naming the one left, when rm leaves it (rm says why above)
remove() {
  rm -rf "$@"
  local p
  for p in "$@"; do if [ -e "$p" ] || [ -L "$p" ]; then fail "cannot remove $p: it is left behind, so the run stops here"; fi; done
}

[ -d "$SRC/mod/hooks" ] && [ -d "$SRC/.claude-plugin" ] || fail "no mod at $SRC: SRC names the folder that holds mod/hooks/ and .claude-plugin/"
command -v "$CL" > /dev/null 2>&1 || fail "no claude to run: $CL is not found (SKYGGN_CLAUDE names one)"
# shellcheck source=lib/builds.sh
. "$HERE/lib/builds.sh"
VERSION="$(version_of "$CL")"
# read a line at a time, not with mapfile: macOS's /bin/bash is 3.2, which has none
LEFT=()
while IFS= read -r l; do LEFT+=("$l"); done < <(left_out "$VERSION")
WHY="$(left_out_why "$VERSION")"
is_left_out() { local l; for l in ${LEFT[@]+"${LEFT[@]}"}; do [ "$l" = "$1" ] && return 0; done; return 1; }

FILES=("$@")
if [ ${#FILES[@]} -eq 0 ]; then
  FILES=($(cd "$TESTS" 2> /dev/null && ls *.test.tsx 2> /dev/null))
  # a run of nothing would read as a pass
  [ ${#FILES[@]} -gt 0 ] || fail "no test file in $TESTS"
  KEPT=()
  for f in "${FILES[@]}"; do
    if is_left_out "$f"; then echo "$f left out: $WHY"; else KEPT+=("$f"); fi
  done
  # what is left out did not pass: a run of none of the files would read as one
  [ ${#KEPT[@]} -gt 0 ] || fail "nothing to run on this build: every test file in $TESTS was left out"
  FILES=("${KEPT[@]}")
fi
for f in "${FILES[@]}"; do
  case "$f" in */*) fail "$f: name a file of $TESTS, not a path";; esac
  # its scratch copy is named by what comes before .test.tsx, which must be a name of its own
  case "$f" in .*) fail "$f: a test file's name starts with a letter or a digit";; esac
  [ -f "$TESTS/$f" ] || fail "no test file $TESTS/$f"
  # a file named cannot run on this build
  ! is_left_out "$f" || fail "$f left out: $WHY"
done

CAPPED=(systemd-run --user --scope -q -p "MemoryMax=$CAP" -p MemorySwapMax=0)
if ! command -v systemd-run > /dev/null 2>&1; then
  [ "${SKYGGN_TEST_UNCAPPED:-}" = 1 ] || fail "no systemd-run here, so no memory cap: SKYGGN_TEST_UNCAPPED=1 runs the tests without one"
  echo "no systemd-run here: running with no memory cap (SKYGGN_TEST_UNCAPPED=1)"
  CAPPED=()
elif ! systemd-run --user --scope -q -p "MemoryMax=$CAP" true > /dev/null 2>&1; then
  [ "${SKYGGN_TEST_UNCAPPED:-}" = 1 ] || fail "systemd-run cannot make a user scope with MemoryMax=$CAP here: SKYGGN_TEST_UNCAPPED=1 runs the tests without a cap"
  echo "systemd-run cannot make a user scope here: running with no memory cap (SKYGGN_TEST_UNCAPPED=1)"
  CAPPED=()
fi

WORK="${WORK:-$(mktemp -d "${TMPDIR:-/tmp}/skyggn-tests.XXXXXX")}"
OUT="${OUT:-$WORK/logs}"
mkdir -p "$OUT" "$WORK/run" "$WORK/cfg" || fail "cannot make $WORK and $OUT"

TP=0; TF=0
for f in "${FILES[@]}"; do
  W="$WORK/run/$(basename "$f" .test.tsx)"
  remove "$W"; mkdir -p "$W/tests"
  # the mod, the harness and what the tests read beside them, then the one file
  cp -a "$SRC/.claude-plugin" "$SRC/mod" "$SRC/tsconfig.json" "$SRC/package.json" "$W/"
  cp -a "$SRC/tests/harness.tsx" "$SRC/tests/picture-layers.ts" "$SRC/tests/look-told.ts" "$SRC/tests/snapshots" "$SRC/tests/allowed-calls.txt" "$SRC/tests/allowed-hooks.txt" "$W/tests/"
  [ -d "$SRC/tests/terminal" ] && cp -a "$SRC/tests/terminal" "$W/tests/"
  cp -a "$TESTS/$f" "$W/tests/"
  CFG=$(mktemp -d "$WORK/cfg/XXXX")
  (cd "$W" && CLAUDE_CONFIG_DIR="$CFG" ${CAPPED[@]+"${CAPPED[@]}"} ${CAPPED[@]+--setenv=CLAUDE_CONFIG_DIR="$CFG"} "$CL" plugin test . > "$OUT/$f.log" 2>&1)
  ec=$?
  P=$(sed -n 's/^ *\([0-9][0-9]*\) pass$/\1/p' "$OUT/$f.log" | tail -1); F=$(sed -n 's/^ *\([0-9][0-9]*\) fail$/\1/p' "$OUT/$f.log" | tail -1)
  echo "$f exit=$ec pass=${P:-?} fail=${F:-?}"
  TP=$((TP + ${P:-0})); TF=$((TF + ${F:-0}))
  if [ "$ec" != 0 ] && [ "${F:-0}" = 0 ]; then TF=$((TF + 1)); echo "  ^ exited $ec with no fail count (over the cap and killed?)"
  elif [ -z "$P" ] && [ "${F:-0}" = 0 ]; then TF=$((TF + 1)); echo "  ^ printed no counts: no test ran"; fi
  remove "$W" "$CFG"
done
# only the logs of the files this run ran: one left out may have an older log in OUT, from another build
for f in "${FILES[@]}"; do cat "$OUT/$f.log"; done > "$OUT/all.log" 2> /dev/null
echo "TOTAL pass=$TP fail=$TF"
echo "logs: $OUT"
[ "$TF" = 0 ]
