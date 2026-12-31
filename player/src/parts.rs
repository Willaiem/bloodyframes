//! Cuts the film into parts and finds the ones that an earlier render already encoded.
//! A part is named by a hash of everything that is drawn in it, so any change in the film, the font, a picture, the player or the encoder settings gives it a new name.
use std::{collections::HashSet, hash::{DefaultHasher, Hasher}, path::Path};

/// The encoder starts a new group of pictures, which needs nothing from the pictures before it, every GROUP pictures.
const GROUP: usize = 24;
/// Shortest and longest part, in pictures. Between them a part ends at a multiple of GROUP whose last picture's hash is a multiple of CUT.
/// The place depends only on what is drawn, so the cuts after an edit fall on the same pictures as before, also when the film got longer.
/// Ending on a multiple of GROUP puts the next part on a key picture (the GOP is GROUP), so no filler frames are rendered; CUT is
/// scaled to the GROUP-spaced candidates to keep parts about as short as uncapped cuts would be.
const SHORT: usize = 96; const LONG: usize = 960; const CUT: u128 = 12;

pub struct Hash(DefaultHasher, DefaultHasher);
impl Hash {
    pub fn new() -> Hash { let (a, mut b) = (DefaultHasher::new(), DefaultHasher::new()); b.write_u8(1); Hash(a, b) }
    pub fn add(&mut self, b: &[u8]) { self.0.write(b); self.1.write(b); }
    /// Small values count to about a millionth. When an edit moves a scene in time, rounding changes their last digits, but nothing on the screen.
    pub fn floats(&mut self, v: &[f32]) {
        for v in v.chunks(256) { let mut b = [0u8; 1024]; for (x, o) in v.iter().zip(b.chunks_mut(4)) { o.copy_from_slice(&if x.abs() < 32.0 { (x * 1048576.0).round() as i32 } else { x.to_bits() as i32 }.to_le_bytes()); } self.add(&b[..v.len() * 4]); }
    }
    pub fn end(&self) -> u128 { (self.0.finish() as u128) << 64 | self.1.finish() as u128 }
    pub fn of(b: &[u8]) -> u128 { let mut h = Hash::new(); h.add(b); h.end() }
}

/// Hashes of what the numbers in the commands stand for. The numbers themselves move when a text or picture is added.
pub struct Names { pub strings: Vec<u128>, pub images: Vec<u128>, pub fonts: Vec<u128>, pub paths: Vec<u128> }
impl Names {
    /// Hash of the commands of one frame, in the format that `player::draw` reads.
    /// A path counts by its content: the engine writes it out the first time it meets it, and as a number later.
    pub fn frame(&self, v: &[f32]) -> u128 {
        let mut h = Hash::new(); let mut i = 0;
        while i < v.len() {
            let head = match v[i] as i32 { 1 => 13, 2 => 16 + v[i + 4] as usize, 3 => 1, 4 => 1, 5 | 6 => 1, 7 => 9, 8 => 2, 9 => 17 + 5 * v[i + 16] as usize, x => panic!("op {x} at {i}") };
            h.floats(&v[i..i + head]);
            i += head + match v[i] as i32 {
                1 | 2 | 7 => { let p = &v[i + head..]; if p[0] >= 0.0 { h.add(&self.paths[p[0] as usize].to_le_bytes()); 1 } else { let n = 2 + p[1] as usize; let mut q = Hash::new(); q.floats(&p[2..n]); h.add(&q.end().to_le_bytes()); n } }
                3 => { h.add(&self.strings[v[i + 1] as usize].to_le_bytes()); h.floats(&v[i + 2..i + 6]); let w = v[i + 6]; h.add(&self.fonts[w as usize / 1024].to_le_bytes()); h.floats(&[w % 1024.0]); h.floats(&v[i + 7..i + 21]); 20 }
                4 => { h.add(&self.images[v[i + 1] as usize].to_le_bytes()); h.floats(&v[i + 2..i + 17]); 16 }
                _ => 0,
            };
        }
        h.end()
    }
}

/// Hashes of files, read by a few threads.
pub fn files(names: &[String]) -> Vec<u128> {
    let mut out = vec![0; names.len()]; let size = names.len().div_ceil(4).max(1);
    std::thread::scope(|s| for (n, o) in names.chunks(size).zip(out.chunks_mut(size)) {
        s.spawn(move || for (f, h) in n.iter().zip(o) { *h = Hash::of(&std::fs::read(f).unwrap_or_else(|e| panic!("{f}: {e}"))); });
    });
    out
}

/// Takes the hashes of the film's distinct pictures and returns the pictures to render.
/// Writes `<out>/parts.txt`, the names of all parts in film order, and `<out>/new.txt`, "name pictures rendered" for every part that is not in `cache`.
/// Every part but the last has a whole number of groups of GROUP pictures, so it ends on a group boundary with nothing extra rendered.
pub fn plan(hashes: &[u128], settings: u128, cache: &str, out: &str) -> Vec<usize> {
    let (mut all, mut new, mut pictures, mut seen, mut start) = (String::new(), String::new(), Vec::new(), HashSet::new(), 0);
    let (mut count, mut reused) = (0, 0);
    for i in 0..hashes.len() {
        let end = i + 1; let n = end - start;
        if end != hashes.len() && (end % GROUP != 0 || !(n >= LONG || n >= SHORT && hashes[i] % CUT == 0)) { continue }
        let mut h = Hash::new(); h.add(&settings.to_le_bytes()); for p in &hashes[start..end] { h.add(&p.to_le_bytes()); }
        let name = format!("{:032x}", h.end()); all += &format!("{name}\n"); count += 1;
        if Path::new(&format!("{cache}/{name}.h264")).exists() { reused += n; }
        else if seen.insert(name.clone()) {
            new += &format!("{name} {n} {n}\n");
            pictures.extend(start..end);
        }
        start = end;
    }
    for (f, s) in [("parts.txt", all), ("new.txt", new)] { std::fs::write(format!("{out}/{f}"), s).unwrap_or_else(|e| panic!("{out}/{f}: {e}")); }
    println!("PARTS {count}, {reused} of {} pictures reused, {} to render", hashes.len(), pictures.len());
    pictures
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parts_have_no_filler_and_align_to_groups() {
        let dir = std::env::temp_dir().join(format!("bf-parts-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let cache = dir.join("cache"); let out = dir.join("out");
        std::fs::create_dir_all(&cache).unwrap(); std::fs::create_dir_all(&out).unwrap();
        let cache_s = cache.to_str().unwrap().to_owned(); let out_s = out.to_str().unwrap().to_owned();

        for total in [10usize, 24, 2400, 2503, 12000] {
            for f in std::fs::read_dir(&cache).unwrap() { std::fs::remove_file(f.unwrap().path()).unwrap(); }
            let hashes: Vec<u128> = (0..total as u128).map(|i| i.wrapping_mul(0x9e3779b97f4a7c15)).collect();
            let pictures = plan(&hashes, 7, &cache_s, &out_s);
            assert_eq!(pictures, (0..total).collect::<Vec<_>>(), "filler or missing pictures for total {total}");

            let parts: Vec<String> = std::fs::read_to_string(format!("{out_s}/parts.txt")).unwrap().lines().map(str::to_owned).collect();
            let read_new = |dir: &str| std::fs::read_to_string(format!("{dir}/new.txt")).unwrap().lines().map(|l| l.split(' ').skip(1).map(|w| w.parse::<usize>().unwrap()).collect::<Vec<_>>()).collect::<Vec<_>>();
            let new = read_new(&out_s);
            assert_eq!(parts.len(), new.len());
            assert_eq!(new.iter().map(|p| p[0]).sum::<usize>(), total);
            for p in &new { assert_eq!(p.len(), 2); assert_eq!(p[0], p[1], "keep differs from rendered"); }
            for p in &new[..new.len().saturating_sub(1)] { assert_eq!(p[0] % GROUP, 0, "non-final part not on a group boundary"); }

            // Second run with half the parts cached: only uncached parts are rendered, still with no filler.
            for name in parts.iter().take(parts.len() / 2) { std::fs::write(format!("{cache_s}/{name}.h264"), b"x").unwrap(); }
            let pictures2 = plan(&hashes, 7, &cache_s, &out_s);
            let new2 = read_new(&out_s);
            assert_eq!(pictures2.len(), new2.iter().map(|p| p[1]).sum::<usize>());
            for p in &new2 { assert_eq!(p[0], p[1]); }
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}
