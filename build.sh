# bash build.sh   Builds out/record.exe (the page engine), out/movie.exe (our own renderer), out/repeat.exe, out/parts.exe and the fframes player. Needed once and after a change in the code.
set -e; cd "$(dirname "$0")"; mkdir -p out; . ./env.sh
blood build page.record.main -o out/record.exe; blood build draw.movie.main -o out/movie.exe; blood build bloodyframes.repeat.main -o out/repeat.exe; blood build bloodyframes.parts.main -o out/parts.exe
cd player; cargo build --release
