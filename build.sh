# bash build.sh   Builds the Blood engine (out/bloodyframes.dll), out/repeat.exe, out/parts.exe and the fframes player. Needed once and after a change in engine/ or player/.
set -e; cd "$(dirname "$0")"; mkdir -p out; export BLOOD_CC="${BLOOD_CC:-C:/Program Files/LLVM/bin/clang.exe}"
blood test; blood build bloodyframes --emit cdylib --emit-header out/bloodyframes.h -o out/bloodyframes.dll; blood build bloodyframes.repeat.main -o out/repeat.exe; blood build bloodyframes.parts.main -o out/parts.exe
. ../hyperframes/austria-fframes/env.sh; cd player; cargo build --release
