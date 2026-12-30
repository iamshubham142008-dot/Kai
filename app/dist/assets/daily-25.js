const STORAGE_KEY = "kai.dailyBriefing.lastShown";
let lastShownInMemory = "";

function localDay() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function wasShown(day) {
  try { return localStorage.getItem(STORAGE_KEY) === day || lastShownInMemory === day; }
  catch { return lastShownInMemory === day; }
}

function markShown(day) {
  lastShownInMemory = day;
  try { localStorage.setItem(STORAGE_KEY, day); } catch { /* Keep the session marker. */ }
}

export function DailyBriefing({ ht, call, config, onOpen }) {
  const h = ht.createElement;
  const [data, setData] = ht.useState(null);

  ht.useEffect(() => {
    if (config?.dailyBriefing !== true) {
      setData(null);
      return;
    }
    let active = true;
    let loading = false;
    async function check() {
      const day = localDay();
      if (loading || wasShown(day)) return;
      loading = true;
      try {
        const result = await call("briefingData");
        if (!active || !result || typeof result !== "object" || localDay() !== day || wasShown(day)) return;
        markShown(day);
        setData(result);
      } catch { /* Try again while the workspace remains open. */ }
      finally { loading = false; }
    }
    check();
    const timer = setInterval(check, 60000);
    return () => { active = false; clearInterval(timer); };
  }, [config?.dailyBriefing, call]);

  if (config?.dailyBriefing !== true || !data) return null;
  const tasks = Array.isArray(data.tasks) ? data.tasks.filter((task) => !task.done) : [];
  const total = data.taskCount ?? tasks.length;
  const overdue = data.overdueCount ?? data.overdue?.length ?? 0;
  const due = data.todayDueCount ?? data.todayDue?.length ?? 0;
  return h("aside", { className: "daily-briefing", "aria-label": "Daily briefing" },
    h("div", { className: "daily-briefing__head" },
      h("strong", null, "Your daily briefing"),
      h("button", { type: "button", className: "daily-briefing__dismiss", "aria-label": "Dismiss daily briefing", onClick: () => setData(null) }, "×")
    ),
    h("p", null, `${total} open ${total === 1 ? "task" : "tasks"} · ${overdue} overdue · ${due} due soon`),
    tasks.length > 0 && h("ul", null, tasks.slice(0, 3).map((task, index) => h("li", { key: task.id ?? index }, task.text))),
    h("button", { type: "button", className: "soft", onClick: () => { setData(null); onOpen?.(); } }, "Open briefing")
  );
}

export function DailySettings({ ht, config, setConfig }) {
  const h = ht.createElement;
  return h("label", { className: "studio-item daily-settings" },
    h("span", { className: "studio-item__body" },
      h("strong", null, "Daily briefing"),
      h("small", null, "Show a briefing once a day while the workspace is open. Off by default.")
    ),
    h("input", { type: "checkbox", checked: config?.dailyBriefing === true, onChange: (event) => setConfig({ dailyBriefing: event.target.checked }) })
  );
}
