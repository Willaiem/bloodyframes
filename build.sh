# bash build.sh   Builds the Blood engine (out/bloodyframes.dll), out/repeat.exe, out/parts.exe and the fframes player. Needed once and after a change in engine/ or player/.
set -e; cd "$(dirname "$0")"; mkdir -p out; . ./env.sh
blood test; blood build bloodyframes --emit cdylib --emit-header out/bloodyframes.h -o out/bloodyframes.dll; blood build bloodyframes.repeat.main -o out/repeat.exe; blood build bloodyframes.parts.main -o out/parts.exe
cd player; cargo build --release
