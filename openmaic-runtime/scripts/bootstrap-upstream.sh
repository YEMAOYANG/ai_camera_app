#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNTIME_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
SOURCE_DIR="${OPENMAIC_SOURCE_DIR:-${RUNTIME_ROOT}/.runtime/OpenMAIC}"
LOCK_FILE="${RUNTIME_ROOT}/upstream.lock.json"
LAYER_TOOL="${SCRIPT_DIR}/sync-mira-layer.py"
REPOSITORY=""
COMMIT=""

verify_patch_manifest() {
  local line key val
  [[ -f "${LOCK_FILE}" ]] || {
    echo "OpenMAIC upstream lock is missing." >&2
    return 1
  }
  while IFS='=' read -r key val; do
    case "${key}" in
      LOCK_REPOSITORY) REPOSITORY="${val}" ;;
      LOCK_COMMIT) COMMIT="${val}" ;;
    esac
  done < <(python3 "${LAYER_TOOL}" verify-lock --print-env)

  [[ -n "${REPOSITORY}" && "${COMMIT}" =~ ^[a-f0-9]{40}$ ]] || {
    echo "OpenMAIC upstream lock repository or commit is invalid." >&2
    return 1
  }
}

verify_patch_manifest

mkdir -p "$(dirname "${SOURCE_DIR}")"
if [[ ! -d "${SOURCE_DIR}/.git" ]]; then
  git clone --filter=blob:none "${REPOSITORY}" "${SOURCE_DIR}"
fi

# Peel off currently applied patches (newest first) and clean tracked Mira
# overlay files BEFORE checking out the target commit, so both idempotent
# re-runs and upstream commit bumps leave a pristine upstream tree.
set --
for PATCH_FILE in "${RUNTIME_ROOT}"/patches/*.patch; do
  [[ -e "${PATCH_FILE}" ]] || continue
  set -- "${PATCH_FILE}" "$@"
done
for PATCH_FILE in "$@"; do
  if git -C "${SOURCE_DIR}" apply --reverse --check "${PATCH_FILE}" >/dev/null 2>&1; then
    git -C "${SOURCE_DIR}" apply --reverse "${PATCH_FILE}"
  fi
done
python3 "${LAYER_TOOL}" clean-overlay --source "${SOURCE_DIR}"

if ! git -C "${SOURCE_DIR}" diff --quiet || \
  ! git -C "${SOURCE_DIR}" diff --cached --quiet || \
  [[ -n "$(git -C "${SOURCE_DIR}" status --porcelain --untracked-files=normal)" ]]; then
  echo "OpenMAIC checkout contains changes outside the reviewed patch set; refusing to overwrite them." >&2
  exit 1
fi

# A verified checkout may be seeded from a reviewed local cache in development
# or copied into an offline production build context. Avoid making every start
# depend on GitHub when the pinned commit is already present locally.
if ! git -C "${SOURCE_DIR}" cat-file -e "${COMMIT}^{commit}" 2>/dev/null; then
  git -C "${SOURCE_DIR}" fetch --depth 1 origin "${COMMIT}"
fi
git -C "${SOURCE_DIR}" checkout --detach --quiet "${COMMIT}"

ACTUAL="$(git -C "${SOURCE_DIR}" rev-parse HEAD)"
if [[ "${ACTUAL}" != "${COMMIT}" ]]; then
  echo "OpenMAIC commit verification failed: ${ACTUAL}" >&2
  exit 1
fi
if ! grep -q "MIT License" "${SOURCE_DIR}/LICENSE"; then
  echo "OpenMAIC LICENSE verification failed" >&2
  exit 1
fi

python3 "${LAYER_TOOL}" apply-overlay --source "${SOURCE_DIR}"

for PATCH_FILE in "${RUNTIME_ROOT}"/patches/*.patch; do
  [[ -e "${PATCH_FILE}" ]] || continue
  git -C "${SOURCE_DIR}" apply --check "${PATCH_FILE}"
  git -C "${SOURCE_DIR}" apply "${PATCH_FILE}"
done

echo "OpenMAIC ${COMMIT} with reviewed Mira overlay and patches is ready at ${SOURCE_DIR}"
