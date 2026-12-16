# shellcheck shell=bash
# The slow part: every spec under scripts/specs/slow/, the signal, timing and tmux cases and the matrices. Sourced by
# scripts/ci.sh, last in a run, or alone with SKYGGN_CI_PART=slow. It starts no Claude Code session.

# One stage, one log, failed when node fails; spec_run in scripts/ci/lib.sh says how they run. One file
# at a time, whatever SKYGGN_CI_SPEC_FILES says: these specs wait on clocks and signals, and two side by
# side on a busy machine can miss their bounds. The summary names each spec test node skipped there.
spec_run 'slow specs' 'scripts/specs/slow/*.spec.mjs' .ci/slow-specs.log 1
