# The web engine

Goal: `bloodyframes` turns a HyperFrames project (HTML, CSS, GSAP, canvas 2D) into video without Chrome, puppeteer or Node. Everything here is written from scratch in Blood.
The engine must stay general: no code may know this film, and what is not supported must be reported by name, never drawn wrongly in silence.

## Parts

| folder | package | what it does |
|---|---|---|
| `js/` | `js` | JavaScript: parser, bytecode, interpreter, garbage collector, built-in objects, regular expressions |
| `font/` | `font` | TrueType with variations: widths, kerning, glyph outlines |
| `page/tree, css, selector, values, cascade, html` | `page` | HTML and CSS to a tree with computed styles |
| `page/layout*` | `page` | places boxes and lines |
| `page/canvas, web, run, prelude.js` | `page` | the browser objects that scripts use, canvas 2D, the HyperFrames timeline |
| `page/paint, gradient, export` | `page` | drawing commands of a frame |
| `page/stand_in` | `page` | fonts for families without `@font-face`, copied into `fonts/` of the recording |
| `page/video` | `page` | `<video>`: ffprobe gives the time of every picture, record.exe writes them as JPEG files into `video/` of the recording |
| `draw/` | `draw` | our own renderer: commands to pixels |
| `player/` | Rust | draws the same commands with fframes |

`page/style.blood` and `page/tree.blood` are the shared data. Ask for a change there through the lead, adding a field with a default is fine.

## Interfaces

```
// font
font.load(bytes: Vec<u8>) -> font.Face fails { font.Error }
font.Face.measure(f, text: str, size: f64, weight: f64, spacing: f64, tabular: bool) -> f64      // advance with kerning, as canvas measureText; spacing after every letter
font.Face.shape(f, text, size, weight, spacing, tabular) -> Vec<font.Glyph>                       // Glyph { id: u32, x: f64, y: f64, cluster: u64 (byte in text), advance: f64 }
font.Face.ascent(f, size) / descent(f, size) -> f64                                                 // rounded as Chrome does
font.Face.outline(f, glyph: u32, weight: f64) -> Vec<f32>                                           // path verbs below, font units, y up; f.units is the em

// page
page.parse_html(text: str) -> page.Doc                          page.append_html(mut d, parent: u32, text: str)
page.Doc.select(d, from: u32, selector: str) -> Vec<u32> fails  page.matches(d, node, selector) -> bool
page.cascade(mut d)                       fills d.style, page.computed_text(d, node, property: str) -> str gives getComputedStyle's text
page.layout(mut d, fonts: page.Fonts, w: f64, h: f64)   fills d.area and d.runs, no transforms
page.Fonts { faces: Vec<(family, font.Face)> } with find(family list) 
page.Ctx (canvas.blood)                    canvas 2D state that appends to a list of commands
page.paint(d, ...) -> commands of the frame
```

## Drawing commands

One frame is a list of f32 that ends with 0. `mat` is 6 numbers a b c d e f (x' = a x + c y + e), `color` 4 numbers r g b a from 0 to 1 not premultiplied, sRGB. A path is `id` (0 or more: number in the table of paths) or `-1, length, verbs`.

| op | numbers |
|---|---|
| 1 fill | evenodd, mat, color, blur sigma, path |
| 2 stroke | width, cap (0 butt 1 round 2 square), join (0 miter 1 round 2 bevel), n, n dashes, mat, color, blur, path. Miter limit 10 |
| 3 text | string id, x, y (baseline), align (0 left 1 centre 2 right), size, weight + 1024 * number of the font (table `fonts`), letter spacing, tabular, mat, color, line width (0: fill, else stroke, round joins), blur |
| 4 image | image id, source x y w h (w 0: all), x y w h, opacity, mat |
| 5 save, 6 restore | |
| 7 clip | evenodd, inverse, mat, path |
| 8 layer | opacity. Ends with a restore |
| 9 gradient | kind (0 linear, 1 radial, 2 conic), repeat, premultiplied, mat from the gradient to the frame, 6 numbers, n, n times place r g b a. Colours the next fill, stroke or text instead of its r g b; the alpha of that command still counts |

The 6 numbers of a gradient: linear x0 y0 x1 y1 0 0, radial x0 y0 r0 x1 y1 r1, conic start end 0 0 0 0 in turns around 0,0. Places go from 0 to 1 and never back. CSS mixes premultiplied colours, canvas does not.

Path verbs: 0 move x y, 1 line x y, 2 cubic 6 numbers, 3 close, 4 rect x y w h, 5 round rect x y w h r, 6 circle x y r. Tables: strings, images and fonts (paths under the project, or under the recording after an `@`), paths. `player/src/player.rs` draws exactly this with Skia.
