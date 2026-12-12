# shellcheck shell=bash
# The tests lane: the mod's tests on the build, the same on a second build when one is found, then the
# images. Sourced by scripts/ci.sh after the stack, or in a lane of its own with SKYGGN_CI_LANES=1.
# Each round of the tests is a heavy step.
held heavy tests_on "$CLAUDE" .ci/test.log
tail -4 .ci/test.log

# The same tests on a second engine build: mods are on by default from Claude Code 2.1.287 in the
# terminal and 2.1.286 in the Desktop app, and the mods API gains events and methods from release to
# release. The second build is the one SKYGGN_ALT_CLAUDE names (a path, or a name on the PATH), else the
# Desktop app's own: the newest by version under ~/.claude/remote/ccd-cli/, as scripts/ci-builds.sh picks
# it (newest_build, scripts/lib/builds.sh). SKYGGN_ALT_CLAUDE=none leaves it out. A build named that is
# no program to run fails: it is not the same as none found.
ALT="${SKYGGN_ALT_CLAUDE:-}"
case "$ALT" in
  none) ;;
  '') ALT="$(newest_build "$HOME/.claude/remote/ccd-cli")" ;;
  */*) ;;
  *) ALT="$(command -v -- "$ALT" 2> /dev/null || echo "$ALT")" ;;
esac
if [ "$ALT" = none ]; then
  stage 'tests on a second engine' skipped 'left out with SKYGGN_ALT_CLAUDE=none'
elif [ -n "$ALT" ] && { [ ! -f "$ALT" ] || [ ! -x "$ALT" ]; }; then
  # a build found, then gone before this look (the Desktop app updating itself), was not named
  if [ -n "${SKYGGN_ALT_CLAUDE:-}" ]; then
    stage 'tests on a second engine' failed "SKYGGN_ALT_CLAUDE names $SKYGGN_ALT_CLAUDE, which is no program to run"
  else
    stage 'tests on a second engine' failed 'the second build found is no program to run'
  fi
elif [ -z "$ALT" ]; then
  stage 'tests on a second engine' skipped 'no second Claude Code build found: set SKYGGN_ALT_CLAUDE'
else
  ALT_ENGINE="$("$ALT" --version 2>/dev/null | awk '{print $1}')"
  if [ "$ALT_ENGINE" = "$ENGINE" ]; then
    stage 'tests on a second engine' skipped "the other build found is also $ENGINE"
  else
    held heavy tests_on "$ALT" .ci/test-alt.log
    ALT_PASS="$(sed -n 's/^ *\([0-9][0-9]*\) pass$/\1/p' .ci/test-alt.log | tail -1)"
    ALT_FAIL="$(sed -n 's/^ *\([0-9][0-9]*\) fail$/\1/p' .ci/test-alt.log | tail -1)"
    if [ "${ALT_FAIL:-1}" = 0 ] && [ "${ALT_PASS:-0}" -gt 0 ]; then
      stage 'tests on a second engine' passed "Claude Code $ALT_ENGINE: $ALT_PASS passed, 0 failed"
    else
      stage 'tests on a second engine' failed "Claude Code ${ALT_ENGINE:-unknown}: ${ALT_PASS:-0} passed, ${ALT_FAIL:-?} failed: see .ci/test-alt.log"
    fi
  fi
fi

# The images, drawn from the first build's test log.
node scripts/visual.mjs .ci/test.log > .ci/visual.log 2>&1
