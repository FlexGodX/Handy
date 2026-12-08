//! Meeting recording: the microphone plus everything the Mac plays (Zoom, Meet,
//! …) through a global Core Audio tap (`system_tap`, macOS 14.2+), so system
//! audio needs no extra driver and works with any output device. Each source
//! streams to its own WAV on disk, so a long meeting never sits in RAM; on stop
//! they are mixed into one recording and queued like a dropped file.

use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Instant;

use anyhow::{anyhow, Result};
use log::{error, info, warn};
use rodio::cpal::{
    self,
    traits::{DeviceTrait, HostTrait, StreamTrait},
};
use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Manager, State};

use crate::audio_toolkit::{decode_audio_file, get_cpal_host};
use crate::managers::history::{HistoryEntry, HistoryManager};
use crate::managers::transcription_jobs::TranscriptionJobManager;
use crate::settings;

struct Active {
    stop: mpsc::Sender<()>,
    capture: JoinHandle<()>,
    tracks: Vec<PathBuf>,
    started: Instant,
}

#[derive(Default)]
pub struct MeetingRecorder {
    active: Mutex<Option<Active>>,
}

impl MeetingRecorder {
    fn lock(&self) -> std::sync::MutexGuard<'_, Option<Active>> {
        self.active.lock().unwrap_or_else(|p| p.into_inner())
    }
}

/// Which sources a started meeting is recording.
#[derive(Serialize, Type, Clone, Copy)]
pub struct MeetingSources {
    pub microphone: bool,
    pub system_audio: bool,
}

fn device_name(device: &cpal::Device) -> Option<String> {
    device.description().ok().map(|d| d.name().to_owned())
}

/// Opens `device` as an input and streams its downmixed mono samples to a
/// 32-bit float WAV at `path`. The stream is playing before the file exists,
/// so a device that fails to open leaves nothing behind.
fn open_track(device: &cpal::Device, path: &Path) -> Result<(cpal::Stream, JoinHandle<()>)> {
    let supported = device.default_input_config()?;
    // shortcut: f32 only, which is what Core Audio delivers; convert other formats if another OS needs this.
    if supported.sample_format() != cpal::SampleFormat::F32 {
        return Err(anyhow!(
            "Unsupported sample format {:?}",
            supported.sample_format()
        ));
    }
    let config: cpal::StreamConfig = supported.into();
    let channels = config.channels.max(1) as usize;
    let sample_rate = config.sample_rate;

    // The audio callback only hands chunks off; a thread does the disk I/O.
    let (tx, rx) = mpsc::channel::<Vec<f32>>();
    let label = path.display().to_string();
    let stream = device.build_input_stream::<f32, _, _>(
        config,
        move |data: &[f32], _| {
            let mono = data
                .chunks(channels)
                .map(|frame| frame.iter().sum::<f32>() / channels as f32)
                .collect();
            let _ = tx.send(mono);
        },
        move |e| warn!("Meeting stream {label} error: {e}"),
        None,
    )?;
    stream.play()?;

    let mut writer = hound::WavWriter::create(
        path,
        hound::WavSpec {
            channels: 1,
            sample_rate,
            bits_per_sample: 32,
            sample_format: hound::SampleFormat::Float,
        },
    )?;
    let track = path.display().to_string();
    let writer_thread = thread::Builder::new()
        .name("meeting-writer".into())
        .spawn(move || {
            for chunk in rx {
                for s in chunk {
                    if let Err(e) = writer.write_sample(s) {
                        error!("Meeting track {track}: write failed: {e}");
                        return;
                    }
                }
            }
            // The channel closes when the stream (and its callback) is dropped.
            if let Err(e) = writer.finalize() {
                error!("Meeting track {track}: finalize failed: {e}");
            }
        })?;
    Ok((stream, writer_thread))
}

/// The microphone the user picked in Handy, else the system default.
fn microphone(app: &AppHandle, host: &cpal::Host) -> Option<cpal::Device> {
    settings::get_settings(app)
        .selected_microphone
        .and_then(|name| {
            host.input_devices()
                .ok()?
                .find(|d| device_name(d).as_deref() == Some(name.as_str()))
        })
        .or_else(|| host.default_input_device())
}

/// The tap's private aggregate, as a cpal input device. Core Audio publishes a
/// new device asynchronously, so look for it a few times.
#[cfg(target_os = "macos")]
fn tap_device(host: &cpal::Host, name: &str) -> Option<cpal::Device> {
    for _ in 0..20 {
        if let Some(d) = host
            .input_devices()
            .ok()
            .and_then(|mut ds| ds.find(|d| device_name(d).as_deref() == Some(name)))
        {
            return Some(d);
        }
        thread::sleep(std::time::Duration::from_millis(50));
    }
    None
}

fn start(app: &AppHandle, recorder: &MeetingRecorder) -> Result<MeetingSources> {
    let mut active = recorder.lock();
    if active.is_some() {
        return Err(anyhow!("A meeting is already being recorded"));
    }
    let hm = app.state::<Arc<HistoryManager>>();
    let stamp = chrono::Utc::now().timestamp_millis();
    let mic_path = hm.get_audio_file_path(&format!("meeting-{stamp}-mic.wav.partial"));
    let sys_path = hm.get_audio_file_path(&format!("meeting-{stamp}-system.wav.partial"));

    // cpal streams aren't Send on every platform, so one thread owns them (and
    // the tap) from open to drop and reports back which tracks opened.
    let (stop_tx, stop_rx) = mpsc::channel::<()>();
    let (ready_tx, ready_rx) = mpsc::channel::<(MeetingSources, Vec<PathBuf>)>();
    let app_for_thread = app.clone();
    let capture = thread::Builder::new()
        .name("meeting-capture".into())
        .spawn(move || {
            let host = get_cpal_host();
            let mut streams = Vec::new();
            let mut writers = Vec::new();
            let mut tracks = Vec::new();
            let mut sources = MeetingSources {
                microphone: false,
                system_audio: false,
            };

            match microphone(&app_for_thread, &host)
                .ok_or_else(|| anyhow!("No microphone"))
                .and_then(|d| open_track(&d, &mic_path))
            {
                Ok((s, w)) => {
                    streams.push(s);
                    writers.push(w);
                    tracks.push(mic_path);
                    sources.microphone = true;
                }
                Err(e) => warn!("Meeting: microphone unavailable: {e}"),
            }

            #[cfg(target_os = "macos")]
            let _tap = match crate::system_tap::SystemTap::new().and_then(|tap| {
                let device = tap_device(&host, &tap.name)
                    .ok_or_else(|| anyhow!("The system audio device did not appear"))?;
                Ok((open_track(&device, &sys_path)?, tap))
            }) {
                Ok(((s, w), tap)) => {
                    streams.push(s);
                    writers.push(w);
                    tracks.push(sys_path);
                    sources.system_audio = true;
                    Some(tap)
                }
                Err(e) => {
                    warn!("Meeting: system audio unavailable: {e}");
                    None
                }
            };
            // shortcut: system audio is macOS-only; add WASAPI loopback for Windows.
            #[cfg(not(target_os = "macos"))]
            let _ = &sys_path;

            let any = !streams.is_empty();
            let _ = ready_tx.send((sources, tracks));
            if any {
                let _ = stop_rx.recv();
            }
            // Dropping a stream closes its writer's channel; joining waits until
            // each WAV is finalized, so stop() can read them back. The tap is
            // destroyed after its stream, when `_tap` drops at the end.
            drop(streams);
            for w in writers {
                let _ = w.join();
            }
        })?;

    let (sources, tracks) = ready_rx
        .recv()
        .map_err(|_| anyhow!("Meeting capture thread failed"))?;
    if tracks.is_empty() {
        let _ = capture.join();
        return Err(anyhow!("Could not open the microphone or system audio"));
    }
    info!("Meeting recording started: {tracks:?}");
    *active = Some(Active {
        stop: stop_tx,
        capture,
        tracks,
        started: Instant::now(),
    });
    Ok(sources)
}

/// Sums the tracks sample by sample; the longer one sets the length.
fn mix(tracks: Vec<Vec<f32>>) -> Vec<f32> {
    let len = tracks.iter().map(Vec::len).max().unwrap_or(0);
    let mut out = vec![0.0f32; len];
    for track in &tracks {
        for (o, s) in out.iter_mut().zip(track) {
            *o += s;
        }
    }
    for o in &mut out {
        *o = o.clamp(-1.0, 1.0);
    }
    out
}

fn stop(app: &AppHandle, recorder: &MeetingRecorder) -> Result<HistoryEntry> {
    let active = recorder
        .lock()
        .take()
        .ok_or_else(|| anyhow!("No meeting is being recorded"))?;
    let _ = active.stop.send(());
    let _ = active.capture.join();

    // decode_audio_file picks the decoder by extension, so drop ".partial".
    let mut wavs = Vec::new();
    for partial in &active.tracks {
        let wav = partial.with_extension("");
        match std::fs::rename(partial, &wav) {
            Ok(()) => wavs.push(wav),
            Err(e) => warn!("Meeting track {} kept as is: {e}", partial.display()),
        }
    }
    let mut decoded = Vec::new();
    for wav in &wavs {
        match decode_audio_file(wav) {
            Ok(s) if !s.is_empty() => decoded.push(s),
            Ok(_) => warn!("Meeting track {} is empty", wav.display()),
            Err(e) => warn!("Meeting track {} unreadable: {e}", wav.display()),
        }
    }
    // On any failure below the raw tracks stay on disk, so nothing is lost.
    let kept = || {
        let folder = active
            .tracks
            .first()
            .and_then(|p| p.parent())
            .map(|p| p.display().to_string())
            .unwrap_or_default();
        format!("the raw tracks are kept in {folder}")
    };
    let samples = mix(decoded);
    if samples.is_empty() {
        return Err(anyhow!("The meeting recording has no audio; {}", kept()));
    }
    let minutes = active.started.elapsed().as_secs() / 60;
    let name = format!(
        "Meeting {} ({minutes} min)",
        chrono::Local::now().format("%Y-%m-%d %H:%M")
    );
    let entry = app
        .state::<Arc<TranscriptionJobManager>>()
        .queue_recording(samples, name)
        .map_err(|e| anyhow!("{e}; {}", kept()))?;
    // Only now is the meeting safe in History, so the raw tracks can go.
    for wav in &wavs {
        let _ = std::fs::remove_file(wav);
    }
    Ok(entry)
}

/// Starts recording the microphone and system audio, and says which opened.
#[tauri::command]
#[specta::specta]
pub async fn start_meeting_recording(app: AppHandle) -> Result<MeetingSources, String> {
    tauri::async_runtime::spawn_blocking(move || start(&app, &app.state::<MeetingRecorder>()))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

/// Stops the meeting, adds it to History and queues its transcription.
#[tauri::command]
#[specta::specta]
pub async fn stop_meeting_recording(app: AppHandle) -> Result<HistoryEntry, String> {
    tauri::async_runtime::spawn_blocking(move || stop(&app, &app.state::<MeetingRecorder>()))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

/// Seconds since the current meeting started, or None when not recording.
#[tauri::command]
#[specta::specta]
pub fn meeting_recording_elapsed(recorder: State<'_, MeetingRecorder>) -> Option<u32> {
    recorder
        .lock()
        .as_ref()
        .map(|a| a.started.elapsed().as_secs() as u32)
}

#[cfg(test)]
mod tests {
    use super::mix;

    #[test]
    fn mix_sums_pads_and_clamps() {
        assert_eq!(
            mix(vec![vec![0.5, 0.9, 0.1], vec![0.25, 0.5]]),
            vec![0.75, 1.0, 0.1]
        );
        assert!(mix(vec![]).is_empty());
    }
}
