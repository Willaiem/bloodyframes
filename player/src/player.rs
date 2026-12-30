//! Asks the Blood engine for the drawing commands of a frame and draws them onto the Skia canvas of the GPU.
use fframes_skia_renderer::skia_safe::{
    self as sk, BlurStyle, Canvas, ClipOp, Color4f, Data, Font, FontArguments, FontMgr, Image, MaskFilter, Matrix, Paint,
    PaintCap, PaintJoin, PaintStyle, Path, PathBuilder, PathEffect, PathFillType, Point, RRect, Rect, SamplingOptions, TextBlob,
    canvas::SrcRectConstraint, font_arguments::{VariationPosition, variation_position::Coordinate},
    textlayout::{FontCollection, ParagraphBuilder, ParagraphStyle, TextStyle, TypefaceFontProvider},
};
use std::{cell::RefCell, collections::HashMap, sync::{Mutex, OnceLock, atomic::{AtomicU64, Ordering::Relaxed}}};

use crate::parts::{self, Hash, Names};

/// Texts and pictures by number, written by tools/bake.mjs.
#[derive(serde::Deserialize)]
struct Tables { frames: usize, strings: Vec<String>, images: Vec<String> }

type Open = unsafe extern "C" fn(*const u8, usize) -> u64;
type Paths = unsafe extern "C" fn(u64, *mut f32, usize) -> u64;
type FrameFn = unsafe extern "C" fn(u64, f64, *mut f32, usize) -> u64;
/// The Blood engine, out/bloodyframes.dll (engine/export.blood).
struct Engine { open: Open, paths: Paths, frame: FrameFn, film: Vec<u8>, _lib: libloading::Library }
/// Room for the commands of one frame. A frame of a road film needs about 5 to 15 thousand numbers.
const ROOM: usize = 1 << 20;

impl Engine {
    fn load(dll: &str, film: Vec<u8>) -> Engine {
        unsafe {
            let lib = libloading::Library::new(dll).unwrap_or_else(|e| panic!("{dll}: {e}"));
            Engine { open: *lib.get(b"bf_open\0").unwrap(), paths: *lib.get(b"bf_paths\0").unwrap(), frame: *lib.get(b"bf_frame\0").unwrap(), film, _lib: lib }
        }
    }
    /// Commands of film frame `frame` in `b`; returns their number. One place stays free for the closing 0.
    fn ask(&self, film: u64, frame: usize, b: &mut [f32]) -> usize { let n = unsafe { (self.frame)(film, frame as f64 / 60.0, b.as_mut_ptr(), b.len() - 1) } as usize; assert!(n > 0 && n < b.len(), "the Blood engine failed at frame {frame}"); n }
    /// A film opened by this thread; the handle works only here.
    fn open(&self) -> u64 { let h = unsafe { (self.open)(self.film.as_ptr(), self.film.len()) }; assert!(h != 0, "the Blood engine cannot read film.json"); h }
}

pub struct Scene { pub frames: usize, times: Vec<usize>, engine: Engine, paths: Vec<Path>, strings: Vec<String>, pictures: Vec<Picture>, clock: AtomicU64, font: Data }
struct Picture { file: String, decoded: Mutex<Option<Image>>, used: AtomicU64 }

// Immutable after loading, apart from the locked pictures. Skia paths and raster images are safe to read from several threads.
unsafe impl Sync for Scene {}
unsafe impl Send for Scene {}
static SCENE: OnceLock<Scene> = OnceLock::new();
/// Decoded pictures kept in memory, about 1 MB each.
const KEEP: usize = 300;

impl Scene {
    pub fn load(dir: &str, dll: &str, project: &str, from: f64, to: Option<f64>, repeats: Option<&str>, parts: Option<(&str, &str)>) -> &'static Scene {
        let read = |f: &str| std::fs::read(format!("{dir}/{f}")).unwrap_or_else(|e| panic!("{dir}/{f}: {e}"));
        let t: Tables = serde_json::from_slice(&read("tables.json")).expect("tables.json"); let engine = Engine::load(dll, read("film.json"));
        let h = engine.open(); let mut b = vec![0f32; ROOM]; let n = unsafe { (engine.paths)(h, b.as_mut_ptr(), ROOM) } as usize; assert!(n > 0 && n <= ROOM, "paths: {n}");
        let (mut paths, mut names, mut i) = (Vec::new(), Vec::new(), 0); while i < n { let k = b[i] as usize; let v = &b[i + 1..i + 1 + k]; paths.push(path(v)); let mut q = Hash::new(); q.floats(v); names.push(q.end()); i += 1 + k; }
        let files: Vec<String> = t.images.iter().map(|p| format!("{project}/{p}")).collect();
        let names = parts.map(|_| Names { strings: t.strings.iter().map(|s| Hash::of(s.as_bytes())).collect(), images: parts::files(&files), paths: names });
        let pictures = files.into_iter().map(|file| Picture { file, decoded: Mutex::new(None), used: AtomicU64::new(0) }).collect();
        let font = Data::new_copy(&std::fs::read(format!("{project}/assets/fonts/Overpass.ttf")).expect("font"));
        let first = (from * 60.0).round() as usize; let end = to.map_or(t.frames, |s| ((s * 60.0).round() as usize).min(t.frames)); assert!(end > first, "nothing to render");
        // A frame with the same commands as the one before it is drawn and encoded once. engine/repeat.blood puts the repeats back.
        let mut times: Vec<usize> = (first..end).collect();
        if let Some(file) = repeats {
            let (mut before, mut counts) = (Vec::new(), Vec::<usize>::new()); let mut hashes = Vec::new(); times.clear();
            for f in first..end {
                let n = engine.ask(h, f, &mut b); if b[..n] == before[..] { *counts.last_mut().unwrap() += 1; continue }
                before.clear(); before.extend_from_slice(&b[..n]); times.push(f); counts.push(1);
                if let Some(names) = &names { hashes.push(names.frame(&b[..n])); }
            }
            std::fs::write(file, counts.iter().map(|c| format!("{c}\n")).collect::<String>()).unwrap_or_else(|e| panic!("{file}: {e}"));
            if let Some((cache, settings)) = parts {
                let mut k = Hash::new(); k.add(font.as_bytes()); k.add(&std::fs::read(std::env::current_exe().unwrap()).unwrap()); k.add(settings.as_bytes());
                let out = std::path::Path::new(file).parent().unwrap().to_str().unwrap();
                times = parts::plan(&hashes, k.end(), cache, out).into_iter().map(|i| times[i]).collect();
            }
        }
        SCENE.set(Scene { frames: times.len(), times, engine, paths, strings: t.strings, pictures, clock: AtomicU64::new(1), font }).ok();
        SCENE.get().unwrap()
    }

    fn picture(&self, id: usize) -> Image {
        let p = &self.pictures[id]; let now = self.clock.fetch_add(1, Relaxed); p.used.store(now, Relaxed);
        let mut slot = p.decoded.lock().unwrap(); if let Some(i) = &*slot { return i.clone(); }
        let i = decode(&p.file); *slot = Some(i.clone()); drop(slot);
        let mut held: Vec<_> = self.pictures.iter().filter(|q| q.decoded.try_lock().is_ok_and(|d| d.is_some())).map(|q| (q.used.load(Relaxed), q)).collect();
        if held.len() > KEEP { held.sort_by_key(|h| h.0); for (_, q) in &held[..held.len() - KEEP + 50] { if let Ok(mut d) = q.decoded.try_lock() { *d = None; } } }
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

type TextKey = (usize, u32, u32, u32, bool);
#[derive(Default)]
struct Local { film: u64, ops: Vec<f32>, fonts: Option<(FontCollection, TypefaceFontProvider)>, weights: Vec<u32>, text: HashMap<TextKey, (Vec<(TextBlob, Point)>, f32)> }
thread_local! { static LOCAL: RefCell<Local> = RefCell::default(); }

impl Local {
    /// Shaped text with its kerning, as glyph runs relative to the start of the baseline, and its width.
    fn text(&mut self, s: &Scene, id: usize, size: f32, weight: u32, spacing: f32, tabular: bool) -> &(Vec<(TextBlob, Point)>, f32) {
        let key = (id, size.to_bits(), weight, spacing.to_bits(), tabular);
        if !self.text.contains_key(&key) {
            if !self.weights.contains(&weight) {
                let mut provider = self.fonts.take().map(|f| f.1).unwrap_or_default();
                let base = FontMgr::new().new_from_data(s.font.clone(), None).expect("font");
                let axis = [Coordinate { axis: sk::FourByteTag::from_chars('w', 'g', 'h', 't'), value: weight as f32 }];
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
                if let Some(blob) = blob(v.glyphs(), v.positions(), &f) { runs.push((blob, Point::new(v.origin().x, 0.0))); }
            });
            self.text.insert(key, (runs, w));
        }
        &self.text[&key]
    }
}

struct Ops<'a>(&'a [f32], usize);
impl Ops<'_> {
    fn n(&mut self) -> f32 { self.1 += 1; self.0[self.1 - 1] }
    fn i(&mut self) -> i32 { self.n() as i32 }
    fn take(&mut self, n: usize) -> &[f32] { self.1 += n; &self.0[self.1 - n..self.1] }
    fn matrix(&mut self) -> Matrix { let m = self.take(6); Matrix::new_all(m[0], m[2], m[4], m[1], m[3], m[5], 0.0, 0.0, 1.0) }
    fn paint(&mut self) -> Paint {
        let c = self.take(4); let mut p = Paint::new(Color4f::new(c[0], c[1], c[2], c[3]), None); p.set_anti_alias(true); p
    }
    fn blur(&mut self, p: &mut Paint) { let s = self.n(); if s > 0.0 { p.set_mask_filter(MaskFilter::blur(BlurStyle::Normal, s, false)); } }
    fn path(&mut self, s: &Scene) -> Path { let id = self.i(); if id >= 0 { s.paths[id as usize].clone() } else { let n = self.i() as usize; path(self.take(n)) } }
}

fn with(c: &Canvas, m: &Matrix, f: impl FnOnce()) { c.save(); c.concat(m); f(); c.restore(); }

pub fn draw(c: &Canvas, frame: usize) {
    let s = SCENE.get().expect("scene"); let frame = frame.min(s.frames - 1);
    LOCAL.with_borrow_mut(|local| {
    if local.film == 0 { local.film = s.engine.open(); local.ops = vec![0.0; ROOM]; }
    let n = s.engine.ask(local.film, s.times[frame], &mut local.ops);
    let mut ops = std::mem::take(&mut local.ops); ops[n] = 0.0; let mut o = Ops(&ops[..=n], 0); let base = c.save_count();
    loop {
        match o.i() {
            0 => break,
            1 => { let eo = o.i() == 1; let m = o.matrix(); let mut p = o.paint(); o.blur(&mut p); let mut q = o.path(s); if eo { q = q.with_fill_type(PathFillType::EvenOdd); } with(c, &m, || { c.draw_path(&q, &p); }); }
            2 => {
                let (w, cap, join, nd) = (o.n(), o.i(), o.i(), o.i() as usize); let dash = o.take(nd).to_vec(); let m = o.matrix(); let mut p = o.paint(); o.blur(&mut p); let q = o.path(s);
                p.set_style(PaintStyle::Stroke).set_stroke_width(w).set_stroke_miter(10.0);
                p.set_stroke_cap([PaintCap::Butt, PaintCap::Round, PaintCap::Square][cap as usize]).set_stroke_join([PaintJoin::Miter, PaintJoin::Round, PaintJoin::Bevel][join as usize]);
                if nd > 0 { p.set_path_effect(PathEffect::dash(&dash, 0.0)); }
                with(c, &m, || { c.draw_path(&q, &p); });
            }
            3 => {
                let (id, x, y, align, size, weight, ls, tn) = (o.i() as usize, o.n(), o.n(), o.i(), o.n(), o.i() as u32, o.n(), o.i() == 1);
                let m = o.matrix(); let mut p = o.paint(); let lw = o.n(); o.blur(&mut p);
                if lw > 0.0 { p.set_style(PaintStyle::Stroke).set_stroke_width(lw).set_stroke_join(PaintJoin::Round); }
                let (runs, w) = local.text(s, id, size, weight, ls, tn); let x = x - [0.0, w / 2.0, *w][align as usize] - ls / 2.0; // Skia puts half of the letter spacing before the first glyph, Chrome puts all of it after
                with(c, &m, || for (b, at) in runs { c.draw_text_blob(b, (x + at.x, y), &p); });
            }
            4 => {
                let im = &s.picture(o.i() as usize); let r = o.take(9).to_vec(); let m = o.matrix(); let dst = Rect::from_xywh(r[4], r[5], r[6], r[7]);
                let src = if r[2] > 0.0 { Rect::from_xywh(r[0], r[1], r[2], r[3]) } else { Rect::from_iwh(im.width(), im.height()) };
                let mut p = Paint::default(); p.set_alpha_f(r[8]);
                let sampling = if dst.width() > src.width() { SamplingOptions::from(sk::CubicResampler::mitchell()) } else { SamplingOptions::new(sk::FilterMode::Linear, sk::MipmapMode::Linear) };
                with(c, &m, || { c.draw_image_rect_with_sampling_options(im, Some((&src, SrcRectConstraint::Strict)), dst, sampling, &p); });
            }
            5 => { c.save(); }
            6 => { c.restore(); }
            7 => {
                let (eo, inverse) = (o.i() == 1, o.i() == 1); let m = o.matrix(); let mut q = o.path(s); if eo { q = q.with_fill_type(PathFillType::EvenOdd); }
                q = q.with_transform(&m); c.clip_path(&q, if inverse { ClipOp::Difference } else { ClipOp::Intersect }, true);
            }
            8 => { let a = o.n(); c.save_layer_alpha_f(None, a); }
            x => panic!("op {x} at {} in frame {frame}", o.1),
        }
    }
    c.restore_to_count(base); local.ops = ops;
    });
}
