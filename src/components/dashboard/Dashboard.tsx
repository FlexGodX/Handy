import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRight, Trophy } from "lucide-react";
import {
  commands,
  events,
  type HistoryEntry,
  type UsageStat,
} from "@/bindings";
import { languageName } from "@/lib/constants/languages";
import { formatRelativeTime } from "@/utils/dateFormat";
import { computeStats, dayKey, heatmapWeeks, TYPING_WPM } from "./stats";

const GAUGE_MAX = 200;

const Card: React.FC<{
  title: string;
  badge?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ title, badge, className = "", children }) => (
  <section className={`bg-card rounded-2xl p-5 flex flex-col ${className}`}>
    <div className="flex items-center justify-between mb-3 gap-2">
      <h2 className="text-[14px] font-semibold">{title}</h2>
      {badge}
    </div>
    {children}
  </section>
);

const Badge: React.FC<{ children: React.ReactNode; down?: boolean }> = ({
  children,
  down,
}) => (
  <span
    className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${
      down ? "bg-error-wash text-error" : "bg-moss-wash text-moss"
    }`}
  >
    {children}
  </span>
);

const Bar: React.FC<{ share: number; muted?: boolean }> = ({
  share,
  muted,
}) => (
  <div className="h-1 rounded-full bg-line mt-1.5">
    <div
      className={`h-1 rounded-full ${muted ? "bg-ink-3" : "bg-logo-primary"}`}
      style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }}
    />
  </div>
);

const Row: React.FC<{
  label: string;
  value: string;
  share: number;
  muted?: boolean;
}> = ({ label, value, share, muted }) => (
  <div>
    <div className="flex justify-between text-[13px]">
      <span>{label}</span>
      <span className="text-ink-2 tabular-nums">{value}</span>
    </div>
    <Bar share={share} muted={muted} />
  </div>
);

/** Arc from 0 to GAUGE_MAX wpm, with a tick at typing speed. */
const Gauge: React.FC<{ wpm: number; typingLabel: string }> = ({
  wpm,
  typingLabel,
}) => {
  // Angle 180° (left) to 0° (right).
  const point = (v: number, r: number) => {
    const a = Math.PI * (1 - Math.min(v, GAUGE_MAX) / GAUGE_MAX);
    return [80 + r * Math.cos(a), 80 - r * Math.sin(a)];
  };
  const arc = (v: number) => {
    const [x, y] = point(v, 64);
    return `M 16 80 A 64 64 0 0 1 ${x} ${y}`;
  };
  const [tx1, ty1] = point(TYPING_WPM, 56);
  const [tx2, ty2] = point(TYPING_WPM, 72);
  const [kx, ky] = point(wpm, 64);
  return (
    <svg viewBox="0 0 160 96" className="w-full max-w-[220px] mx-auto">
      <path
        d={arc(GAUGE_MAX)}
        fill="none"
        className="stroke-line"
        strokeWidth={8}
        strokeLinecap="round"
      />
      <path
        d={arc(wpm)}
        fill="none"
        className="stroke-logo-primary"
        strokeWidth={8}
        strokeLinecap="round"
      />
      <line
        x1={tx1}
        y1={ty1}
        x2={tx2}
        y2={ty2}
        className="stroke-text"
        strokeWidth={1.5}
      />
      <text x={tx2 + 14} y={ty2 + 18} className="fill-ink-2 text-[8px]">
        {typingLabel}
      </text>
      <circle
        cx={kx}
        cy={ky}
        r={4}
        className="fill-background stroke-logo-primary"
        strokeWidth={2.5}
      />
      <text x={16} y={94} textAnchor="middle" className="fill-ink-3 text-[8px]">
        0
      </text>
      <text
        x={144}
        y={94}
        textAnchor="middle"
        className="fill-ink-3 text-[8px]"
      >
        {GAUGE_MAX}
      </text>
    </svg>
  );
};

const cellClass = (words: number, max: number) => {
  if (!words) return "bg-line";
  const r = words / max;
  if (r > 0.66) return "bg-logo-primary";
  if (r > 0.33) return "bg-logo-primary/70";
  return "bg-logo-primary/40";
};

export const Dashboard: React.FC<{ onShowHistory: () => void }> = ({
  onShowHistory,
}) => {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const [rows, setRows] = useState<UsageStat[]>([]);
  const [recent, setRecent] = useState<HistoryEntry[]>([]);

  useEffect(() => {
    const load = async () => {
      const [stats, history] = await Promise.all([
        commands.getUsageStats(),
        commands.getHistoryEntries(null, 5),
      ]);
      if (stats.status === "ok") setRows(stats.data);
      if (history.status === "ok") setRecent(history.data.entries);
    };
    load();
    const unlisten = events.historyUpdatePayload.listen(() => load());
    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  const s = useMemo(() => computeStats(rows), [rows]);
  const weeks = useMemo(() => heatmapWeeks(), []);
  const maxDay = Math.max(1, ...s.wordsByDay.values());
  const num = (n: number) => Math.round(n).toLocaleString(locale);
  const duration = (min: number) => {
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    return h
      ? t("dashboard.hoursMinutes", { h, m })
      : t("dashboard.minutes", { m });
  };
  const month = new Intl.DateTimeFormat(locale, { month: "short" });
  const range = new Intl.DateTimeFormat(locale, {
    month: "short",
    year: "numeric",
  });
  const savedMinutes = Math.max(0, s.typingMinutes - s.speechMinutes);

  return (
    <div className="w-full max-w-4xl mx-auto p-6 space-y-4">
      <h1 className="text-[22px] font-semibold tracking-tight">
        {t("dashboard.title")}
      </h1>

      <div className="grid grid-cols-3 gap-4">
        <Card
          title={t("dashboard.streak")}
          className="col-span-2"
          badge={
            <span className="text-[12px] text-ink-3">
              {range.formatRange(weeks[0][0], weeks[weeks.length - 1][6])}
            </span>
          }
        >
          <div className="flex items-baseline gap-2 mb-4">
            <span className="text-[30px] font-semibold leading-none">
              {s.streak}
            </span>
            <span className="text-ink-2 text-[13px]">
              {t("dashboard.days", { count: s.streak })}
            </span>
            <span className="ml-2 inline-flex items-center gap-1 text-[12px] text-ink-2 bg-wash rounded-full px-2 py-0.5">
              <Trophy size={12} />
              {t("dashboard.record", { count: s.record })}
            </span>
          </div>
          <div className="flex gap-[3px]">
            {weeks.map((week, w) => (
              <div key={w} className="flex flex-col gap-[3px] flex-1">
                <span className="h-4 text-[10px] text-ink-3 whitespace-nowrap">
                  {week[0].getDate() <= 7 ? month.format(week[0]) : ""}
                </span>
                {week.map((day) => {
                  const words = s.wordsByDay.get(dayKey(day)) ?? 0;
                  return (
                    <div
                      key={day.getTime()}
                      title={`${day.toLocaleDateString(locale)} · ${num(words)}`}
                      className={`aspect-square rounded-[3px] ${
                        day > new Date()
                          ? "opacity-0"
                          : cellClass(words, maxDay)
                      }`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </Card>

        <Card title={t("dashboard.pace")}>
          {s.wpm ? (
            <>
              <div className="flex items-baseline gap-2">
                <span className="text-[30px] font-semibold leading-none">
                  {Math.round(s.wpm)}
                </span>
                <span className="text-ink-2 text-[13px]">
                  {t("dashboard.wpm")}
                </span>
              </div>
              <p className="text-[12px] text-ink-2 mt-1 mb-3">
                {t("dashboard.fasterThanTyping", {
                  times: (s.wpm / TYPING_WPM).toLocaleString(locale, {
                    maximumFractionDigits: 1,
                  }),
                })}
              </p>
              <Gauge wpm={s.wpm} typingLabel={t("dashboard.typing")} />
            </>
          ) : (
            <p className="text-[13px] text-ink-3">{t("dashboard.noPace")}</p>
          )}
        </Card>

        <Card
          title={t("dashboard.totalWords")}
          badge={
            s.weekChange !== null && (
              <Badge down={s.weekChange < 0}>
                {t("dashboard.weekChange", {
                  value: `${s.weekChange > 0 ? "+" : ""}${s.weekChange}`,
                })}
              </Badge>
            )
          }
        >
          <span className="text-[30px] font-semibold leading-none">
            {num(s.totalWords)}
          </span>
        </Card>

        <Card
          title={t("dashboard.saved")}
          badge={
            s.savedThisWeekMinutes >= 1 && (
              <Badge>+{duration(s.savedThisWeekMinutes)}</Badge>
            )
          }
        >
          <span className="text-[30px] font-semibold leading-none mb-4">
            {duration(savedMinutes)}
          </span>
          <div className="space-y-3">
            <Row
              label={t("dashboard.typingAt", { wpm: TYPING_WPM })}
              value={duration(s.typingMinutes)}
              share={1}
              muted
            />
            <Row
              label={t("dashboard.speech")}
              value={duration(s.speechMinutes)}
              share={s.typingMinutes ? s.speechMinutes / s.typingMinutes : 0}
            />
          </div>
        </Card>

        <Card title={t("dashboard.languages")}>
          <div className="space-y-3">
            {s.languages.slice(0, 5).map(({ code, words }) => (
              <Row
                key={code ?? "unknown"}
                label={
                  code
                    ? languageName(code, locale)
                    : t("dashboard.unknownLanguage")
                }
                value={`${num(words)} · ${Math.round((words / s.totalWords) * 100)}%`}
                share={words / s.totalWords}
              />
            ))}
            {!s.languages.length && (
              <p className="text-[13px] text-ink-3">{t("dashboard.empty")}</p>
            )}
          </div>
        </Card>
      </div>

      <Card
        title={t("dashboard.recent")}
        badge={
          <button
            type="button"
            onClick={onShowHistory}
            className="text-[13px] text-logo-primary inline-flex items-center"
          >
            {t("dashboard.showAll")}
            <ChevronRight size={14} />
          </button>
        }
      >
        <div className="divide-y divide-line">
          {recent.map((e) => (
            <div key={e.id} className="flex gap-4 py-2 text-[13px]">
              <span className="truncate flex-1">
                {e.post_processed_text || e.transcription_text || e.source_name}
              </span>
              <span className="text-ink-3 shrink-0">
                {formatRelativeTime(String(e.timestamp), locale)}
              </span>
            </div>
          ))}
          {!recent.length && (
            <p className="text-[13px] text-ink-3">{t("dashboard.empty")}</p>
          )}
        </div>
      </Card>
    </div>
  );
};
