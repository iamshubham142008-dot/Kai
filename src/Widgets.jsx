function preferredModel(hardware) {
  const canRunLargerModel = hardware?.ramGB >= 20 || hardware?.vram >= 6;
  return hardware?.recommendedModel || (canRunLargerModel ? "qwen2.5vl:7b" : "qwen2.5vl:3b");
}
function Glyph({ kind }) {
  const paths = {
    down: "M6 9l6 6 6-6",
    copy: "M9 9h11v12H9z M15 6V3H4v12h2",
    bell: "M4 17h16l-2-4V9a6 6 0 0 0-12 0v4z M10 20q2 3 4 0 M12 2v1",
    command:
      "M8 8h8v8H8z M8 8H5a3 3 0 1 1 3-3v14a3 3 0 1 1-3-3h14a3 3 0 1 1-3 3V5a3 3 0 1 1 3 3H8",
    paint:
      "M12 3a9 9 0 0 0 0 18h1a2 2 0 0 0 1.8-3q-2-4 2-4h1a3 3 0 0 0 3-3c0-4-4-8-9-8Z M7 11v.4 M10 7.5v.4 M15 8v.4",
    cloud: "M6 18h12a4 4 0 0 0 .2-8A6.5 6.5 0 0 0 6 9a4.5 4.5 0 0 0 0 9Z",
    local: "M3 4h18v12H3z M8 20h8 M12 16v4",
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[kind]} />
    </svg>
  );
}
const Starfield = ht.memo(function Starfield() {
  return (
    <svg className="stars" viewBox="0 0 760 410" aria-hidden="true">
      {Array.from({ length: 100 }, (_, n) => {
        const x = 380 + Math.cos(n * 37.7 + n * n) * (120 + ((n * 73) % 245)),
          y = 203 + Math.sin(n * n * 61.1) * (44 + ((n * 11) % 147));
        return (
          <circle
            key={n}
            cx={x}
            cy={y}
            r={0.48 + (n % 6) * 0.18}
            fill={["#9bb4ff", "#d0c4ff", "#ffc49e"][n % 3]}
            opacity={0.18 + (n % 9) * 0.06}
          />
        );
      })}
      {[
        [182, 111, 6],
        [541, 79, 8],
        [616, 234, 4],
        [230, 312, 5],
        [461, 337, 3],
        [116, 202, 3],
      ].map(([x, y, a], n) => (
        <path
          key={n}
          transform={"translate(" + x + " " + y + ") scale(" + a / 8 + ")"}
          fill={n % 2 ? "#e0d6ff" : "#fdc799"}
          d="M0 -9Q1 -1 7 0Q1 1 0 9Q-1 1 -7 0Q-1 -1 0 -9"
        />
      ))}
    </svg>
  );
});
const Vista = ht.memo(function Vista() {
  return (
    <svg
      className="vista"
      viewBox="0 0 340 196"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="dusk" x2="0" y2="1">
          <stop stopColor="#302d6b" />
          <stop offset=".39" stopColor="#7067b8" />
          <stop offset=".71" stopColor="#f5949a" />
          <stop offset=".94" stopColor="#f9bd95" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor="#ffe3af" stopOpacity=".78" />
          <stop offset="1" stopColor="#ffa182" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="shore" x2="0" y2="1">
          <stop stopColor="#ffb19c" />
          <stop offset="1" stopColor="#665094" />
        </linearGradient>
        <linearGradient id="shade">
          <stop stopColor="#171842" stopOpacity=".48" />
          <stop offset="1" stopColor="#282049" stopOpacity="0" />
        </linearGradient>
        <path
          id="fir"
          d="M0 0l-3 11 1.8-.7-4.1 9 3.1-1.5L-7 27l5.8-2-.4 5h3l-.3-5L7 27l-4.7-9.2 3.2 1.4-4-9 1.6.6Z"
        />
      </defs>
      <rect width="340" height="196" fill="url(#dusk)" />
      {Array.from({ length: 44 }, (_, n) => (
        <circle
          key={n}
          cx={(n * 71) % 339}
          cy={5 + ((n * n * 11) % 80)}
          r={n % 3 === 0 ? 0.95 : 0.55}
          fill="#fff"
          opacity={0.3 + (n % 6) * 0.09}
        />
      ))}
      <circle cx="257" cy="99" r="98" fill="url(#glow)" />
      <circle cx="257" cy="99" r="24" fill="#ffe5ba" />
      <path
        fill="#ffc4b7"
        opacity=".5"
        d="M167 93l25-1 8-2 21 2 26 1zM270 81l26-2 14 1 30-2v3zM109 106l82-4 30 3z"
      />
      <path
        fill="#8771b8"
        d="M0 93l54 15 29-20 12 5 25-11 30 16 43 28 44-16 14 6 35-11 15-11 11 5 28-23v84H0z"
      />
      <path
        fill="#5d5099"
        d="M0 87l29 11 13 12 22-4 30 16 20-8 35-10 20 9 21 6 19 13 27-4 22-10 13 2 29-16 12 3 28-11v64H0z"
      />
      <path fill="url(#shore)" d="M0 134h340v62H0z" />
      <path
        stroke="#ffdbc4"
        opacity=".72"
        d="M223 136h53m-37 3h23m-35 4h56m-42 4h25m-61 4h42m-14 4h30m-49 7h58"
      />
      <path
        fill="#423b7c"
        d="M0 99l57 13 21 17 22 1 44-13 27 7 22 14-79 4 61 5-175 9zM340 104l-42 16-15 14-32 2 89 6z"
      />
      <path
        fill="#2b285a"
        d="M0 125l50 4 45 14 32 12 58 6 32 16L0 195zM340 119l-24 12-7 14-29 7-29 12 89-7z"
      />
      {Array.from({ length: 65 }, (_, n) => {
        const x = (n * 17) % 345,
          h = 9 + ((n * 47) % 21) + (Math.abs(x - 181) / 180) ** 4 * 51,
          y = 187 - Math.abs(x - 181) * 0.24 + Math.sin(x * 0.04) * 4;
        return (
          <use
            key={n}
            href="#fir"
            fill="#211e49"
            transform={
              "translate(" + x + " " + (y - h) + ") scale(" + h / 30 + ")"
            }
          />
        );
      })}
      <path fill="#211e49" d="M0 133Q93 156 166 179Q215 186 340 136v60H0z" />
      <rect width="340" height="196" fill="url(#shade)" />
    </svg>
  );
});
function Today({ date, forecast, temp, weather, clock24 }) {
  const [time, period] = date
    .toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: clock24 ? "h23" : "h12",
    })
    .split(" ");
  const current = forecast?.data?.current;
  return (
    <div className="today">
      <Vista />
      <div className="today-date">
        {date.toLocaleDateString("en-US", {
          weekday: "long",
          month: "short",
          day: "numeric",
        })}
      </div>
      <div className="today-clock">
        {time}
        <span>{period}</span>
      </div>
      <button onClick={weather}>
        <Glyph kind="cloud" />
        {current
          ? temp(current.temperature_2m) +
            " · " +
            forecast.place.name.split(",")[0]
          : "Set up weather"}
        {L.jsx(na, {})}
      </button>
    </div>
  );
}
function Appearance({ config, set }) {
  return (
    <div className="appearance">
      <h3>Theme</h3>
      <div className="theme-options">
        {["Dark", "Light", "System"].map((label) => (
          <button
            key={label}
            className={"theme-option " + label}
            aria-pressed={(config.theme || "Dark") === label}
            onClick={() => set({ theme: label })}
          >
            <span>
              <i />
            </span>
            {label}
          </button>
        ))}
      </div>
      <h3>Color palette</h3>
      <div className="palette-options" role="group" aria-label="Color palette">
        {["Ember", "Midnight", "Aurora", "Frost"].map((label) => (
          <button key={label} type="button" className={"palette-option " + label}
            aria-pressed={(config.colorTheme || "Ember") === label}
            onClick={() => set({ colorTheme: label })}>
            <span aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      <div className="row">
        <span>Accent color</span>
        <div className="palettes">
          {Object.entries({
            Iris: "#f3b199",
            Ocean: "#48a8ed",
            Jade: "#46c59f",
            Rose: "#e581ad",
            Apricot: "#ec9861",
          }).map(([label, color]) => (
            <button
              key={label}
              title={label}
              aria-label={label}
              aria-pressed={(config.accent || "Iris") === label}
              style={{ background: color }}
              onClick={() => set({ accent: label })}
            >
              {(config.accent || "Iris") === label ? "✓" : ""}
            </button>
          ))}
        </div>
      </div>
      <div className="row">
        <span>Chat text</span>
        <select
          aria-label="Chat text"
          value={config.fontSize || "Standard"}
          onChange={(ev) => set({ fontSize: ev.target.value })}
        >
          {["Small", "Standard", "Large"].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      <div className="row">
        24-hour clock{" "}
        {L.jsx(op, {
          value: config.clock24,
          label: "24-hour clock",
          onChange: (value) => set({ clock24: value }),
        })}
      </div>
    </div>
  );
}
function TimerPanel({ onStart }) {
  const [minutes, setMinutes] = ht.useState("5");
  return (
    <form
      className="editor"
      onSubmit={(ev) => {
        ev.preventDefault();
        onStart(+minutes);
      }}
    >
      <label htmlFor="duration">Duration in minutes</label>
      <input
        id="duration"
        autoFocus
        type="number"
        min="1"
        max="1440"
        required
        value={minutes}
        onChange={(ev) => setMinutes(ev.target.value)}
      />
      <div className="actions">
        {[5, 10, 15, 25, 60].map((n) => (
          <button
            type="button"
            key={n}
            className="soft"
            onClick={() => setMinutes(String(n))}
          >
            {n} min
          </button>
        ))}
      </div>
      <button className="primary">Start timer</button>
    </form>
  );
}
function trapDialog(e) {
  if (e.key !== "Tab") return;
  const items = Array.from(
    e.currentTarget.querySelectorAll(
      "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)",
    ),
  ).filter((el) => el.getClientRects().length);
  const first = items[0],
    last = items.at(-1);
  if (e.shiftKey && e.target === first) {
    e.preventDefault();
    last?.focus();
  }
  if (!e.shiftKey && e.target === last) {
    e.preventDefault();
    first?.focus();
  }
}
