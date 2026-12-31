# bash render.sh <HyperFrames project folder> <output.mp4> [first s] [last s]
# The page engine (out/record.exe, Blood) runs the project and writes drawing commands, fframes draws and encodes them on the local GPU (h264_vulkan). No browser and no Node.
# Sound: SOUND=file, else the project's renders/dzwiek.m4a, else the <audio> elements of the project, mixed by ffmpeg. A part of a film gets sound only with SOUND or from <audio>.
# Settings: Q=12 (quality, lower is better; 16 makes a file a third smaller), C=4 (GPU contexts), T=4 (threads of the player), P=8 (threads of the page engine).
# Encoded parts stay in out/cache (or BF_CACHE), and the next render encodes only the parts that changed. FRESH=1 runs the page and encodes everything again. CACHE_GB=6 is the size
# above which the parts that were not used for the longest time are deleted. PAGES=2 is the number of films whose drawing commands stay in out/pages (or BF_PAGES_DIR), about 4 GB each. KEEP=1 keeps the working folder.
# It stops when the page uses something the engine does not support. ANYWAY=1 renders without it.
set -eo pipefail; HERE="$(cd "$(dirname "$0")" && pwd -W)"; FILM="$(cd "$1" && pwd -W)"; t=$(date +%s)
mkdir -p "$(dirname "$2")"; OUT="$(cd "$(dirname "$2")" && pwd -W)/$(basename "$2")"; W="$HERE/out/$(basename "$FILM")-$$"; L="${OUT%.mp4}.log"
export BLOODYFRAMES_HOME="$HERE"; . "$HERE/env.sh"; PLAYER="$(cygpath -u "$CARGO_TARGET_DIR")/release/bloodyframes-player.exe"
for f in "$PLAYER" "$HERE/out/record.exe" "$HERE/out/repeat.exe" "$HERE/out/parts.exe"; do [ -f "$f" ] || { echo "missing $f, run: bash setup.sh"; exit 1; }; done
[ -n "$SOUND" ] || [ -n "$3" ] || [ ! -f "$FILM/renders/dzwiek.m4a" ] || SOUND="$FILM/renders/dzwiek.m4a"
BF_CACHE="${BF_CACHE:-$HERE/out/cache}"; BF_PAGES_DIR="${BF_PAGES_DIR:-$HERE/out/pages}"; BF_VIDEO_CACHE="${BF_VIDEO_CACHE:-$HERE/out/video-cache}"; mkdir -p "$BF_CACHE" "$BF_PAGES_DIR" "$BF_VIDEO_CACHE"; CACHE="$(cd "$BF_CACHE" && pwd -W)"; PAGES_DIR="$(cd "$BF_PAGES_DIR" && pwd -W)"; BF_VIDEO_CACHE="$(cd "$BF_VIDEO_CACHE" && pwd -W)"; export BF_VIDEO_CACHE; mkdir -p "$W/new" "$W/empty" "$CACHE"; MIX=; trap '[ -z "$MIX" ] || { kill "$MIX"; wait "$MIX"; } 2>/dev/null || true; [ -n "$KEEP" ] || rm -rf "$W" ${LOCK:+"$LOCK"}' EXIT; : > "$L"
CHECK=; if [ -n "$SOUND" ]; then ffmpeg -v error -i "$SOUND" -map 0:a -c copy -f null - & CHECK=$!; fi
# the drawing commands of a whole film stay for the next render, which runs only the changed compositions; another render of the same film at the same time makes its own
REC="$W/rec"; VERSION=
if [ -z "$FRESH" ] && [ -z "$3" ]; then
  KEPT="$PAGES_DIR/$(basename "$FILM")-$(printf %s "$FILM" | md5sum | cut -c1-8)"; mkdir -p "$KEPT"
  # a lock whose render is gone (killed, power cut) does not count
  if [ -d "$KEPT/lock" ]; then [ -s "$KEPT/lock/pid" ] || sleep 1; kill -0 "$(cat "$KEPT/lock/pid" 2>/dev/null || echo 999999999)" 2>/dev/null || rm -rf "$KEPT/lock"; fi
  if mkdir "$KEPT/lock" 2>/dev/null; then LOCK="$KEPT/lock"; echo $$ > "$LOCK/pid"; REC="$KEPT"; VERSION=$(md5sum < "$HERE/out/record.exe" | cut -c1-32); touch "$KEPT"; fi
fi
# below normal priority: other programs get the processor first
low() { powershell -NoProfile -Command "[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'; & $1; exit \$LASTEXITCODE" >> "$L" 2>&1 || { tail -20 "$L"; exit 1; }; }
low "'$HERE/out/record.exe' '$FILM' '$REC' ${3:-0} ${4:-1e9} ${P:-8} $VERSION"
grep -aE '^(PAGE|ERROR|NOT SUPPORTED)' "$L"
if grep -qaE '^(ERROR|NOT SUPPORTED)' "$L" && [ -z "$ANYWAY" ]; then echo "stopping, the film would look different from Chrome. ANYWAY=1 renders it without these things"; exit 1; fi
grep -qE '"width":1920(\.0)?,"height":1080(\.0)?[,}]' "$REC/scene.json" || { echo "the player draws only 1920x1080, this project has another size: $(grep -oE '"(width|height)":[0-9.]+' "$REC/scene.json" | tr '\n' ' ')"; exit 1; }
[ -z "$CHECK" ] || wait "$CHECK" || { echo "the sound file $SOUND is missing or damaged, make it again or give another one: SOUND=file bash render.sh ..."; exit 1; }
# the sound is mixed while the player works, unless the same mix is already cached in $REC: it takes one processor thread, and up to half a minute
AUDIO=(); SC=; SKEY=
if [ -n "$SOUND" ]; then AUDIO=(-i "$SOUND" -map 0:v -map 1:a); elif [ -s "$REC/mix.txt" ]; then
  SKEY=$({ printf 'bloodyframes-sound-v1\n'; cat "$REC/mix.txt"; printf '\n'; while IFS= read -r f || [ -n "$f" ]; do f=${f%$'\r'}; if [ -n "$f" ]; then md5sum -- "$f" 2>/dev/null || printf 'MISSING %s\n' "$f"; fi; done < "$REC/inputs.txt"; } | md5sum | cut -d' ' -f1)
  SC="$REC/sound.m4a"; SK="$REC/sound.key"
  if [ -s "$SC" ] && [ -f "$SK" ] && [ "$(cat "$SK" 2>/dev/null)" = "$SKEY" ]; then
    AUDIO=(-i "$SC" -map 0:v -map 1:a); echo "SOUND cached mix" >> "$L"
  else
    IN=(); while IFS= read -r f || [ -n "$f" ]; do f=${f%$'\r'}; if [ -n "$f" ]; then IN+=(-i "$f"); fi; done < "$REC/inputs.txt"
    rm -f "$SK"
    nice -n 10 ffmpeg -v error -y "${IN[@]}" -/filter_complex "$REC/mix.txt" -map '[a]' -c:a aac -b:a 256k "$W/sound.m4a" < /dev/null 2> "$W/sound.log" & MIX=$!
    AUDIO=(-i "$W/sound.m4a" -map 0:v -map 1:a)
  fi
fi
LOOK="$CACHE"; [ -z "$FRESH" ] || LOOK="$W/empty"
low "'$(cygpath -w "$PLAYER")' render --film '$REC' --project '$FILM' --repeats '$W/repeats.txt' --cache '$LOOK' --encoder h264_vulkan --enc bf=0 --q ${Q:-12} --contexts ${C:-4} --threads ${T:-4} -o '$W/unique.mp4'"
grep -a '^PARTS' "$L" | tail -1; (cd "$CACHE"; sed 's/$/.h264/' "$W/parts.txt" | xargs touch -c)
if [ -s "$W/new.txt" ]; then
  ffmpeg -v error -i "$W/unique.mp4" -map 0:v -c copy -bsf:v h264_mp4toannexb -f h264 - 2>> "$L" | "$HERE/out/parts.exe" "$W/new.txt" "$W/new" 2>> "$L" || { tail -20 "$L"; exit 1; }
  rm "$W/unique.mp4"; find "$W/new" -type f -exec mv -f -t "$CACHE" {} +
fi
echo "RENDERED $(( $(date +%s) - t )) s" | tee -a "$L"
# moov_size leaves room for the index at the start of the file; with faststart ffmpeg would write the film twice
if [ -n "$MIX" ]; then S=0; wait "$MIX" || S=$?; MIX=; cat "$W/sound.log" >> "$L"; [ "$S" = 0 ] || { echo "the sound cannot be mixed"; tail -20 "$W/sound.log"; exit 1; }; if [ -n "$SC" ]; then mv -f "$W/sound.m4a" "$SC" && printf '%s\n' "$SKEY" > "$SK" && AUDIO=(-i "$SC" -map 0:v -map 1:a); fi; fi
FPS=$(grep -oE '"fps":[0-9.]+' "$REC/scene.json" | cut -d: -f2); WANT=$(awk '{s+=$1} END{print s}' "$W/repeats.txt"); STEP=$(awk -v f="$FPS" 'BEGIN{printf "%d", 1200000/f+.5}')
"$HERE/out/repeat.exe" "$W/repeats.txt" "$W/parts.txt" "$CACHE" 2>> "$L" | ffmpeg -v error -y -framerate "$FPS" -f h264 -i - "${AUDIO[@]}" -c copy -bsf:v "setts=ts=N*$STEP:duration=$STEP" -video_track_timescale 15360 -moov_size $(( WANT * 48 + 4000000 )) "$W/film.mp4" 2>> "$L" || {
  if [ -z "$FRESH" ] && grep -q "parts from different encoders" "$L"; then echo "the stored parts come from another encoder version, encoding everything again"; rm -rf "$W"; FRESH=1 ANYWAY="$ANYWAY" SOUND="$SOUND" BF_CACHE="$CACHE" BF_PAGES_DIR="$PAGES_DIR" BF_VIDEO_CACHE="$BF_VIDEO_CACHE" exec bash "$HERE/render.sh" "$@"; fi
  tail -20 "$L"; exit 1; }
HAVE=$(ffprobe -v error -select_streams v -show_entries stream=nb_frames -of csv=p=0 "$W/film.mp4" | tr -d '\r,'); [ "$WANT" = "$HAVE" ] || { echo "the film has $HAVE frames instead of $WANT, see $L"; exit 1; }
mv -f "$W/film.mp4" "$OUT"; echo "DONE $OUT, $HAVE frames, $(( $(date +%s) - t )) s" | tee -a "$L"
# parts used in the last hour stay, another render may need them
find "$CACHE" -name '*.h264' -printf '%T@ %s %p\n' | sort -rn | awk -v max=$(( ${CACHE_GB:-6} * 1000000000 )) -v old=$(( $(date +%s) - 3600 )) '{ sum += $2; if (sum > max && $1 < old) { sub(/^[^ ]+ [^ ]+ /, ""); print } }' | tr '\n' '\0' | xargs -0 -r rm -f
# the commands of a film take about 4 GB, so only those of the last PAGES films stay
ls -dt "$PAGES_DIR"/*/ 2>/dev/null | tail -n +$(( ${PAGES:-2} + 1 )) | while IFS= read -r d; do [ -d "$d/lock" ] || rm -rf "$d"; done
