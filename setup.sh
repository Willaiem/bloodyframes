# bash setup.sh   Gets fframes, FFmpeg and puppeteer-core in fixed versions, then builds everything. Safe to run again, it skips what is there.
set -eo pipefail; cd "$(dirname "$0")"; . ./env.sh
FFRAMES=7182563714adf1390bb7a23a34c714c3c6509b94 # 1.5.0
FFMPEG_URL="${FFMPEG_URL:-https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-10-31-12-59/ffmpeg-n9.0.2-39-g7adfbe40dc-win64-gpl-shared-9.0.zip}"
FFMPEG_SHA256="${FFMPEG_SHA256:-1d9823c35c7a7e2f54d1438cf61030d6efabe3278de01c191309d1e828bb74df}"
miss=0; need(){ command -v "$1" > /dev/null || { echo "missing: $2"; miss=1; }; }
need git "git"; need node "Node.js"; need npm "npm"; need cargo "Rust, https://rustup.rs"; need blood "Blood 0.0.26"; need curl "curl"; need unzip "unzip"
[ -f "$BLOOD_CC" ] || { echo "missing: LLVM with clang, looked for $BLOOD_CC (set LIBCLANG_PATH to its bin folder)"; miss=1; }
[ -f "${CHROME:-C:/Program Files/Google/Chrome/Application/chrome.exe}" ] || { echo "missing: Google Chrome (set CHROME to chrome.exe)"; miss=1; }
[ $miss = 0 ] || exit 1
mkdir -p vendor; T="vendor/tmp-$$"; trap 'rm -rf "$T"' EXIT; mkdir "$T"

# everything is prepared in a temporary folder and moved when it is complete
WANT="$FFRAMES $(sha256sum patches/fframes.patch | cut -d' ' -f1)"
if [ "$(cat vendor/fframes/.bloodyframes 2> /dev/null)" != "$WANT" ]; then
  echo "fframes: getting version $FFRAMES"
  git init -q "$T/fframes"; git -C "$T/fframes" config core.autocrlf false
  git -C "$T/fframes" fetch -q --depth 1 "${FFRAMES_URL:-https://github.com/dmtrKovalenko/fframes}" $FFRAMES; git -C "$T/fframes" checkout -q FETCH_HEAD
  git -C "$T/fframes" apply "$BF/patches/fframes.patch"; echo "$WANT" > "$T/fframes/.bloodyframes"
  rm -rf "$T/fframes/.git" # half of the size
  rm -rf vendor/fframes; mv "$T/fframes" vendor/fframes
fi
if [ ! -f vendor/ffmpeg/bin/ffmpeg.exe ]; then
  echo "FFmpeg: downloading $FFMPEG_URL"
  curl -fL --progress-bar -o "$T/ffmpeg.zip" "$FFMPEG_URL"
  echo "$FFMPEG_SHA256 *$T/ffmpeg.zip" | sha256sum -c --quiet || { echo "FFmpeg: the file has a wrong checksum, stopping"; exit 1; }
  unzip -q "$T/ffmpeg.zip" -d "$T/ffmpeg"; rm -rf vendor/ffmpeg; mv "$T"/ffmpeg/*/ vendor/ffmpeg
fi
echo "puppeteer-core"; (cd tools && npm ci --silent --no-audit --no-fund)
bash build.sh
echo "READY, now: bash render.sh <film folder> <output.mp4>"
