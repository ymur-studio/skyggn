# Which test files a Claude Code build can run. The engine's theme calls came in 2.1.330: the files of
# THEME_TESTS need them, the files of OLDER_TESTS hold what only an older build shows. Sourced by
# scripts/run-tests.sh and scripts/ci.sh; pinned by scripts/specs/run-tests.spec.mjs. Pure bash: the
# run-tests spec runs it on a PATH with no awk, sort or cut.
# shellcheck shell=bash disable=SC2034
THEME_FROM=2.1.330
THEME_TESTS=(backdrop-set.test.tsx backdrop-steps.test.tsx off-theme.test.tsx)
OLDER_TESTS=(backdrop-older.test.tsx)

# The first three numbers of the first word `<claude> --version` prints (2.1.331-dev gives 2.1.331), or nothing.
version_of() {
  local said
  said="$("$1" --version 2> /dev/null)"
  said="${said%%[[:space:]]*}"
  [[ "$said" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+) ]] && echo "${BASH_REMATCH[1]}.${BASH_REMATCH[2]}.${BASH_REMATCH[3]}"
  return 0
}

# Whether a version (three numbers) is THEME_FROM or later, compared number by number. No version is older.
has_theme() {
  [[ "$THEME_FROM" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]] || return 1
  local from=("${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}") i
  [[ "$1" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]] || return 1
  local have=("${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}")
  for i in 0 1 2; do
    if (( 10#${have[i]} != 10#${from[i]} )); then (( 10#${have[i]} > 10#${from[i]} )); return; fi
  done
  return 0
}

# The files this build leaves out, one a line.
left_out() { if has_theme "$1"; then printf '%s\n' "${OLDER_TESTS[@]}"; else printf '%s\n' "${THEME_TESTS[@]}"; fi; }

# Why this build leaves them out, as the line that names a left-out file says it.
left_out_why() {
  if [ -z "$1" ]; then echo "claude printed no version, read as a build before $THEME_FROM"
  elif has_theme "$1"; then echo "Claude Code $1 has the theme calls"
  else echo "Claude Code $1 has no theme calls"; fi
}
