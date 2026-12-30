# bash render.sh <film folder> <output.mp4> [first s] [last s]
# A road film at 60 fps: Blood computes the drawing commands, fframes draws and encodes them on the local GPU (h264_vulkan). No preview server.
# A whole film also gets the sound from the film's renders/dzwiek.m4a. Settings: Q=22 (quality), C=4 (GPU contexts), T=4 (threads), SOUND=another sound file.
# Encoded parts stay in out/cache, and the next render encodes only the parts that changed. FRESH=1 encodes everything again. CACHE_GB=6 is the size
# above which the parts that were not used for the longest time are deleted.
set -eo pipefail; HERE="$(cd "$(dirname "$0")" && pwd -W)"; FILM="$(cd "$1" && pwd -W)"; t=$(date +%s)
mkdir -p "$(dirname "$2")"; OUT="$(cd "$(dirname "$2")" && pwd -W)/$(basename "$2")"; N=$(basename "$FILM"); B="$HERE/out/$N"; W="$HERE/out/$N-$$"; L="${OUT%.mp4}.log"
. "$HERE/../hyperframes/austria-fframes/env.sh"; PLAYER="$(cygpath -u "$CARGO_TARGET_DIR")/release/bloodyframes-player.exe"
for f in "$PLAYER" "$HERE/out/bloodyframes.dll" "$HERE/out/repeat.exe" "$HERE/out/parts.exe"; do [ -f "$f" ] || { echo "missing $f, run: bash build.sh"; exit 1; }; done
AUDIO=(); if [ -z "$3" ]; then S="${SOUND:-$FILM/renders/dzwiek.m4a}"; ffmpeg -v error -i "$S" -map 0:a -c copy -f null - || { echo "the sound file $S is missing or damaged, make it again or give another one: SOUND=file bash render.sh ..."; exit 1; }; AUDIO=(-i "$S" -map 0:v -map 1:a); fi
CACHE="$HERE/out/cache"; mkdir -p "$W/new" "$W/empty" "$CACHE"; [ -n "$KEEP" ] || trap 'rm -rf "$W"' EXIT; : > "$L"
node "$HERE/tools/bake.mjs" "$FILM" "$B" 2>&1 | tee -a "$L"
LOOK="$CACHE"; [ -z "$FRESH" ] || LOOK="$W/empty"
# below normal priority: other programs get the processor first
powershell -NoProfile -Command "[Diagnostics.Process]::GetCurrentProcess().PriorityClass='BelowNormal'; & '$(cygpath -w "$PLAYER")' render --film '$B' --engine '$HERE/out/bloodyframes.dll' --project '$FILM' --first ${3:-0} ${4:+--last $4} --repeats '$W/repeats.txt' --cache '$LOOK' --encoder h264_vulkan --enc bf=0 --q ${Q:-22} --contexts ${C:-4} --threads ${T:-4} -o '$W/unique.mp4'; exit \$LASTEXITCODE" >> "$L" 2>&1 || { tail -20 "$L"; exit 1; }
grep -a '^PARTS' "$L" | tail -1; (cd "$CACHE"; sed 's/$/.h264/' "$W/parts.txt" | xargs touch -c)
if [ -s "$W/new.txt" ]; then
  ffmpeg -v error -i "$W/unique.mp4" -map 0:v -c copy -bsf:v h264_mp4toannexb -f h264 - 2>> "$L" | "$HERE/out/parts.exe" "$W/new.txt" "$W/new" 2>> "$L" || { tail -20 "$L"; exit 1; }
  rm "$W/unique.mp4"; find "$W/new" -type f -exec mv -f -t "$CACHE" {} +
fi
echo "RENDERED $(( $(date +%s) - t )) s" | tee -a "$L"
"$HERE/out/repeat.exe" "$W/repeats.txt" "$W/parts.txt" "$CACHE" 2>> "$L" | ffmpeg -v error -y -framerate 60 -f h264 -i - "${AUDIO[@]}" -c copy -bsf:v setts=ts=N*20000:duration=20000 -video_track_timescale 15360 -movflags +faststart "$W/film.mp4" 2>> "$L" || {
  if [ -z "$FRESH" ] && grep -q "parts from different encoders" "$L"; then echo "the stored parts come from another encoder version, encoding everything again"; rm -rf "$W"; FRESH=1 exec bash "$HERE/render.sh" "$@"; fi
  tail -20 "$L"; exit 1; }
WANT=$(awk '{s+=$1} END{print s}' "$W/repeats.txt"); HAVE=$(ffprobe -v error -select_streams v -show_entries stream=nb_frames -of csv=p=0 "$W/film.mp4" | tr -d '\r,'); [ "$WANT" = "$HAVE" ] || { echo "the film has $HAVE frames instead of $WANT, see $L"; exit 1; }
mv -f "$W/film.mp4" "$OUT"; echo "DONE $OUT, $HAVE frames, $(( $(date +%s) - t )) s" | tee -a "$L"
# parts used in the last hour stay, another render may need them
find "$CACHE" -name '*.h264' -printf '%T@ %s %p\n' | sort -rn | awk -v max=$(( ${CACHE_GB:-6} * 1000000000 )) -v old=$(( $(date +%s) - 3600 )) '{ sum += $2; if (sum > max && $1 < old) { sub(/^[^ ]+ [^ ]+ /, ""); print } }' | tr '\n' '\0' | xargs -0 -r rm -f
