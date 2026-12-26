function Connections({ state, onUpdate, busy, local, notify }) {
  const providers = state?.providers || [];
  const [mode, setMode] = ht.useState(
    state?.active === "local" ? "local" : "cloud",
  );
  const [selected, setSelected] = ht.useState(
    state?.active !== "local" ? state?.active : providers[0]?.id || "",
  );
  const [model, setModel] = ht.useState("");
  const [key, setKey] = ht.useState("");
  const [models, setModels] = ht.useState([]);
  const [pending, setPending] = ht.useState("");
  const [error, setError] = ht.useState("");
  const [confirmRemove, setConfirmRemove] = ht.useState(false);
  const provider = providers.find((item) => item.id === selected);
  const disabled = busy || !!pending;

  ht.useEffect(() => {
    if (!selected && providers.length) setSelected(providers[0].id);
  }, [selected, providers]);

  ht.useEffect(() => {
    setModel(provider?.model || "");
    setModels(provider?.models || []);
    setKey("");
    setError("");
    setConfirmRemove(false);
  }, [selected]);

  async function run(action, task, success) {
    if (disabled) return;
    setPending(action);
    setError("");
    try {
      await task();
      if (success) notify(success);
    } catch (err) {
      setError(
        err?.message?.replace(/^.*?Error: /, "") ||
          (action === "models"
            ? "Could not load models. Check the key and connection, then try again."
            : "Could not update the connection. Please try again."),
      );
    } finally {
      setPending("");
    }
  }

  async function refresh() {
    const next = await vt("providers");
    onUpdate(next);
  }

  if (state.unavailable)
    return (
      <div className="connections">
        <h3>Cloud settings unavailable</h3>
        <p>
          Kai couldn’t read the connections file. Saved keys have not been
          changed. Retry, or use Ollama for this session.
        </p>
        <div className="actions">
          <button
            className="soft"
            disabled={disabled}
            onClick={() => run("refresh", refresh)}
          >
            Retry
          </button>
          {state.active !== "local" && (
            <button
              className="primary"
              disabled={disabled}
              onClick={() => onUpdate({ ...state, active: "local" })}
            >
              Use local for now
            </button>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        {state.active === "local" && local}
      </div>
    );
  return (
    <div className="connections">
      <div className="connections__header">
        <div className="connections__eyebrow">
          AI SETTINGS <span> / </span> CONNECTIONS
        </div>
        <h2>Choose how AI runs</h2>
        <p>Choose a local model or connect a cloud provider.</p>
      </div>

      <div className="connections__modes" aria-label="Connection type">
        <button
          type="button"
          className={
            "connections__mode" + (mode === "local" ? " is-selected" : "")
          }
          disabled={disabled}
          onClick={() => {
            setMode("local");
            setError("");
          }}
          aria-pressed={mode === "local"}
        >
          <span className="connections__mode-icon" aria-hidden="true">
            <Glyph kind="local" />
          </span>
          <span>
            <strong>Local</strong>
            <small>On this device</small>
          </span>
          {state?.active === "local" && (
            <span className="connections__active-dot" title="Active" />
          )}
        </button>
        <button
          type="button"
          className={
            "connections__mode" + (mode === "cloud" ? " is-selected" : "")
          }
          disabled={disabled}
          onClick={() => {
            setMode("cloud");
            setError("");
          }}
          aria-pressed={mode === "cloud"}
        >
          <span className="connections__mode-icon" aria-hidden="true">
            <Glyph kind="cloud" />
          </span>
          <span>
            <strong>Cloud</strong>
            <small>Your API key</small>
          </span>
          {state?.active && state.active !== "local" && (
            <span className="connections__active-dot" title="Active" />
          )}
        </button>
      </div>

      <div className="connections__status">
        <span className="connections__status-dot" /> In use{" "}
        <strong>
          {state?.active === "local"
            ? "Local"
            : providers.find((item) => item.id === state?.active)?.name ||
              "Cloud"}
        </strong>
      </div>

      {mode === "local" ? (
        <section className="connections__section">
          <div className="connections__section-heading">
            <div>
              <span className="connections__number">01 / ON DEVICE</span>
              <h3>Local connection</h3>
            </div>
            <span className="connections__badge">No API charges</span>
          </div>
          <p className="connections__description">
            Requests run on your device using your local model.
          </p>
          {state?.active !== "local" && (
            <button
              type="button"
              className="connections__primary"
              disabled={disabled}
              onClick={() =>
                run(
                  "local",
                  async () => {
                    await vt("providerLocal");
                    await refresh();
                  },
                  "Local connection activated.",
                )
              }
            >
              {pending === "local" ? "Activating…" : "Use local"}
            </button>
          )}
          {error && (
            <p className="connections__error" role="alert">
              {error}
            </p>
          )}
          <div className="connections__local">{local}</div>
        </section>
      ) : (
        <section className="connections__section">
          <div className="connections__section-heading">
            <div>
              <span className="connections__number">01 / CLOUD</span>
              <h3>Provider connection</h3>
            </div>
            <span className="connections__badge">
              Provider charges may apply
            </span>
          </div>
          <p className="connections__description">
            Connect with your own key. Usage is billed by your provider.
          </p>
          {providers.length ? (
            <>
              <label
                className="connections__label"
                htmlFor="connections-provider"
              >
                Provider
              </label>
              <select
                id="connections-provider"
                value={selected}
                disabled={disabled}
                onChange={(event) => setSelected(event.target.value)}
              >
                {providers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <div className="connections__field-heading">
                <label className="connections__label" htmlFor="connections-key">
                  API key
                </label>
                <span>{provider?.hasKey ? "Key saved" : "No key saved"}</span>
              </div>
              <input
                id="connections-key"
                type="password"
                autoComplete="off"
                value={key}
                disabled={disabled}
                onChange={(event) => setKey(event.target.value)}
                placeholder={
                  provider?.hasKey
                    ? "Enter a new key to replace"
                    : selected === "nvidia" ? "nvapi-..." : "Enter API key"
                }
              />
              <p className="connections__hint">
                {provider?.hasKey ? "Leave blank to keep your saved key. " : ""}
                Saved keys are protected by Windows for this user.
              </p>
              <div className="connections__field-heading">
                <label
                  className="connections__label"
                  htmlFor="connections-model"
                >
                  Model
                </label>
                <button
                  type="button"
                  className="connections__text-button"
                  disabled={disabled || (!key && !provider?.hasKey)}
                  onClick={() =>
                    run(
                      "models",
                      async () => {
                        const result = await vt("providerModels", {
                          provider: selected,
                          ...(key ? { key } : {}),
                        });
                        if (!result.length)
                          throw Error(
                            "The key worked, but no chat models were listed. Enter the model ID manually.",
                          );
                        setModels(result);
                        if (!model.trim()) setModel(result[0] || "");
                      },
                      "Models loaded.",
                    )
                  }
                >
                  {pending === "models" ? "Loading…" : "Load models / test key"}
                </button>
              </div>
              <select
                aria-label="Suggested models"
                value={models.includes(model) ? model : ""}
                onChange={(ev) => setModel(ev.target.value)}
                disabled={disabled}
              >
                {models.map((item) => (
                  <option value={item} key={item}>
                    {item}
                  </option>
                ))}
                <option value="">Custom model…</option>
              </select>
              <input
                id="connections-model"
                style={{ marginTop: 7 }}
                list="connections-models"
                value={model}
                disabled={disabled}
                onChange={(event) => setModel(event.target.value)}
                placeholder="Enter a model ID"
              />
              <datalist id="connections-models">
                {models.map((item) => (
                  <option value={item} key={item} />
                ))}
              </datalist>
              <p className="connections__hint">
                Select a suggestion or edit the model ID.
                {provider?.vision ? " Image support depends on the model." : ""}
              </p>
              {error && (
                <p className="connections__error" role="alert">
                  {error}
                </p>
              )}
              <div className="connections__actions">
                <button
                  type="button"
                  className="connections__primary"
                  disabled={
                    disabled ||
                    !selected ||
                    !model.trim() ||
                    (!key && !provider?.hasKey)
                  }
                  onClick={() =>
                    run(
                      "save",
                      async () => {
                        await vt("providerSave", {
                          provider: selected,
                          model: model.trim(),
                          ...(key ? { key } : {}),
                        });
                        await refresh();
                        setKey("");
                      },
                      "Provider saved and activated.",
                    )
                  }
                >
                  {pending === "save" ? "Saving…" : "Save & activate"}
                </button>
                {provider?.hasKey && (
                  <button
                    type="button"
                    className="connections__remove"
                    disabled={disabled}
                    onClick={() => setConfirmRemove(true)}
                  >
                    Remove key
                  </button>
                )}
              </div>
              {confirmRemove && (
                <div className="connections__confirm" role="alert">
                  <strong>Remove this saved key?</strong>
                  <p>You’ll need to enter it again to use this provider.</p>
                  <div>
                    <button
                      type="button"
                      className="connections__remove"
                      disabled={disabled}
                      onClick={() =>
                        run(
                          "remove",
                          async () => {
                            await vt("providerDelete", { provider: selected });
                            await refresh();
                            setKey("");
                            setConfirmRemove(false);
                          },
                          "Provider key removed.",
                        )
                      }
                    >
                      {pending === "remove" ? "Removing…" : "Yes, remove"}
                    </button>
                    <button
                      type="button"
                      className="connections__text-button"
                      disabled={disabled}
                      onClick={() => setConfirmRemove(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="connections__hint">
              No cloud providers are available.
            </p>
          )}
        </section>
      )}

      <section className="connections__privacy">
        <span className="connections__number">02 / YOUR DATA</span>
        <h3>What is shared</h3>
        <p>
          With a cloud provider, your prompt, recent chat context, and live
          workspace summary are sent to it. Images are sent only after your
          confirmation. Pinned and matching local notes are shared only if you
          enable Share saved notes with cloud AI in Settings → Privacy.
        </p>
      </section>
    </div>
  );
}
