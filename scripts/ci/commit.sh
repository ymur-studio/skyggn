# shellcheck shell=bash
# The commit part: go and the script specs directly under scripts/specs. It starts no Claude Code
# session; access.spec.mjs runs claude plugin validate when a claude is on the PATH. Sourced by
# scripts/ci.sh, after the build part in a run, or alone with SKYGGN_CI_PART=commit.

# The dashboards' Go code (cmd/, internal/): go mod verify, gofmt, go vet and go test, offline from
# the module cache. Without Go 1.26, or without the SDK in the module cache, it shows as skipped;
# SKYGGN_WANT_GO=1 fails it instead. What each command said is in .ci/go.log.
IFS=$'\t' read -r GO_STATUS GO_WHY < <(node scripts/go-check.mjs)
stage go "${GO_STATUS:-failed}" "${GO_WHY:-the go check printed no stage: see .ci/go.log}"

# Every spec file directly under scripts/specs (not those in scripts/specs/slow/, which the slow part
# runs). One stage, one log, failed when node fails; spec_run in scripts/ci/lib.sh says how they run. The
# summary names each spec test node skipped there, with its reason. SKYGGN_CI_SPEC_FILES, a whole number
# of 1 or more, is how many spec files run side by side; unset or empty, node's own default.
spec_run 'script specs' 'scripts/specs/*.spec.mjs' .ci/specs.log
