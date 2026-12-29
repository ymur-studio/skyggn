# shellcheck shell=bash
# The stack part (SKYGGN_CI_PART=stack), alone: the native check (scripts/native-check.mjs), which starts
# the stack natively through the shipped command and downloads what is missing, then the Grafana check
# and the Alloy check on SKYGGN_CLAUDE, all three on one cache: the one SKYGGN_GRAFANA_CACHE names, else a
# folder of this run's own under TMPDIR, removed at the end and on a stop. No other part runs the native
# check: nothing else downloads the stack's programs. Each check starts its stack at its own offset (14000, 12000 and 13000),
# one after another, unless SKYGGN_GRAFANA_OFFSET says otherwise, and each runs under the grafana lock.
# SKYGGN_SKIP_TERMINAL=1 leaves out the two that start a real claude, which then show as skipped.
if [ -z "${SKYGGN_GRAFANA_CACHE:-}" ]; then
  # a Mac's TMPDIR ends with a slash, and its mktemp keeps the template as given
  CI_TMP=${TMPDIR:-/tmp}
  if CI_WORK="$(mktemp -d "${CI_TMP%/}/skyggn-stack-cache.XXXXXX")"; then
    ci_traps
    SKYGGN_GRAFANA_CACHE="$CI_WORK"
  else
    CI_WORK=''
  fi
fi
if [ -z "${SKYGGN_GRAFANA_CACHE:-}" ]; then
  printf '{"status":"failed","why":"no folder for the cache could be made under TMPDIR","cases":[]}' > .ci/native.json
else
  export SKYGGN_GRAFANA_CACHE
  held grafana node scripts/native-check.mjs
  if [ "${SKYGGN_SKIP_TERMINAL:-}" = 1 ]; then
    printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/grafana.json
    printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/grafana-alloy.json
  else
    held grafana node scripts/grafana-check.mjs
    held grafana node scripts/grafana-alloy-check.mjs
  fi
fi
if [ -n "$CI_WORK" ]; then
  rm -rf -- "$CI_WORK"
  CI_WORK=''
  ci_untrap
fi
