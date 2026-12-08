import React, { useEffect, useState } from "react";
import { Square, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import { notify } from "@/stores/noticeStore";

const fmt = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Records the microphone plus system audio; on stop the meeting lands in
 * History and is transcribed like a dropped file. */
export const MeetingButton: React.FC = () => {
  const { t } = useTranslation();
  // Seconds recorded, or null when no meeting is running. Polled from Rust so
  // the button survives leaving and reopening the page mid-meeting.
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const tick = () =>
      commands
        .meetingRecordingElapsed()
        .then(setElapsed)
        .catch((e) => console.error("Failed to read meeting state:", e));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const [saving, setSaving] = useState(false);

  const toggle = async () => {
    setBusy(true);
    const stopping = elapsed !== null;
    setSaving(stopping);
    try {
      const result = stopping
        ? await commands.stopMeetingRecording()
        : await commands.startMeetingRecording();
      if (result.status === "error") {
        notify({
          title: t("settings.history.meetingFailed", { error: result.error }),
        });
      } else if (!stopping && "system_audio" in result.data) {
        if (!result.data.system_audio) {
          notify({ title: t("settings.history.meetingNoSystemAudio") });
        }
      }
      setElapsed(await commands.meetingRecordingElapsed());
    } catch (e) {
      console.error("Meeting recording failed:", e);
    } finally {
      setBusy(false);
      setSaving(false);
    }
  };

  // Mixing a long meeting takes a while; say so instead of a dead button.
  const recording = elapsed !== null && !saving;
  const label = saving
    ? t("settings.history.savingMeeting")
    : recording
      ? t("settings.history.stopMeeting")
      : t("settings.history.recordMeeting");
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      title={label}
      className={`flex items-center gap-2 text-[14px] font-semibold transition-colors cursor-pointer disabled:cursor-wait ${
        recording ? "text-error" : "text-ink-2 hover:text-text"
      }`}
    >
      {recording ? (
        <Square className="w-4 h-4 fill-current" />
      ) : (
        <Users className="w-5 h-5" />
      )}
      <span>{label}</span>
      {recording && <span className="tabular-nums">{fmt(elapsed)}</span>}
    </button>
  );
};
