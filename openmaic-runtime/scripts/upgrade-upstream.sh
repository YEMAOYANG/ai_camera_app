#!/usr/bin/env bash
# Future-proof 3-way Git merge helper for upgrading OpenMAIC upstream versions.
#
# Usage:
#   1. Prepare a 3-way merge workspace in an isolated temp dir:
#        openmaic-runtime/scripts/upgrade-upstream.sh prepare <target-tag-or-commit> <workdir>
#      (If the merge finishes cleanly without conflicts, it auto-commits.
#       If conflicts occur, resolve them inside <workdir>, commit, and run step 2.)
#
#   2. Export the resolved tree back into overlay/ + 6 domain patches + upstream.lock.json:
#        openmaic-runtime/scripts/upgrade-upstream.sh export <workdir> <target-tag-or-commit> <semver>
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNTIME_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
LAYER_TOOL="${SCRIPT_DIR}/sync-mira-layer.py"
LOCK_FILE="${RUNTIME_ROOT}/upstream.lock.json"

usage() {
  echo "Usage:" >&2
  echo "  $0 prepare <target-tag-or-commit> <workdir>" >&2
  echo "  $0 export  <workdir> <target-tag-or-commit> <semver>" >&2
  exit 2
}

[[ $# -ge 1 ]] || usage
ACTION="$1"
shift

case "${ACTION}" in
  prepare)
    [[ $# -eq 2 ]] || usage
    TARGET_REF="$1"
    WORKDIR="$2"
    REPOSITORY=""
    OLD_COMMIT=""
    while IFS='=' read -r key val; do
      case "${key}" in
        LOCK_REPOSITORY) REPOSITORY="${val}" ;;
        LOCK_COMMIT) OLD_COMMIT="${val}" ;;
      esac
    done < <(python3 "${LAYER_TOOL}" verify-lock --print-env)

    if [[ -e "${WORKDIR}" ]]; then
      echo "Workdir already exists: ${WORKDIR}" >&2
      exit 1
    fi
    mkdir -p "$(dirname "${WORKDIR}")"
    git clone --no-checkout "${REPOSITORY}" "${WORKDIR}"
    git -C "${WORKDIR}" fetch origin "${OLD_COMMIT}" "${TARGET_REF}"
    TARGET_COMMIT="$(git -C "${WORKDIR}" rev-parse "FETCH_HEAD^{commit}")"
    git -C "${WORKDIR}" checkout -B mira-upgrade-base "${OLD_COMMIT}"

    python3 "${LAYER_TOOL}" apply-overlay --source "${WORKDIR}"
    for PATCH_FILE in "${RUNTIME_ROOT}"/patches/*.patch; do
      [[ -e "${PATCH_FILE}" ]] || continue
      git -C "${WORKDIR}" apply --check "${PATCH_FILE}"
      git -C "${WORKDIR}" apply "${PATCH_FILE}"
    done
    rm -f "${WORKDIR}/.git/mira-overlay-state.json"
    git -C "${WORKDIR}" add -A
    git -C "${WORKDIR}" -c user.name="Mira Upgrade" -c user.email="mira@local" \
      commit -q -m "mira: consolidated layer on ${OLD_COMMIT:0:12}"

    git -C "${WORKDIR}" checkout -B mira-upgrade-target mira-upgrade-base
    if git -C "${WORKDIR}" -c user.name="Mira Upgrade" -c user.email="mira@local" \
      merge --no-ff -m "chore: merge OpenMAIC ${TARGET_REF} (${TARGET_COMMIT:0:12})" "${TARGET_COMMIT}"; then
      echo "Clean 3-way merge succeeded in ${WORKDIR}."
      echo "Run tests/build inside ${WORKDIR}, then export with:"
      echo "  $0 export ${WORKDIR} ${TARGET_COMMIT} <semver>"
    else
      echo "3-way merge stopped with conflicts in ${WORKDIR}."
      echo "Resolve conflicts, run tests/build, commit, then export with:"
      echo "  $0 export ${WORKDIR} ${TARGET_COMMIT} <semver>"
      exit 1
    fi
    ;;

  export)
    [[ $# -eq 3 ]] || usage
    WORKDIR="$1"
    TARGET_REF="$2"
    VERSION="$3"
    python3 "${LAYER_TOOL}" export \
      --source "${WORKDIR}" \
      --base "${TARGET_REF}" \
      --head HEAD \
      --version "${VERSION}"
    echo "Updated overlay/, patches/, and upstream.lock.json for OpenMAIC ${VERSION}."
    ;;

  *)
    usage
    ;;
esac
