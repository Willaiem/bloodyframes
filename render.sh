# bash render.sh <HyperFrames project folder> <output.mp4> [first s] [last s]
# The page engine (out/record.exe, Blood) runs the project and writes drawing commands, fframes draws and encodes them on the local GPU (h264_vulkan). No browser and no Node.
# Sound: SOUND=file, else the project's renders/dzwiek.m4a, else the <audio> elements of the project, mixed by ffmpeg. A part of a film gets sound only with SOUND or from <audio>.
# Settings: Q=12 (quality, lower is better; 16 makes a file a third smaller), C=4 (GPU contexts), T=4 (threads of the player), P=8 (threads of the page engine).
# Encoded parts stay in out/cache, and the next render encodes only the parts that changed. FRESH=1 encodes everything again. CACHE_GB=6 is the size
# above which the parts that were not used for the longest time are deleted. KEEP=1 keeps the working folder.
# It stops when the page uses something the engine does not support. ANYWAY=1 renders without it.
set -eo pipefail; HERE="$(cd "$(dirname "$0")" && pwd -W)"; FILM="$(cd "$1" && pwd -W)"; t=$(date +%s)
mkdir -p "$(dirname "$2")"; OUT="$(cd "$(dirname "$2")" && pwd -W)/$(basename "$2")"; W="$HERE/out/$(basename "$FILM")-$$"; L="${OUT%.mp4}.log"
. "$HERE/env.sh"; PLAYER="$(cygpath -u "$CARGO_TARGET_DIR")/release/bloodyframes-player.exe"
for f in "$PLAYER" "$HERE/out/record.exe" "$HERE/out/repeat.exe" "$HERE/out/parts.exe"; do [ -f "$f" ] || { echo "missing $f, run: bash setup.sh"; exit 1; }; done
[ -n "$SOUND" ] || [ -n "$3" ] || [ ! -f "$FILM/renders/dzwiek.m4a" ] || SOUND="$FILM/renders/dzwiek.m4a"
[ -z "$SOUND" ] || ffmpeg -v error -i "$SOUND" -map 0:a -c copy -f null - || { echo "the sound file $SOUND is missing or damaged, make it again or give another one: SOUND=file bash render.sh ..."; exit 1; }
CACHE="$HERE/out/cache"; mkdir -p "$W/new" "$W/empty" "$CACHE"; [ -n "$KEEP" ] || trap 'rm -rf "$W"' EXIT; : > "$L"
# below normal priority: other programs get the processor first
low() { powershell -NoProfile -Command "[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'; & $1; exit \$LASTEXITCODE" >> "$L" 2>&1 || { tail -20 "$L"; exit 1; }; }
low "'$HERE/out/record.exe' '$FILM' '$W/rec' ${3:-0} ${4:-1e9} ${P:-8}"
grep -aE '^(PAGE|ERROR|NOT SUPPORTED)' "$L"
if grep -qaE '^(ERROR|NOT SUPPORTED)' "$L" && [ -z "$ANYWAY" ]; then echo "stopping, the film would look different from Chrome. ANYWAY=1 renders it without these things"; exit 1; fi
grep -qE '"width":1920(\.0)?,"height":1080(\.0)?[,}]' "$W/rec/scene.json" || { echo "the player draws only 1920x1080, this project has another size: $(grep -oE '"(width|height)":[0-9.]+' "$W/rec/scene.json" | tr '\n' ' ')"; exit 1; }
LOOK="$CACHE"; [ -z "$FRESH" ] || LOOK="$W/empty"
low "'$(cygpath -w "$PLAYER")' render --film '$W/rec' --project '$FILM' --repeats '$W/repeats.txt' --cache '$LOOK' --encoder h264_vulkan --enc bf=0 --q ${Q:-12} --contexts ${C:-4} --threads ${T:-4} -o '$W/unique.mp4'"
grep -a '^PARTS' "$L" | tail -1; (cd "$CACHE"; sed 's/$/.h264/' "$W/parts.txt" | xargs touch -c)
if [ -s "$W/new.txt" ]; then
  ffmpeg -v error -i "$W/unique.mp4" -map 0:v -c copy -bsf:v h264_mp4toannexb -f h264 - 2>> "$L" | "$HERE/out/parts.exe" "$W/new.txt" "$W/new" 2>> "$L" || { tail -20 "$L"; exit 1; }
  rm "$W/unique.mp4"; find "$W/new" -type f -exec mv -f -t "$CACHE" {} +
fi
echo "RENDERED $(( $(date +%s) - t )) s" | tee -a "$L"
AUDIO=(); if [ -n "$SOUND" ]; then AUDIO=(-i "$SOUND" -map 0:v -map 1:a); elif [ -f "$W/rec/mix.txt" ]; then
  IN=(); while IFS= read -r f; do IN+=(-i "$f"); done < "$W/rec/inputs.txt"
  ffmpeg -v error -y "${IN[@]}" -/filter_complex "$W/rec/mix.txt" -map '[a]' -c:a aac -b:a 256k "$W/sound.m4a" 2>> "$L" || { tail -20 "$L"; exit 1; }
  AUDIO=(-i "$W/sound.m4a" -map 0:v -map 1:a); fi
FPS=$(grep -oE '"fps":[0-9.]+' "$W/rec/scene.json" | cut -d: -f2); STEP=$(awk -v f="$FPS" 'BEGIN{printf "%d", 1200000/f+.5}')
"$HERE/out/repeat.exe" "$W/repeats.txt" "$W/parts.txt" "$CACHE" 2>> "$L" | ffmpeg -v error -y -framerate "$FPS" -f h264 -i - "${AUDIO[@]}" -c copy -bsf:v "setts=ts=N*$STEP:duration=$STEP" -video_track_timescale 15360 -movflags +faststart "$W/film.mp4" 2>> "$L" || {
  if [ -z "$FRESH" ] && grep -q "parts from different encoders" "$L"; then echo "the stored parts come from another encoder version, encoding everything again"; rm -rf "$W"; FRESH=1 ANYWAY="$ANYWAY" SOUND="$SOUND" exec bash "$HERE/render.sh" "$@"; fi
  tail -20 "$L"; exit 1; }
WANT=$(awk '{s+=$1} END{print s}' "$W/repeats.txt"); HAVE=$(ffprobe -v error -select_streams v -show_entries stream=nb_frames -of csv=p=0 "$W/film.mp4" | tr -d '\r,'); [ "$WANT" = "$HAVE" ] || { echo "the film has $HAVE frames instead of $WANT, see $L"; exit 1; }
mv -f "$W/film.mp4" "$OUT"; echo "DONE $OUT, $HAVE frames, $(( $(date +%s) - t )) s" | tee -a "$L"
# parts used in the last hour stay, another render may need them
find "$CACHE" -name '*.h264' -printf '%T@ %s %p\n' | sort -rn | awk -v max=$(( ${CACHE_GB:-6} * 1000000000 )) -v old=$(( $(date +%s) - 3600 )) '{ sum += $2; if (sum > max && $1 < old) { sub(/^[^ ]+ [^ ]+ /, ""); print } }' | tr '\n' '\0' | xargs -0 -r rm -f
