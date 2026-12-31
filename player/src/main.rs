mod partcut;
mod parts;
mod player;
use fframes::{AudioMap, Duration, EncoderOptions, FFramesContext, Frame, RenderOptions, Shader, ShaderUniforms, Svgr, Video, YuvMatrix, cli, svgr};
use fframes_skia_renderer::{SkiaFFramesRenderer, SkiaPipelineConcurrencyPolicy, SkiaPipelineConfig, render::CANVAS_HOOK, vulkan::SkiaVulkanCtx};

#[derive(Debug)]
struct Film { canvas: Shader, frames: usize }

impl Video for Film {
    const FPS: usize = 60;
    const WIDTH: usize = 1920;
    const HEIGHT: usize = 1080;
    fn duration(&self) -> Duration<'_> { Duration::Frames(self.frames) }
    fn audio(&self) -> AudioMap<'_> { AudioMap::none() }
    fn render_frame<'a>(&'a self, frame: Frame, _: &FFramesContext<'a, '_>) -> Svgr<'a> {
        let layer = self.canvas.draw(&frame, ShaderUniforms::new());
        svgr!(<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="1920" height="1080"><image href={layer.href()} x="0" y="0" width="1920" height="1080" /></svg>)
    }
}

#[derive(Debug, cli::clap::Args)]
#[command()]
struct Flags {
    /// recording made by out/record.exe
    #[arg(long, default_value = "out/film", global = true)] film: String,
    /// render every distinct picture once and write here how long each stays, for repeat.exe
    #[arg(long, global = true)] repeats: Option<String>,
    /// folder with parts of films encoded before; only the missing ones are rendered. Needs --repeats, and writes parts.txt and new.txt next to that file
    #[arg(long, global = true)] cache: Option<String>,
    #[arg(long, default_value = ".", global = true)] project: String,
    /// h264_vulkan, h264_nvenc or libx264
    #[arg(long, default_value = "h264_vulkan", global = true)] encoder: String,
    #[arg(long, default_value_t = 4, global = true)] contexts: usize,
    #[arg(long, default_value_t = 8, global = true)] threads: usize,
    /// more encoder options, such as tune=ull,async_depth=4
    #[arg(long, default_value = "", global = true)] enc: String,
    /// quality: qp for GPU encoders, crf for libx264
    #[arg(long, default_value = "19", global = true)] q: String,
}
use cli::clap;

fn main() -> std::process::ExitCode {
    let args = cli::parse::<Flags>(); let a = &args.app;
    let settings = format!("{} {} {}", a.encoder, a.enc, a.q);
    let scene = player::Scene::load(&a.film, &a.project, a.repeats.as_deref(), a.cache.as_deref().map(|c| (c, settings.as_str()))); CANVAS_HOOK.set(player::draw).ok();
    if scene.frames == 0 { return std::process::ExitCode::SUCCESS; }
    let film = Film { canvas: Shader::sksl("//canvas-hook"), frames: scene.frames };
    let (encoder, contexts, threads) = (a.encoder.clone(), a.contexts, a.threads);
    let gpu = if encoder.ends_with("_vulkan") { SkiaVulkanCtx::new_shared_with_encoder(1920, 1080) } else { SkiaVulkanCtx::new(1920, 1080) }.expect("Vulkan");
    let (q, enc) = (a.q.clone(), a.enc.clone()); let q = q.as_str(); let mut params: Vec<(&str, &str)> = match encoder.as_str() { "libx264" => vec![("crf", q), ("preset", "veryfast")], "h264_nvenc" => vec![("rc", "constqp"), ("qp", q), ("preset", "p4")], _ => vec![("rc_mode", "cqp"), ("qp", q)] };
    params.extend(enc.split(',').filter_map(|p| p.split_once('=')));
    let mut options = RenderOptions {
        video_encoder_options: EncoderOptions { preferred_encoder: Some(&encoder), codec_params: Some(&params), color_matrix: YuvMatrix::Bt709, ..Default::default() },
        ..Default::default()
    };
    // With --repeats and --cache the render writes cached parts straight from the segment files, without unique.mp4.
    if a.cache.is_some() {
        if let Some(rep) = a.repeats.as_deref() {
            let wdir = std::path::PathBuf::from(rep).parent().unwrap().to_path_buf();
            options.tmp_files_directory = Some(partcut::install(&wdir));
        }
    }
    let pipeline = SkiaPipelineConfig { concurrency_policy: SkiaPipelineConcurrencyPolicy::Concurrency(contexts), encoder_threads: threads, ..Default::default() };
    cli::new(&film, options).backend(SkiaFFramesRenderer::new_vulkan(&gpu, pipeline).expect("renderer")).args(args).run()
}
