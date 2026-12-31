# bloodyframes

Turns a HyperFrames project into a video without Chrome, puppeteer or Node. The page engine is written from scratch in Blood: HTML, CSS, layout, fonts, JavaScript and canvas 2D. fframes draws and encodes the frames on the local GPU (`h264_vulkan`).

```
bash render.sh <project folder> <output.mp4> [first s] [last s]
bash render.sh path/to/czechia-motorways out/czechia.mp4
SOUND=mix.m4a bash render.sh path/to/czechia-motorways out/czechia.mp4
```

No preview server is needed. The sound of a whole film comes from `SOUND`, else from the project's `renders/dzwiek.m4a`, else from its `<audio>` elements, mixed by ffmpeg. The `<audio>` mix is kept next to the kept recording (`sound.m4a` and `sound.key`) and reused when the filter graph and the input files (by MD5) have not changed. The log is next to the output file.

## Setup

```
git clone https://github.com/Willaiem/bloodyframes
cd bloodyframes
bash setup.sh
```

Install these first: Git for Windows (the scripts run in Git Bash), Rust, Blood 0.0.26 and LLVM with clang. The graphics card needs Vulkan video encoding for H.264. It was tested on Windows 11 with an RTX 3080.

`setup.sh` puts everything else in this folder, in fixed versions, and builds the programs:

- fframes 1.5.0 from GitHub, with the small changes in `patches/fframes.patch`
- FFmpeg 9.0 for Windows, an 86 MB download that is checked against its SHA-256

Running it again skips what is already there. If LLVM is in another place, set `LIBCLANG_PATH` to its `bin` folder.

## Which projects work

A project is a folder with `index.html`, `compositions/` and `assets/`. The road films in 60 fps with a canvas map and GSAP are the best tested. A `<video>` clip can have an offset (`data-media-start`), a speed (`data-playback-rate`) and `loop`. The pictures shown from `<video>` files are extracted to JPEGs in a shared folder (`out/video-cache/`, or `BF_VIDEO_CACHE`) named by content hash, together with `ffprobe` output (`probes/`), and reused by later renders, range renders and partial re-runs. Only pictures a clip actually shows are extracted, up to four ffmpeg runs at once. Recordings themselves only store `video_root.txt` pointing there instead of a copy of the JPEGs. `out/video-cache` is safe to delete; missing pictures are extracted again. The Czech film was compared with Chrome from start to end, the Austrian and the Polish one in 12 frames each from their first 95 seconds.

HyperFrames renders system fonts as web fonts that look like them, and `fonts/` has the same files: Roboto for Segoe UI, Inter for Arial, Helvetica, Verdana and similar, EB Garamond for Georgia, Times New Roman and similar (`page/stand_in.blood` has the list). They are the subsets with Latin and Polish letters. A character that they lack comes from Arial, Times New Roman or Segoe UI Symbol in `C:/Windows/Fonts`. The fonts are under the SIL Open Font License, see `fonts/OFL.txt`.

When a page uses something that the engine cannot draw, `render.sh` names it and stops. `ANYWAY=1` renders the film without it. Missing now:

- `background: url()`, `background-clip: text`, `mask-image`, colour hints in gradients, inset shadows, borders other than solid
- `<svg>` and `<iframe>`
- `<video>` with transparency or HDR, without `data-start`, or with a `src` that a script sets
- system fonts other than those below: text needs a font file in the project
- list items with `display: list-item`, `text-wrap: pretty`
- in JavaScript: BigInt, Proxy, modules, `eval`, Intl

The player draws only 1920x1080, and `render.sh` stops at any other size. The frame rate comes from the project.

## Is it the same as Chrome?

Czech film, 979.9 s, 58,794 frames. SSIM of 1 means the same picture. The first four rows compare 40 frames spread over the film with screenshots from Chrome, taken with the text settings of HyperFrames' own renderer.

| | average | lowest |
|---|---|---|
| our frames before compression, brightness only | 0.9965 | 0.9956 |
| our frames before compression, with colour | 0.9940 | |
| finished film, `Q=12`, 2.6 GB | 0.9903 | 0.9837 |
| finished film, `Q=16`, 1.8 GB | 0.9876 | 0.9802 |
| all frames at `Q=16`, against Chrome's drawing commands drawn by fframes | 0.9924 | 0.9711 |

The last row was measured before boxes were rounded to whole pixels as Chrome does. Most of what is left is on the map labels: Chrome tints the edges of canvas text red and blue for LCD screens, this engine does not.

## Speed

The same film at 1080p, RTX 3080 and a 20-thread processor, 30 December 2026. Other programs were using 15% or more of the processor.

| | with Chrome recording | now |
|---|---|---|
| running the page | 331 s, 6 Chrome windows, 11.4 GB on disk | 28 to 32 s |
| whole film, first render | 446 s | 117 s |
| again after changing a file that all scenes share | 446 s | 44 s, more when the pictures change |
| again after changing one title | 446 s | 18 to 20 s |
| again with nothing changed | 446 s | 10 to 12 s |

An earlier version of this repository rendered the Czech film in about 50 s and a changed title in 9 s, but it needed Chrome and Node, and worked only with a hand-made copy of that film's map code. It is in the git history, commit `a0bd7c5`.

## How it works

1. `out/record.exe` (`js/`, `font/`, `page/`) opens the project, goes through the film with 8 threads and writes the drawing commands of every frame. `docs/web-engine.md` describes the format.
2. `player/`, an fframes program, reads the commands. It renders only pictures that differ from the one before, 20,218 of 58,794 in the Czech film.
3. The player cuts the film into parts along group boundaries (GOP multiples, so no filler frames have to be rendered) and names each one by a hash of everything drawn in it (`player/src/parts.rs`). It renders only the parts that are not in `out/cache`, cuts them straight from the finished encoder segment files (`player/src/partcut.rs`) and deletes the segment files, skipping `unique.mp4` and a separate splitting pass.
4. `repeat.exe` joins the parts and adds the frames on which nothing moves, 11 bytes each, without encoding again.
5. ffmpeg adds the sound without encoding the picture again.

Texts, pictures, fonts, the player and the encoder settings are all in the hash, so a changed part is always rendered again. Above `CACHE_GB=6` the script deletes the parts that were not used for the longest time. It is safe to delete `out/cache` by hand. `FRESH=1` runs the page and encodes everything again.

## What a re-render runs again

The recording of the last two whole films (`PAGES=2`) stays in `out/pages`, about 4 GB each, with a list of every file the page read. The next render compares the files:

- Nothing changed: the page does not run.
- A composition changed: only the seconds in which it is on screen run again, if it cannot affect the rest of the film. Its scripts may only build a `gsap.timeline` and put it in `window.__timelines`, its box may not move anything around it, and its `@font-face` rules must be the same as before. Any other word such as `window` or `document` in the file means a whole run.
- Anything else changed, such as `index.html` or a file in `assets/`: the whole page runs.

As a check, a partial run also makes one frame a second of the rest again and compares it with the stored one. A difference means that the whole page runs. A change that shows for less than a second somewhere else could slip through this check, so use `FRESH=1` if a film looks wrong. In the Czech film a changed title and a changed colour of a whole scene gave the same 58,794 frames as a whole run.

## CPU and memory

One whole film from nothing on a 20-thread PC, 25,889 frames in 30 fps (photos, 640x360 clips, captions), with other programs running. "Before" is Chrome with Node for the drawing list and fframes for the frames.

| 2026-12-31 | before | after |
|---|---|---|
| time | 85 s | 87 s |
| processor time | 143 s | 78 s |
| processor, average / highest | 8% / 61% | 5% / 39% |
| committed memory, average / highest | 2.7 GB / 4.4 GB | 1.1 GB / 2.7 GB |
| graphics card, average | 41% | 41% |

One run each, sampled once a second by `tools/measure.ps1`, so processes that live for less than a second are missing:

```
pwsh tools/measure.ps1 -Out usage.csv -Names record,bloodyframes-player,ffmpeg,ffprobe,repeat,parts    # stops when usage.csv.stop appears
```

## Our own renderer

`draw/` is a second renderer, also from scratch in Blood. It draws the same commands on the processor, and only ffmpeg's encoder uses the GPU. `render.sh` uses fframes, because it is faster. Whole Czech film from the same recording at quality 16, with other programs using about half of the processor:

| | fframes | ours, 8 threads | ours, 16 threads |
|---|---|---|---|
| time | 81 s | 166 s | 158 s |
| processor time | 275 s | 1,218 s | 1,546 s |
| committed memory, with ffmpeg | 2.9 GB | 7.7 GB | 8.6 GB |
| SSIM against Chrome's commands | 0.9924 | 0.9909 | |
| SSIM against 40 Chrome screenshots | 0.9868 | 0.9868 | |

```
KEEP=1 bash render.sh <project> out/film.mp4        # keeps the working folder, the recording is in out/pages
out/movie.exe <recording> <project> <first frame> <last frame> <output.mp4> [threads] [h264_vulkan|h264_nvenc|null] [quality]
```

## Working on it

- `bash build.sh` builds everything. `blood test js`, `blood test page`, `blood test font` and `blood test draw` run the tests. Some of the font and drawing tests read a film from `.ref/film/czechia-motorways`, which is not included.
- `BF_HASHES=file` makes the player write a hash of every frame and stop. Use it to find out why a part was not reused.
- `tools/dev/gold.mjs` asks Chrome for boxes, styles and text widths to compare with. It needs Node and `npm ci` in `tools/`.
- `tools/measure.ps1` writes processor, memory and GPU use to a CSV file.
- `render.sh` settings: `Q=12` quality, `C=4` contexts, `T=4` threads of the player, `P=8` threads of the page engine, `KEEP=1` keeps the working folder, `BF_CACHE`, `BF_PAGES_DIR` and `BF_VIDEO_CACHE` move the part cache, kept recordings and extracted video pictures elsewhere. Everything runs at below normal priority.
- For films made of photos, captions and clips rather than fine map lines, `Q=15` is a faster default to try: on a 14.4-minute, 25,918-frame story film it encoded in 41.9 s against 46.9 s at `Q=12` (`Q=16`: 39.0 s), made a 2.2 GB file instead of 2.9 GB (`Q=16`: 1.7 GB), and scored 0.9936 mean SSIM against `Q=12` (lowest frame 0.9903, all 25,918 frames compared).
