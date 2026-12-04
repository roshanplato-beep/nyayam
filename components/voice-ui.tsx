import type { ButtonHTMLAttributes, ReactNode } from "react";

type Tone = "primary" | "accent" | "secondary" | "quiet" | "danger";

/**
 * Lilac with a thin ink outline for the one main action; soft pills for everything else.
 * Radius lives in the tone, so a main action reads as a "key" and the rest as pills.
 */
const TONES: Record<Tone, string> = {
  primary: "rounded-xl border-[1.5px] border-ink bg-lilac text-ink hover:bg-[#e3cbfb]",
  accent: "rounded-full bg-ink text-white hover:bg-black",
  secondary: "rounded-full bg-surface text-ink hover:bg-sunk",
  quiet: "rounded-full bg-sunk text-ink hover:bg-[#e0dfc8]",
  danger: "rounded-full bg-surface text-danger hover:bg-danger-tint",
};

/** The look of a button, for links that act as buttons (call a number, open an official page). */
export function buttonClass(tone: Tone = "secondary"): string {
  return `press inline-flex items-center justify-center gap-2 px-5 py-3 text-lg font-semibold leading-tight disabled:cursor-not-allowed disabled:opacity-35 ${TONES[tone]}`;
}

export function Button({
  tone = "secondary",
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; children: ReactNode }) {
  return (
    <button
      type="button"
      {...rest}
      className={`${buttonClass(tone)} ${className}`}
    >
      {children}
    </button>
  );
}

export type IconName =
  | "mic"
  | "speaker"
  | "repeat"
  | "slower"
  | "back"
  | "restart"
  | "print"
  | "home"
  | "keyboard"
  | "camera"
  | "calendar"
  | "play"
  | "check"
  | "close"
  | "grid"
  | "phone"
  | "link"
  | "share";

const PATHS: Record<IconName, ReactNode> = {
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
  speaker: (
    <>
      <path d="M4 9h4l5-4v14l-5-4H4z" />
      <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
    </>
  ),
  repeat: <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5" />,
  slower: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  restart: <path d="M4 5v5h5M4.6 14.5A8 8 0 1 0 6 7.2L4 10" />,
  print: (
    <>
      <path d="M7 9V3h10v6" />
      <rect x="3" y="9" width="18" height="8" rx="2" />
      <path d="M7 14h10v7H7z" />
    </>
  ),
  home: <path d="M4 11l8-7 8 7M6 9.5V20h12V9.5" />,
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  play: <path d="M8 5v14l11-7z" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  link: (
    <>
      <path d="M14 4h6v6M20 4l-9 9" />
      <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </>
  ),
  share: (
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <circle cx="18" cy="18" r="2.5" />
      <path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
};

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {PATHS[name]}
    </svg>
  );
}

export type OrbState = "idle" | "listening" | "thinking" | "speaking";

const BARS = [0.5, 0.85, 0.6, 1, 0.7, 0.9, 0.55];

/**
 * The dictation pill: a dark pill with a microphone and a small waveform. Tap it to talk.
 * The bars move in coral while Nyayam listens and slowly in white while Nyayam speaks, so the
 * person can see whose turn it is. (The name VoiceOrb is kept for the callers.)
 */
export function VoiceOrb({
  state,
  label,
  onClick,
  disabled,
  testId,
}: {
  state: OrbState;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  testId?: string;
  size?: number;
}) {
  const motion = state === "listening" ? "wave-live" : state === "speaking" ? "wave-slow" : "";
  const bar = state === "listening" ? "bg-coral" : "bg-white";
  return (
    <div className="flex flex-col items-center gap-3 py-1">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        data-testid={testId}
        data-state={state}
        aria-label={label}
        className="press flex min-h-16 w-full max-w-[22rem] items-center gap-3 rounded-full bg-ink py-3 pl-3 pr-5 text-white hover:bg-black disabled:opacity-70"
      >
        <span
          className={`grid size-11 shrink-0 place-items-center rounded-full ${state === "listening" ? "bg-coral" : "bg-white/15"}`}
        >
          <Icon name={state === "speaking" ? "speaker" : "mic"} size={22} />
        </span>
        <span className="min-w-0 flex-1 text-left text-lg font-semibold leading-tight">{label}</span>
        <span aria-hidden="true" className={`flex h-7 items-center gap-[3px] ${motion}`}>
          {BARS.map((h, i) => (
            <span
              key={i}
              className={`wave-bar block w-[3px] rounded-full ${bar} ${state === "idle" ? "opacity-45" : ""}`}
              style={{ height: `${Math.round(h * 28)}px`, animationDelay: `${i * 0.09}s` }}
            />
          ))}
        </span>
      </button>
    </div>
  );
}

/**
 * The centre of voice mode: one large circle that shows whose turn it is, with three distinct
 * animations.
 * - Listening (the person talks): coral, breathing, rings spreading out, fast waveform.
 * - Thinking (working out what was said): lilac, a turning arc around it, three dots rising.
 * - Speaking (Nyayam replies): ink, a slow waveform, soft rings.
 * Idle waits for a tap.
 */
export function VoiceCircle({
  state,
  label,
  onClick,
  testId,
  size = 184,
}: {
  state: OrbState;
  label: string;
  onClick: () => void;
  testId?: string;
  size?: number;
}) {
  const fill =
    state === "listening"
      ? "orb-breathe bg-coral text-white"
      : state === "thinking"
        ? "bg-lilac text-ink"
        : state === "speaking"
          ? "orb-breathe bg-ink text-white"
          : "bg-ink text-white hover:bg-black";
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }} data-voice-state={state}>
      {(state === "listening" || state === "speaking") && (
        <>
          <span aria-hidden="true" className={`orb-ring absolute inset-0 rounded-full opacity-40 ${state === "listening" ? "bg-coral" : "bg-ink"}`} />
          <span aria-hidden="true" className={`orb-ring orb-ring-late absolute inset-0 rounded-full opacity-40 ${state === "listening" ? "bg-coral" : "bg-ink"}`} />
        </>
      )}
      {state === "thinking" && (
        <span aria-hidden="true" className="orb-spin absolute -inset-2 rounded-full border-[5px] border-transparent border-t-ink border-r-ink/30" />
      )}
      <button
        type="button"
        onClick={onClick}
        data-testid={testId}
        data-state={state}
        aria-label={label}
        className={`press relative grid place-items-center rounded-full ${fill}`}
        style={{ width: size, height: size }}
      >
        {state === "thinking" ? (
          <span aria-hidden="true" className="flex items-end gap-2">
            {[0, 1, 2].map((i) => (
              <span key={i} className="think-dot block size-4 rounded-full bg-ink" style={{ animationDelay: `${i * 0.18}s` }} />
            ))}
          </span>
        ) : (
          <span
            aria-hidden="true"
            className={`flex h-12 items-center gap-[5px] ${state === "listening" ? "wave-live" : state === "speaking" ? "wave-slow" : ""}`}
          >
            {[0.45, 0.8, 1, 0.7, 0.9, 0.55].map((h, i) => (
              <span
                key={i}
                className={`wave-bar block w-[5px] rounded-full bg-white ${state === "idle" ? "opacity-70" : ""}`}
                style={{ height: `${Math.round(h * 48)}px`, animationDelay: `${i * 0.11}s` }}
              />
            ))}
          </span>
        )}
      </button>
    </div>
  );
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  const cls = tone === "warn" ? "bg-sunk text-ink" : "bg-lilac-tint text-ink";
  return (
    <p role="status" className={`rounded-2xl px-4 py-3 text-lg ${cls}`}>
      {children}
    </p>
  );
}
