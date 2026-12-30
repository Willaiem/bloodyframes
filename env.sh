# Paths for build.sh and render.sh. setup.sh fills the vendor folder.
BF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -W)"
export FFMPEG_DIR="$BF/vendor/ffmpeg"
export LIBCLANG_PATH="${LIBCLANG_PATH:-C:/Program Files/LLVM/bin}"
export BLOOD_CC="${BLOOD_CC:-$LIBCLANG_PATH/clang.exe}"
export CARGO_TARGET_DIR="$BF/player/target"
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-4}"
export PATH="$(cygpath -u "$FFMPEG_DIR")/bin:$PATH"
