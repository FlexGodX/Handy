import React from "react";
import { useTranslation } from "react-i18next";
import { Dropdown } from "../ui/Dropdown";
import { OverlayPreview } from "./OverlayPreview";
import { SettingContainer } from "../ui/SettingContainer";
import { useSettings } from "../../hooks/useSettings";
import { useOsType } from "@/hooks/useOsType";
import type { OverlayPosition, OverlayStyle } from "@/bindings";

interface ShowOverlayProps {
  descriptionMode?: "inline" | "tooltip";
  grouped?: boolean;
}

export const ShowOverlay: React.FC<ShowOverlayProps> = React.memo(
  ({ descriptionMode = "tooltip", grouped = false }) => {
    const { t } = useTranslation();
    const { getSetting, updateSetting, isUpdating } = useSettings();
    const osType = useOsType();

    const styleOptions = [
      {
        value: "none",
        label: t("settings.advanced.overlay.style.options.none"),
      },
      {
        value: "minimal",
        label: t("settings.advanced.overlay.style.options.minimal"),
      },
      {
        value: "live",
        label: t("settings.advanced.overlay.style.options.live"),
      },
      // The notch bar is placed only by the macOS overlay code.
      ...(osType === "macos"
        ? [
            {
              value: "notch",
              label: t("settings.advanced.overlay.style.options.notch"),
            },
          ]
        : []),
    ];

    const positionOptions = [
      {
        value: "bottom",
        label: t("settings.advanced.overlay.position.options.bottom"),
      },
      {
        value: "top",
        label: t("settings.advanced.overlay.position.options.top"),
      },
    ];

    const selectedStyle = (getSetting("overlay_style") ||
      "live") as OverlayStyle;
    // Only "top" and "bottom" are selectable; anything else (empty, or a legacy
    // "none" from before the position was retired) falls back to "bottom".
    const selectedPosition: OverlayPosition =
      getSetting("overlay_position") === "top" ? "top" : "bottom";

    return (
      <>
        <SettingContainer
          title={t("settings.advanced.overlay.style.title")}
          description={t("settings.advanced.overlay.style.description")}
          descriptionMode={descriptionMode}
          grouped={grouped}
          layout="stacked"
        >
          <div
            className="grid gap-3 pt-1"
            style={{
              gridTemplateColumns: `repeat(${styleOptions.length}, minmax(0, 1fr))`,
            }}
          >
            {styleOptions.map((option) => {
              const picked = option.value === selectedStyle;
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={isUpdating("overlay_style")}
                  onClick={() =>
                    updateSetting("overlay_style", option.value as OverlayStyle)
                  }
                  className="flex flex-col items-center gap-2 cursor-pointer disabled:cursor-wait group"
                >
                  <span
                    className={`relative block w-full h-20 rounded-xl overflow-hidden transition-shadow ${
                      picked
                        ? "ring-2 ring-logo-primary"
                        : "ring-1 ring-line group-hover:ring-line-strong"
                    }`}
                    style={{
                      background:
                        "linear-gradient(135deg, #e9e6f2 0%, #d9dbe8 55%, #c9cfe0 100%)",
                    }}
                  >
                    <OverlayPreview style={option.value as OverlayStyle} />
                  </span>
                  <span
                    className={`text-xs ${picked ? "font-semibold text-text" : "text-ink-3"}`}
                  >
                    {option.label}
                  </span>
                </button>
              );
            })}
          </div>
        </SettingContainer>

        {selectedStyle !== "none" && selectedStyle !== "notch" && (
          <SettingContainer
            title={t("settings.advanced.overlay.position.title")}
            description={t("settings.advanced.overlay.position.description")}
            descriptionMode={descriptionMode}
            grouped={grouped}
          >
            <Dropdown
              options={positionOptions}
              selectedValue={selectedPosition}
              onSelect={(value) =>
                updateSetting("overlay_position", value as OverlayPosition)
              }
              disabled={isUpdating("overlay_position")}
            />
          </SettingContainer>
        )}
      </>
    );
  },
);
