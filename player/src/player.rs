//! Reads the drawing commands of a frame from the recording made by out/record.exe and draws them onto the Skia canvas of the GPU.
use fframes_skia_renderer::skia_safe::{
    self as sk, BlurStyle, Canvas, ClipOp, Color4f, Data, Font, FontArguments, FontMgr, Image, MaskFilter, Matrix, Paint,
    PaintCap, PaintJoin, PaintStyle, Path, PathBuilder, PathEffect, PathFillType, Point, RRect, Rect, SamplingOptions, Shader, TextBlob, TileMode, gradient,
    canvas::SrcRectConstraint, font_arguments::{VariationPosition, variation_position::Coordinate},
    textlayout::{FontCollection, ParagraphBuilder, ParagraphStyle, TextStyle, TypefaceFontProvider},
};
use std::{cell::RefCell, collections::HashMap, os::windows::fs::FileExt, sync::{Mutex, OnceLock, atomic::{AtomicU64, Ordering::Relaxed}}};

use crate::parts::{self, Hash, Names};

/// scene.json. Every frame is [thread, position, length] in the commands of the thread that recorded it.
#[derive(serde::Deserialize)]
struct Index { workers: usize, index: Vec<(usize, u64, usize)> }
/// Texts, pictures, fonts and paths by number, for each thread, in w<n>.json.
#[derive(serde::Deserialize)]
struct Tables { strings: Vec<String>, images: Vec<String>, fonts: Vec<String>, paths: Vec<Vec<f32>> }
/// The commands of one thread, and what its numbers mean in the tables of the scene.
struct Tape { file: std::fs::File, strings: Vec<usize>, images: Vec<usize>, fonts: Vec<usize>, paths: Vec<Path> }
impl Tape {
    fn read(&self, at: (usize, u64, usize), b: &mut Vec<f32>) {
        b.resize(at.2, 0.0); let bytes = unsafe { std::slice::from_raw_parts_mut(b.as_mut_ptr() as *mut u8, at.2 * 4) }; let (mut n, start) = (0, at.1 * 4);
        while n < bytes.len() { let k = self.file.seek_read(&mut bytes[n..], start + n as u64).expect("commands"); assert!(k > 0, "the recording is cut off"); n += k; }
    }
}
fn number(list: &mut Vec<String>, known: &mut HashMap<String, usize>, names: Vec<String>) -> Vec<usize> {
    names.into_iter().map(|s| *known.entry(s).or_insert_with_key(|s| { list.push(s.clone()); list.len() - 1 })).collect()
}

pub struct Scene { pub frames: usize, times: Vec<(usize, u64, usize)>, tapes: Vec<Tape>, strings: Vec<String>, pictures: Vec<Picture>, cached: Mutex<Vec<usize>>, clock: AtomicU64, fonts: Vec<Data> }
struct Picture { file: String, decoded: Mutex<Option<Image>>, used: AtomicU64 }

// Immutable after loading, apart from the locked pictures. Skia paths and raster images are safe to read from several threads.
unsafe impl Sync for Tape {}
unsafe impl Sync for Scene {}
unsafe impl Send for Scene {}
static SCENE: OnceLock<Scene> = OnceLock::new();
/// Decoded pictures kept in memory, about 1 MB each.
const KEEP: usize = 300;

impl Scene {
    pub fn load(dir: &str, project: &str, repeats: Option<&str>, parts: Option<(&str, &str)>) -> &'static Scene {
        let read = |f: &str| std::fs::read(format!("{dir}/{f}")).unwrap_or_else(|e| panic!("{dir}/{f}: {e}"));
        let scene: Index = serde_json::from_slice(&read("scene.json")).expect("scene.json"); assert!(!scene.index.is_empty(), "nothing to render");
        let (mut strings, mut images, mut fonts) = (Vec::new(), Vec::new(), Vec::new()); let mut known: [HashMap<String, usize>; 3] = Default::default();
        let (mut tapes, mut hashed) = (Vec::new(), Vec::new());
        for w in 0..scene.workers {
            let t: Tables = serde_json::from_slice(&read(&format!("w{w}.json"))).expect("tables"); let file = std::fs::File::open(format!("{dir}/w{w}.f32")).expect("commands");
            hashed.push(t.paths.iter().map(|v| { let mut q = Hash::new(); q.floats(v); q.end() }).collect::<Vec<_>>());
            tapes.push(Tape { file, strings: number(&mut strings, &mut known[0], t.strings), images: number(&mut images, &mut known[1], t.images), fonts: number(&mut fonts, &mut known[2], t.fonts), paths: t.paths.iter().map(|v| path(v)).collect() });
        }
        // pictures of videos and fonts of this program are in the recording
        // video pictures live in the shared cache named by video_root.txt; older recordings keep them under video/ in the recording
        let vroot = std::fs::read_to_string(format!("{dir}/video_root.txt")).ok().map(|s| s.trim().to_owned()).filter(|s| !s.is_empty());
        let place = |p: &String| {
            if let Some(v) = p.strip_prefix('@') {
                if let Some(rest) = v.strip_prefix("video/") {
                    if let Some(vr) = &vroot { return format!("{vr}/{rest}"); }
                }
                format!("{dir}/{v}")
            } else { format!("{project}/{p}") }
        };
        let files: Vec<String> = images.iter().map(place).collect(); let font_files: Vec<String> = fonts.iter().map(place).collect();
        // A frame with the same commands as the one before it is drawn and encoded once. engine/repeat.blood puts the repeats back.
        let mut times = scene.index;
        if let Some(file) = repeats {
            let (s, i, f): (Vec<_>, _, _) = (strings.iter().map(|s| Hash::of(s.as_bytes())).collect(), parts::files(&files), parts::files(&font_files));
            let names: Vec<Names> = tapes.iter().zip(hashed).map(|(t, paths)| Names { strings: t.strings.iter().map(|k| s[*k]).collect(), images: t.images.iter().map(|k| i[*k]).collect(), fonts: t.fonts.iter().map(|k| f[*k]).collect(), paths }).collect();
            let mut runs: Vec<((usize, u64, usize), usize)> = Vec::new(); for t in times { match runs.last_mut() { Some(r) if r.0 == t => r.1 += 1, _ => runs.push((t, 1)) } }
            let next = AtomicU64::new(0); let mut hashes = vec![0u128; runs.len()];
            std::thread::scope(|sc| {
                let threads: Vec<_> = (0..8).map(|_| sc.spawn(|| { let (mut b, mut out) = (Vec::new(), Vec::new()); loop { let k = next.fetch_add(1, Relaxed) as usize; if k >= runs.len() { return out; } let t = runs[k].0; tapes[t.0].read(t, &mut b); out.push((k, names[t.0].frame(&b[..b.len() - 1]))); } })).collect();
                for t in threads { for (k, h) in t.join().unwrap() { hashes[k] = h; } }
            });
            // for finding out why a part was not reused: "frames hash" of every run, and nothing is rendered
            if let Ok(f) = std::env::var("BF_HASHES") { std::fs::write(f, runs.iter().zip(&hashes).map(|(r, h)| format!("{} {h:032x}\n", r.1)).collect::<String>()).unwrap(); std::process::exit(0); }
            let mut counts = Vec::<usize>::new(); let mut distinct = Vec::new(); times = Vec::new();
            for (r, h) in runs.iter().zip(&hashes) { if distinct.last() == Some(h) { *counts.last_mut().unwrap() += r.1; } else { distinct.push(*h); times.push(r.0); counts.push(r.1); } }
            std::fs::write(file, counts.iter().map(|c| format!("{c}\n")).collect::<String>()).unwrap_or_else(|e| panic!("{file}: {e}"));
            if let Some((cache, settings)) = parts {
                let mut k = Hash::new(); k.add(&std::fs::read(std::env::current_exe().unwrap()).unwrap()); k.add(settings.as_bytes());
                let out = std::path::Path::new(file).parent().unwrap().to_str().unwrap();
                times = parts::plan(&distinct, k.end(), cache, out).into_iter().map(|i| times[i]).collect();
            }
        }
        let pictures = files.into_iter().map(|file| Picture { file, decoded: Mutex::new(None), used: AtomicU64::new(0) }).collect();
        let fonts = font_files.iter().map(|f| Data::new_copy(&std::fs::read(f).unwrap_or_else(|e| panic!("{f}: {e}")))).collect();
        SCENE.set(Scene { frames: times.len(), times, tapes, strings, pictures, cached: Mutex::new(Vec::new()), clock: AtomicU64::new(1), fonts }).ok();
        SCENE.get().unwrap()
    }

    fn picture(&self, id: usize) -> Image {
        let p = &self.pictures[id]; let now = self.clock.fetch_add(1, Relaxed); p.used.store(now, Relaxed);
        let mut slot = p.decoded.lock().unwrap(); if let Some(i) = &*slot { return i.clone(); }
        let i = decode(&p.file); *slot = Some(i.clone()); drop(slot);
        // Evict using only the list of cached ids (at most KEEP entries), never scanning every picture of the film.
        let mut cached = self.cached.lock().unwrap();
        if !cached.contains(&id) { cached.push(id); }
        if cached.len() > KEEP {
            let mut held: Vec<(u64, usize)> = cached.iter().map(|pid| (self.pictures[*pid].used.load(Relaxed), *pid)).collect();
            held.sort_by_key(|h| h.0);
            let drop_n = held.len() - KEEP + 50;
            let mut keep_ids = Vec::with_capacity(KEEP);
            let mut evicted = 0;
            for (_, pid) in held {
                if evicted < drop_n && self.pictures[pid].decoded.try_lock().map_or(false, |mut d| { *d = None; true }) { evicted += 1; } else { keep_ids.push(pid); }
            }
            *cached = keep_ids;
        }
        drop(cached);
        i
    }
}

fn decode(file: &str) -> Image {
    let data = Data::new_copy(&std::fs::read(file).unwrap_or_else(|e| panic!("{file}: {e}")));
    Image::from_encoded(data).and_then(|i| i.make_raster_image(None, None)).unwrap_or_else(|| panic!("cannot decode {file}"))
}

fn path(v: &[f32]) -> Path {
    let mut b = PathBuilder::new(); let mut i = 0;
    while i < v.len() {
        let a = &v[i + 1..];
        i += 1 + match v[i] as i32 {
            0 => { b.move_to((a[0], a[1])); 2 }
            1 => { b.line_to((a[0], a[1])); 2 }
            2 => { b.cubic_to((a[0], a[1]), (a[2], a[3]), (a[4], a[5])); 6 }
            3 => { b.close(); 0 }
            4 => { b.add_rect(Rect::from_xywh(a[0], a[1], a[2], a[3]), None, None); 4 }
            5 => { b.add_rrect(RRect::new_rect_xy(Rect::from_xywh(a[0], a[1], a[2], a[3]), a[4], a[4]), None, None); 5 }
            6 => { b.add_circle((a[0], a[1]), a[2], None); 3 }
            x => panic!("path verb {x}"),
        };
    }
    b.detach()
}

fn blob(glyphs: &[u16], at: &[Point], font: &Font) -> Option<TextBlob> {
    let mut b = sk::TextBlobBuilder::new(); let (g, p) = b.alloc_run_pos(font, glyphs.len(), None);
    g.copy_from_slice(glyphs); p.copy_from_slice(&at[..glyphs.len()]); b.make()
}

/// Text, size, weight + 1024 * font, letter spacing, tabular numbers
type TextKey = (usize, u32, u32, u32, bool);
#[derive(Default)]
struct Local { ops: Vec<f32>, fonts: Option<(FontCollection, TypefaceFontProvider)>, weights: Vec<u32>, text: HashMap<TextKey, (Vec<(TextBlob, Point)>, f32)> }
thread_local! { static LOCAL: RefCell<Local> = RefCell::default(); }

impl Local {
    /// Shaped text with its kerning, as glyph runs relative to the start of the baseline, and its width.
    fn text(&mut self, s: &Scene, id: usize, size: f32, weight: u32, spacing: f32, tabular: bool) -> &(Vec<(TextBlob, Point)>, f32) {
        let key = (id, size.to_bits(), weight, spacing.to_bits(), tabular);
        if !self.text.contains_key(&key) {
            if !self.weights.contains(&weight) {
                let mut provider = self.fonts.take().map(|f| f.1).unwrap_or_default();
                let base = FontMgr::new().new_from_data(s.fonts[weight as usize / 1024].clone(), None).expect("font");
                let axis = [Coordinate { axis: sk::FourByteTag::from_chars('w', 'g', 'h', 't'), value: (weight % 1024) as f32 }];
                let face = base.clone_with_arguments(&FontArguments::new().set_variation_design_position(VariationPosition { coordinates: &axis })).expect("weight");
                provider.register_typeface(face, Some(format!("w{weight}").as_str())); self.weights.push(weight);
                let mut c = FontCollection::new(); c.set_default_font_manager(Some(provider.clone().into()), None); self.fonts = Some((c, provider));
            }
            let mut st = TextStyle::new(); st.set_font_families(&[format!("w{weight}")]).set_font_size(size).set_letter_spacing(spacing);
            if tabular { st.add_font_feature("tnum", 1); }
            let mut b = ParagraphBuilder::new(&ParagraphStyle::new(), &self.fonts.as_ref().unwrap().0);
            b.push_style(&st); b.add_text(&s.strings[id]); let mut p = b.build(); p.layout(1e6);
            let (w, mut runs) = (p.max_intrinsic_width(), Vec::new());
            p.visit(|_, info| if let Some(v) = info {
                let mut f: Font = v.font().clone(); f.set_subpixel(true).set_hinting(sk::FontHinting::None).set_edging(sk::font::Edging::AntiAlias);
                // Chrome thickens the letters of a font that has no bold
                let t = f.typeface(); let fixed = t.variation_design_parameters().map_or(true, |v| v.is_empty());
                if weight % 1024 >= 600 && fixed && *t.font_style().weight() < 600 { f.set_embolden(true); }
                if let Some(blob) = blob(v.glyphs(), v.positions(), &f) { runs.push((blob, Point::new(v.origin().x, 0.0))); }
            });
            // Animated font-size or letter-spacing adds entries every frame; bound the cache per thread.
            if self.text.len() >= 16384 { self.text.clear(); }
            self.text.insert(key, (runs, w));
        }
        &self.text[&key]
    }
}

/// A gradient that colours the next fill, stroke or text, and the matrix from its coordinates to the frame.
struct Ops<'a>(&'a [f32], usize, Option<(Vec<f32>, Matrix)>);
impl Ops<'_> {
    fn n(&mut self) -> f32 { self.1 += 1; self.0[self.1 - 1] }
    fn i(&mut self) -> i32 { self.n() as i32 }
    fn take(&mut self, n: usize) -> &[f32] { self.1 += n; &self.0[self.1 - n..self.1] }
    fn matrix(&mut self) -> Matrix { let m = self.take(6); Matrix::new_all(m[0], m[2], m[4], m[1], m[3], m[5], 0.0, 0.0, 1.0) }
    /// The paint of a command that is drawn with matrix `m`.
    fn paint(&mut self, m: &Matrix) -> Paint {
        let c = self.take(4); let mut p = Paint::new(Color4f::new(c[0], c[1], c[2], c[3]), None); p.set_anti_alias(true);
        if let Some((g, at)) = self.2.take() { match m.invert().and_then(|back| shader(&g, &Matrix::concat(&back, &at))) { Some(s) => { p.set_shader(s).set_dither(true); } None => { p.set_alpha_f(0.0); } } }
        p
    }
    fn blur(&mut self, p: &mut Paint) { let s = self.n(); if s > 0.0 { p.set_mask_filter(MaskFilter::blur(BlurStyle::Normal, s, false)); } }
    fn path(&mut self, s: &Tape) -> Path { let id = self.i(); if id >= 0 { s.paths[id as usize].clone() } else { let n = self.i() as usize; path(self.take(n)) } }
}

/// Kind, repeat, premultiplied, six numbers, then place and colour of each stop.
fn shader(g: &[f32], m: &Matrix) -> Option<Shader> {
    let (at, colors): (Vec<f32>, Vec<Color4f>) = g[9..].chunks(5).map(|s| (s[0], Color4f::new(s[1], s[2], s[3], s[4]))).unzip();
    let mode = if g[1] == 1.0 { TileMode::Repeat } else { TileMode::Clamp }; let how = gradient::Interpolation::from_flags(g[2] as u32); let v = &g[3..9];
    let of = gradient::Gradient::new(gradient::Colors::new(&colors, Some(&at), mode, None), how);
    match g[0] as i32 {
        0 => gradient::shaders::linear_gradient(((v[0], v[1]), (v[2], v[3])), &of, m),
        1 if v[0] == v[3] && v[1] == v[4] && v[2] == 0.0 => gradient::shaders::radial_gradient(((v[0], v[1]), v[5]), &of, m),
        1 => gradient::shaders::two_point_conical_gradient(((v[0], v[1]), v[2]), ((v[3], v[4]), v[5]), &of, m),
        _ => gradient::shaders::sweep_gradient((0.0, 0.0), (v[0] * 360.0, v[1] * 360.0), &of, m),
    }
}

fn with(c: &Canvas, m: &Matrix, f: impl FnOnce()) { c.save(); c.concat(m); f(); c.restore(); }

pub fn draw(c: &Canvas, frame: usize) {
    let s = SCENE.get().expect("scene"); let frame = frame.min(s.frames - 1);
    LOCAL.with_borrow_mut(|local| {
    let mut ops = std::mem::take(&mut local.ops); let tape = &s.tapes[s.times[frame].0]; tape.read(s.times[frame], &mut ops); let mut o = Ops(&ops, 0, None); let base = c.save_count();
    loop {
        match o.i() {
            0 => break,
            1 => { let eo = o.i() == 1; let m = o.matrix(); let mut p = o.paint(&m); o.blur(&mut p); let mut q = o.path(tape); if eo { q = q.with_fill_type(PathFillType::EvenOdd); } with(c, &m, || { c.draw_path(&q, &p); }); }
            2 => {
                let (w, cap, join, nd) = (o.n(), o.i(), o.i(), o.i() as usize); let dash = o.take(nd).to_vec(); let m = o.matrix(); let mut p = o.paint(&m); o.blur(&mut p); let q = o.path(tape);
                p.set_style(PaintStyle::Stroke).set_stroke_width(w).set_stroke_miter(10.0);
                p.set_stroke_cap([PaintCap::Butt, PaintCap::Round, PaintCap::Square][cap as usize]).set_stroke_join([PaintJoin::Miter, PaintJoin::Round, PaintJoin::Bevel][join as usize]);
                if nd > 0 { p.set_path_effect(PathEffect::dash(&dash, 0.0)); }
                with(c, &m, || { c.draw_path(&q, &p); });
            }
            3 => {
                let (id, x, y, align, size, weight, ls, tn) = (tape.strings[o.i() as usize], o.n(), o.n(), o.i(), o.n(), o.i() as u32, o.n(), o.i() == 1);
                let weight = weight % 1024 + 1024 * tape.fonts[weight as usize / 1024] as u32; let m = o.matrix(); let mut p = o.paint(&m); let lw = o.n(); o.blur(&mut p);
                if lw > 0.0 { p.set_style(PaintStyle::Stroke).set_stroke_width(lw).set_stroke_join(PaintJoin::Round); }
                let (runs, w) = local.text(s, id, size, weight, ls, tn); let x = x - [0.0, w / 2.0, *w][align as usize] - ls / 2.0; // Skia puts half of the letter spacing before the first glyph, Chrome puts all of it after
                with(c, &m, || for (b, at) in runs { c.draw_text_blob(b, (x + at.x, y), &p); });
            }
            4 => {
                let im = &s.picture(tape.images[o.i() as usize]); let r = o.take(9).to_vec(); let m = o.matrix(); let dst = Rect::from_xywh(r[4], r[5], r[6], r[7]);
                let src = if r[2] > 0.0 { Rect::from_xywh(r[0], r[1], r[2], r[3]) } else { Rect::from_iwh(im.width(), im.height()) };
                let mut p = Paint::default(); p.set_alpha_f(r[8]);
                let sampling = if dst.width() > src.width() { SamplingOptions::from(sk::CubicResampler::mitchell()) } else { SamplingOptions::new(sk::FilterMode::Linear, sk::MipmapMode::Linear) };
                with(c, &m, || { c.draw_image_rect_with_sampling_options(im, Some((&src, SrcRectConstraint::Strict)), dst, sampling, &p); });
            }
            5 => { c.save(); }
            6 => { c.restore(); }
            7 => {
                let (eo, inverse) = (o.i() == 1, o.i() == 1); let m = o.matrix(); let mut q = o.path(tape); if eo { q = q.with_fill_type(PathFillType::EvenOdd); }
                q = q.with_transform(&m); c.clip_path(&q, if inverse { ClipOp::Difference } else { ClipOp::Intersect }, true);
            }
            9 => { let head = o.take(3).to_vec(); let m = o.matrix(); let mut g = head; g.extend_from_slice(o.take(6)); let n = o.i() as usize; g.extend_from_slice(o.take(5 * n)); o.2 = Some((g, m)); }
            8 => { let a = o.n(); c.save_layer_alpha_f(None, a); }
            x => panic!("op {x} at {} in frame {frame}", o.1),
        }
    }
    c.restore_to_count(base); local.ops = ops;
    });
}
