import React from "react";
import { Cpu, FileUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { notify } from "@/stores/noticeStore";
import { pickAndTranscribeFiles } from "../history/transcribeFiles";
import { MeetingButton } from "../history/MeetingButton";

// The formats shown as chips; the picker and drop accept more (see transcribeFiles).
const FORMATS = [
  "MP3",
  "WAV",
  "M4A",
  "FLAC",
  "OPUS",
  "OGG",
  "MP4",
  "MOV",
  "M4V",
];

interface TranscribeSettingsProps {
  onShowHistory: () => void;
  onChangeModel: () => void;
}

/** Transcribe a file or record a meeting; results land in History. A file
 * dropped anywhere on the window goes through FileDropOverlay. */
export const TranscribeSettings: React.FC<TranscribeSettingsProps> = ({
  onShowHistory,
  onChangeModel,
}) => {
  const { t } = useTranslation();

  const pick = async () => {
    try {
      if (await pickAndTranscribeFiles()) onShowHistory();
    } catch (error) {
      console.error("Failed to pick a file to transcribe:", error);
      notify({ title: t("settings.history.transcribeFailed") });
    }
  };

  return (
    <div className="max-w-3xl w-full mx-auto space-y-5 pt-2">
      <div className="px-1 space-y-1">
        <h1 className="text-[26px] font-semibold tracking-tight">
          {t("transcribe.title")}
        </h1>
        <p className="text-sm text-ink-2">{t("transcribe.subtitle")}</p>
      </div>

      <button
        type="button"
        onClick={pick}
        className="w-full h-56 rounded-2xl border-2 border-dashed border-line-strong/60 hover:border-line-strong hover:bg-wash transition-colors flex flex-col items-center justify-center gap-4 cursor-pointer"
      >
        <span className="flex items-center gap-3 text-ink-2">
          <FileUp className="w-7 h-7" />
          <span className="text-[24px] font-semibold">
            {t("transcribe.dropHere")}
          </span>
        </span>
        <span className="flex flex-wrap justify-center gap-2">
          {FORMATS.map((f) => (
            <span
              key={f}
              className="rounded-md bg-line px-2 py-0.5 text-[11px] font-semibold text-ink-2"
            >
              {f}
            </span>
          ))}
        </span>
        <span className="text-xs text-ink-3">{t("transcribe.orClick")}</span>
      </button>

      <div className="flex items-center justify-center gap-8">
        <MeetingButton />
        <button
          type="button"
          onClick={onChangeModel}
          className="flex items-center gap-2 text-[14px] font-semibold text-ink-2 hover:text-text transition-colors cursor-pointer"
        >
          <Cpu className="w-5 h-5" />
          {t("transcribe.changeModel")}
        </button>
      </div>

      <p className="text-center text-xs text-ink-3">
        {t("transcribe.resultsHint")}
      </p>
    </div>
  );
};
