# shellcheck shell=bash
# The head of a run, one step after another: the engine, validate and its lists, the terminal check and
# the type-check. Sourced by scripts/ci.sh, under the heavy lock when the lanes run.
CLAUDE="${SKYGGN_CLAUDE:-claude}"
export SKYGGN_CLAUDE="$CLAUDE"
ENGINE="$("$CLAUDE" --version 2>/dev/null | awk '{print $1}')"
if [ -n "$ENGINE" ]; then stage engine passed "Claude Code $ENGINE"; else stage engine failed "$CLAUDE did not run"; fi

# The mod's outside access must stay on the approved list. Each file is named by its path: given the
# folder, validate's report is the marketplace file's. mod/'s manifest is the one an install ships, and
# the lists and warnings are read off its report; the root's, which a clone loads, must pass too.
"$CLAUDE" plugin validate mod/.claude-plugin/plugin.json > .ci/validate.log 2>&1; VALIDATED=$?
"$CLAUDE" plugin validate .claude-plugin/plugin.json > .ci/validate-root.log 2>&1 || VALIDATED=1
# The marketplace file, which installs the mod by name, passes with no warning at all.
"$CLAUDE" plugin validate --json .claude-plugin/marketplace.json > .ci/marketplace.json 2> .ci/marketplace-json.err || VALIDATED=1
node scripts/validate-warnings.mjs --marketplace .ci/marketplace.json > .ci/marketplace.txt || VALIDATED=1
if [ "$VALIDATED" = 0 ]; then stage validate passed; else stage validate failed 'see .ci/validate.log, .ci/validate-root.log and .ci/marketplace.txt'; fi
# The shipped manifest's report as data, for its warnings: the text's marks change with the terminal.
"$CLAUDE" plugin validate --json mod/.claude-plugin/plugin.json > .ci/validate.json 2> .ci/validate-json.err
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

# What validate says of each shader the app may play over the backdrop: its own estimate of the cost, held to
# the limits in scripts/lib/shaders.mjs. Nothing here plays one. A line for each shader follows the stage's.
node scripts/validate-shaders.mjs .ci/validate.json > .ci/shaders.tsv
IFS=$'\t' read -r SHADERS_STATUS SHADERS_WHY < .ci/shaders.tsv
stage 'shaders' "${SHADERS_STATUS:-failed}" "${SHADERS_WHY:-the check of the shaders did not run}"
while IFS=$'\t' read -r SHADER SHADER_STATUS SHADER_WHY; do
  stage "shader $SHADER" "${SHADER_STATUS:-failed}" "$SHADER_WHY"
done < <(sed 1d .ci/shaders.tsv)

# The real terminal check goes first: loading the mod is also what lays the engine's types.
if [ "${SKYGGN_SKIP_TERMINAL:-}" = 1 ]; then
  printf '{"status":"skipped","why":"left out with SKYGGN_SKIP_TERMINAL=1"}' > .ci/terminal.json
else
  node scripts/terminal-check.mjs
fi

# The type-check says whose types it used. They are the engine's own only once this build has
# loaded the mod: against another build's it shows as skipped, not passed. It runs right after the
# terminal check, whose load lays the types: the checks after it load the mod on the same build and
# leave the types as they are.
IFS=$'\t' read -r TYPES_STATUS TYPES_WHY < <(node scripts/type-check.mjs "$ENGINE")
stage 'type-check' "${TYPES_STATUS:-failed}" "${TYPES_WHY:-the type-check did not run}"
