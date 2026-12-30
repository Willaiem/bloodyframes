# bloodyframes

Renders the road films without recording Chrome. A Blood program computes what is on each frame, and fframes draws and encodes it on the local GPU (`h264_vulkan`).

```
bash render.sh <film folder> <output.mp4> [first s] [last s]
bash render.sh ../hyperframes/czechia-motorways out/czechia.mp4
SOUND=mix.m4a bash render.sh ../hyperframes/czechia-motorways out/czechia.mp4
```

No preview server is needed. A whole film gets the sound from the film's `renders/dzwiek.m4a`, or from `SOUND`. A piece has no sound. The log is next to the output file.

## Needs

Windows, Blood 0.0.26 with Clang, Rust, Node, ffmpeg, Chrome and a graphics card with Vulkan video encoding. The scripts also expect the fframes sources and `env.sh` in `../hyperframes/austria-fframes`, and the films in `../hyperframes`. Neither is part of this repository. Build once with `bash build.sh`.

## Speed

Czech film, 979 s at 60 fps, 1080p, RTX 3080, measured on 30 December 2026. The times are from an idle PC, processor and memory use were measured with a game running.

| | before | now |
|---|---|---|
| preparing the frames | 331 s, 6 Chrome windows, 11.4 GB on disk | under 3 s, one Chrome window, only after a change in the film |
| whole film, first render | 446 s | about 50 s, 66 s with a game running |
| again after changing one title or one photo | 446 s | 9 s |
| again after making one scene 2 s longer, which moves the last 10 minutes | 446 s | 12 s |
| again with nothing changed, or only new sound | 446 s | 6 s |
| processor | about 39% while recording | about 14% |
| memory | about 5 GB while recording | about 2.5 GB |

The encoder in the graphics card sets the speed now. More contexts do not help, and three players at once were 23% faster for three times the memory.

## How it works

1. `tools/bake.mjs` opens the film in Chrome once, reads the sizes of cards and texts, and writes `out/<film>/film.json` and `tables.json`. It skips this when the film has not changed.
2. `engine/film.blood` and `engine/draw.blood` are the film's `map-engine.js` in Blood. They give the drawing commands of a frame in about 0.012 ms.
3. `player/` is an fframes program that loads the engine as a DLL. It renders only pictures that differ from the one before, 20,258 of 58,742 in the Czech film.
4. The player cuts the film into about 60 parts and names each one by a hash of everything drawn in it (`player/src/parts.rs`). It renders only the parts that are not in `out/cache`. `parts.exe` (`engine/parts.blood`) puts the new ones there.
5. `repeat.exe` (`engine/repeat.blood`) joins the parts and adds the frames on which nothing moves, 11 bytes each, without encoding again.
6. ffmpeg adds the sound without encoding the picture again.

## Rendering again after a change

This needs no option. Texts, photos, the font, the player and the encoder settings are all in the hash, so a changed part is always rendered again. The parts end at places chosen by what is drawn, so a scene that only moved in time is reused, if it moved by a whole number of frames.

- A change that is on screen all the time, such as a colour of the map, still means a whole render.
- The cache takes about 0.85 GB for a film like the Czech one. Above `CACHE_GB=6` the script deletes the parts that were not used for the longest time. It is safe to delete `out/cache` by hand.
- `FRESH=1` encodes everything again. The file will not be byte for byte the same, because the encoder makes slightly different choices with several contexts. Against a near-lossless render both versions had the same quality, within 0.01 dB on average.

## Which films work

Only films whose `map-engine.js` has the same logic as the Czech one. City names, dates, colours and timings may differ. `bake.mjs` compares the engine line by line with `engine/map-engine.template.js`. If the logic differs, it stops and prints the line, so a film is never drawn wrongly without a warning.

The Slovak film stops at line 13. The Croatian, Greek, Romanian and Serbian engines also differ. To add one:

1. Port the differing lines to `engine/film.blood` or `engine/draw.blood`, and update the template.
2. Run `bash build.sh`.
3. Record the film the old way with `../hyperframes/polska-fframes/tools/record.mjs`, and check it with `python tools/compare.py out/<film> <recording> 11`. It must print `different: none`.

For a new film, copy the Czech `map-engine.js` and change only its values.

## Other files

- `build.sh` builds everything. Run it after a change in `engine/` or `player/`.
- `tools/measure.ps1` writes processor, memory and GPU use to a CSV file.
- `render.sh` settings: `Q=22` quality, `C=4` contexts, `T=4` threads, `KEEP=1` keeps the temporary files. The renderer runs at below normal priority.
