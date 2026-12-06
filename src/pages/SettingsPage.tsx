import { useState } from 'react';
import { providers } from '../llm/providers.js';
import { loadSettings, saveSettings, type ProviderId, type Settings } from '../settings.js';

export function SettingsPage({ onSaved }: { onSaved: (settings: Settings) => void }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [saved, setSaved] = useState(false);

  const updateKey = (id: ProviderId, value: string) => {
    setSaved(false);
    setSettings({ ...settings, keys: { ...settings.keys, [id]: value } });
  };
  const updateBase = (id: ProviderId, value: string) => {
    setSaved(false);
    setSettings({ ...settings, baseUrls: { ...settings.baseUrls, [id]: value } });
  };

  return (
    <main className="page">
      <p className="kicker">Settings</p>
      <h1>Free hosted mode, or your own key</h1>
      <p className="lede">
        Free (hosted) needs no key. It uses Clockstep’s model, with a daily limit. Keys for Advanced providers stay in this browser and are not written into the repo.
      </p>
      {new URLSearchParams(window.location.search).get('need') === 'key' && (
        <p className="banner">Add an API key for the provider you picked, or switch the default to Free (hosted).</p>
      )}
      <form
        className="settings"
        onSubmit={(event) => {
          event.preventDefault();
          saveSettings(settings);
          onSaved(settings);
          setSaved(true);
        }}
      >
        <div className="model-grid">
          <label>
            Default provider
            <select
              value={settings.defaultProvider}
              onChange={(event) => setSettings({ ...settings, defaultProvider: event.target.value as ProviderId })}
            >
              {providers.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grow">
            Default model id
            <input
              value={settings.defaultModel}
              placeholder="Leave blank to type one each time"
              onChange={(event) => setSettings({ ...settings, defaultModel: event.target.value })}
            />
          </label>
        </div>
        <label className="stack">
          End card line
          <input value={settings.endCard} maxLength={32} onChange={(event) => setSettings({ ...settings, endCard: event.target.value })} />
        </label>
        {providers.map((provider) => (
          <fieldset key={provider.id}>
            <legend>{provider.label}</legend>
            <p className="hint">{provider.corsNote}</p>
            {provider.id !== 'hosted' && (
              <>
                <label className="stack">
                  API key
                  <input
                    type="password"
                    autoComplete="off"
                    placeholder={provider.keyHint}
                    value={settings.keys[provider.id] ?? ''}
                    onChange={(event) => updateKey(provider.id, event.target.value)}
                  />
                </label>
                <label className="stack">
                  Base URL override
                  <input
                    placeholder={provider.defaultBaseUrl}
                    value={settings.baseUrls[provider.id] ?? ''}
                    onChange={(event) => updateBase(provider.id, event.target.value)}
                  />
                </label>
              </>
            )}
            <div className="suggestions">
              {provider.suggestions.map((suggestion) => (
                <button
                  type="button"
                  key={suggestion.id}
                  className="texty"
                  onClick={() => setSettings({ ...settings, defaultProvider: provider.id, defaultModel: suggestion.id })}
                >
                  {suggestion.id}
                  <span>{suggestion.note}</span>
                </button>
              ))}
            </div>
          </fieldset>
        ))}
        <button type="submit" className="primary">
          Save settings
        </button>
        {saved && <p className="status">Saved in this browser.</p>}
      </form>
    </main>
  );
}
