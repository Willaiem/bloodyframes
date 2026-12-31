//! Cuts finished fframes segment MP4s directly into cached part `.h264` files in `$W/new`.
//! Replaces writing `unique.mp4`, re-reading it through an external ffmpeg (`h264_mp4toannexb`) pipe and `parts.exe`.
//! Uses the same `av_bsf` filter (`h264_mp4toannexb`) and the same NAL cutting rules as `engine/parts.blood`.
use fframes::ffmpeg_sys_fframes::*;
use std::ffi::CString;
use std::path::{Path, PathBuf};
use std::ptr::null_mut;
use std::sync::OnceLock;

struct Job { new_txt: PathBuf, out_dir: PathBuf }
static JOB: OnceLock<Job> = OnceLock::new();

pub fn install(wdir: &Path) -> &'static PathBuf {
    JOB.set(Job { new_txt: wdir.join("new.txt"), out_dir: wdir.join("new") }).ok();
    if fframes_skia_renderer::render::PARTS_HOOK.set(cut_segments).is_err() {
        panic!("PARTS_HOOK already set");
    }
    // Segment MP4s go next to the other working files (D:, removed with $W), not into %TEMP% on C:.
    let seg_dir = wdir.join("ffseg");
    Box::leak(Box::new(seg_dir))
}

struct Part { name: String, keep: u64, rendered: u64 }

struct Cutter { parts: Vec<Part>, at: usize, picture: u64, cur: Vec<u8>, dir: PathBuf }

impl Cutter {
    /// One NAL unit without its start code. Mirrors `engine/parts.blood` `unit`.
    fn nal(&mut self, nal: &[u8]) -> Result<(), String> {
        if nal.is_empty() { return Ok(()); }
        let kind = nal[0] & 31;
        if kind == 12 { return Ok(()); } // filler
        if self.at >= self.parts.len() { return Err("more pictures than planned".into()); }
        let keep = self.parts[self.at].keep;
        if (kind == 1 || kind == 5) && self.picture == 0 && kind != 5 {
            return Err("a part does not start with a key picture".into());
        }
        if self.picture < keep {
            self.cur.extend_from_slice(&[0, 0, 0, 1]);
            self.cur.extend_from_slice(nal);
        }
        if kind == 1 || kind == 5 {
            self.picture += 1;
            if self.picture == self.parts[self.at].rendered {
                let name = &self.parts[self.at].name;
                let tmp = self.dir.join(format!("{name}.tmp"));
                let dst = self.dir.join(format!("{name}.h264"));
                std::fs::write(&tmp, &self.cur).map_err(|e| format!("write {}: {e}", tmp.display()))?;
                std::fs::rename(&tmp, &dst).map_err(|e| format!("rename {}: {e}", dst.display()))?;
                self.cur.clear();
                self.picture = 0;
                self.at += 1;
            }
        }
        Ok(())
    }

    /// Whole Annex B NAL units in one chunk of filter output.
    fn annexb(&mut self, b: &[u8]) -> Result<(), String> {
        let mut at = next_start(b, 0);
        while at < b.len() {
            let next = next_start(b, at + 3);
            let mut end = next;
            while end > at + 3 && b[end - 1] == 0 { end -= 1; }
            if end > at + 3 { self.nal(&b[at + 3..end])?; }
            if next == b.len() { break; }
            at = next;
        }
        Ok(())
    }
}

fn next_start(b: &[u8], from: usize) -> usize {
    let mut i = from;
    while i + 2 < b.len() {
        if b[i] != 0 { i += 1; continue; }
        if b[i + 1] == 0 && b[i + 2] == 1 { return i; }
        i += 1;
    }
    b.len()
}

struct Fmt(*mut AVFormatContext);
impl Drop for Fmt {
    fn drop(&mut self) { unsafe { avformat_close_input(&mut self.0); } }
}
struct Bsf(*mut AVBSFContext);
impl Drop for Bsf {
    fn drop(&mut self) { unsafe { av_bsf_free(&mut self.0); } }
}
struct Pkt(*mut AVPacket);
impl Drop for Pkt {
    fn drop(&mut self) { unsafe { av_packet_free(&mut self.0); } }
}

unsafe fn drain_bsf(bsf: *mut AVBSFContext, opkt: *mut AVPacket, out: &mut Vec<u8>) -> Result<(), String> {
    unsafe {
        while av_bsf_receive_packet(bsf, opkt) >= 0 {
            let n = (*opkt).size.max(0) as usize;
            let p = (*opkt).data;
            if !p.is_null() && n > 0 { out.extend_from_slice(std::slice::from_raw_parts(p, n)); }
            av_packet_unref(opkt);
        }
        Ok(())
    }
}

/// Converts one segment MP4 to Annex B H.264 bytes (same filter as `ffmpeg -bsf:v h264_mp4toannexb`).
unsafe fn file_annexb(path: &Path) -> Result<Vec<u8>, String> {
    unsafe {
        let cpath = CString::new(path.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
        let mut raw_fmt: *mut AVFormatContext = null_mut();
        if avformat_open_input(&mut raw_fmt, cpath.as_ptr(), null_mut(), null_mut()) < 0 {
            return Err(format!("cannot open segment {}", path.display()));
        }
        let fmt = Fmt(raw_fmt);
        // MP4 stream parameters come from the stsd atom: only run find_stream_info if missing (it decodes frames to probe).
        let mut vidx: i32 = -1;
        for i in 0..(*fmt.0).nb_streams as usize {
            let s = *(*fmt.0).streams.add(i);
            if (*(*s).codecpar).codec_type == AVMediaType::AVMEDIA_TYPE_VIDEO { vidx = i as i32; break; }
        }
        if vidx < 0 { return Err(format!("no video stream in segment {}", path.display())); }
        let st = *(*fmt.0).streams.add(vidx as usize);
        if (*(*st).codecpar).extradata_size == 0 || (*(*st).codecpar).width <= 0 {
            if avformat_find_stream_info(fmt.0, null_mut()) < 0 {
                return Err(format!("cannot read stream info of {}", path.display()));
            }
        }

        let mut raw_bsf: *mut AVBSFContext = null_mut();
        let filter = av_bsf_get_by_name(b"h264_mp4toannexb\0".as_ptr() as *const _);
        if filter.is_null() { return Err("h264_mp4toannexb filter not found".into()); }
        if av_bsf_alloc(filter, &mut raw_bsf) < 0 || raw_bsf.is_null() {
            return Err("av_bsf_alloc failed".into());
        }
        let bsf = Bsf(raw_bsf);
        if avcodec_parameters_copy((*bsf.0).par_in, (*st).codecpar) < 0 {
            return Err("avcodec_parameters_copy failed".into());
        }
        (*bsf.0).time_base_in = (*st).time_base;
        if av_bsf_init(bsf.0) < 0 { return Err("av_bsf_init failed".into()); }

        let pkt = Pkt(av_packet_alloc());
        let opkt = Pkt(av_packet_alloc());
        if pkt.0.is_null() || opkt.0.is_null() { return Err("av_packet_alloc failed".into()); }

        let mut out = Vec::with_capacity(16 << 20);
        while av_read_frame(fmt.0, pkt.0) >= 0 {
            if (*pkt.0).stream_index == vidx {
                let sr = av_bsf_send_packet(bsf.0, pkt.0);
                av_packet_unref(pkt.0);
                if sr < 0 { return Err(format!("av_bsf_send_packet failed ({sr})")); }
                drain_bsf(bsf.0, opkt.0, &mut out)?;
            } else {
                av_packet_unref(pkt.0);
            }
        }
        av_bsf_send_packet(bsf.0, null_mut());
        drain_bsf(bsf.0, opkt.0, &mut out)?;
        Ok(out)
    }
}

fn cut_segments(files: &[PathBuf]) -> bool {
    match cut_segments_inner(files) {
        Ok(()) => true,
        Err(e) => { eprintln!("parts cut error: {e}"); false }
    }
}

fn cut_segments_inner(files: &[PathBuf]) -> Result<(), String> {
    let job = JOB.get().expect("partcut job installed");
    let text = std::fs::read_to_string(&job.new_txt).map_err(|e| format!("read {}: {e}", job.new_txt.display()))?;
    let mut parts = Vec::new();
    for line in text.lines() {
        let w: Vec<&str> = line.split(' ').collect();
        if w.len() == 3 {
            let keep = w[1].parse::<u64>().map_err(|e| e.to_string())?;
            let rendered = w[2].parse::<u64>().map_err(|e| e.to_string())?;
            parts.push(Part { name: w[0].to_owned(), keep, rendered });
        }
    }
    std::fs::create_dir_all(&job.out_dir).map_err(|e| e.to_string())?;
    let mut cut = Cutter { parts, at: 0, picture: 0, cur: Vec::with_capacity(4 << 20), dir: job.out_dir.clone() };
    let t0 = std::time::Instant::now();

    // Demux + bsf conversion in parallel on bounded waves of segments; cutting in exact segment order on one thread.
    const WAVE: usize = 32;
    const THREADS: usize = 8;
    for wave in files.chunks(WAVE) {
        let chunk_sz = wave.len().div_ceil(THREADS).max(1);
        let results: Vec<Result<Vec<u8>, String>> = std::thread::scope(|sc| -> Result<_, String> {
            let mut handles = Vec::new();
            for part in wave.chunks(chunk_sz) {
                handles.push(sc.spawn(move || part.iter().map(|p| unsafe { file_annexb(p) }).collect::<Vec<_>>()));
            }
            let mut all = Vec::with_capacity(wave.len());
            for h in handles {
                all.extend(h.join().map_err(|_| "segment reader thread panicked".to_owned())?);
            }
            Ok(all)
        })?;
        for r in results { cut.annexb(&r?)?; }
    }

    if cut.at != cut.parts.len() {
        return Err(format!("{} parts in the stream, {} expected", cut.at, cut.parts.len()));
    }
    if cut.picture != 0 { return Err(format!("{} trailing pictures after last part", cut.picture)); }
    println!("parts: cut {} parts from {} segments in {:.1}s", cut.parts.len(), files.len(), t0.elapsed().as_secs_f32());
    Ok(())
}
