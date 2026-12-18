import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Tv,
} from 'lucide-react';
import {
  DEFAULT_API_KEYS,
  DEFAULT_PREFERENCES,
  useAppStore,
} from '../store/useAppStore';
import type {
  ApiKeys,
  ApiProviderKey,
  CountryCode,
} from '../types/models';
import { COUNTRY_OPTIONS, STREAMING_PROVIDERS } from '../utils/constants';

interface ApiKeyFieldConfig {
  key: ApiProviderKey;
  id: string;
  label: string;
  placeholder: string;
  description: string;
}

const API_KEY_FIELDS: readonly ApiKeyFieldConfig[] = [
  {
    key: 'tmdb',
    id: 'api-key-tmdb',
    label: 'TMDB API Key or Read Access Token',
    placeholder: 'Enter your TMDB v3 API key or v4 token',
    description:
      'Used to fetch film metadata, posters, and YouTube trailer links. This product uses the TMDB API but is not endorsed or certified by TMDB.',
  },
  {
    key: 'omdb',
    id: 'api-key-omdb',
    label: 'OMDb API Key',
    placeholder: 'Enter your OMDb API key',
    description:
      'Optional. Used for IMDb and Rotten Tomatoes ratings (free keys are limited to 1,000 requests per day).',
  },
  {
    key: 'justWatch',
    id: 'api-key-justwatch',
    label: 'JustWatch / Watchmode API Key',
    placeholder: 'Enter your JustWatch or Watchmode API key',
    description:
      'Used to look up real-time streaming availability for your chosen region.',
  },
];

const INITIAL_VISIBILITY: Record<ApiProviderKey, boolean> = {
  tmdb: false,
  omdb: false,
  justWatch: false,
};

export default function Settings() {
  const storedApiKeys = useAppStore((state) => state.apiKeys);
  const storedPreferences = useAppStore((state) => state.preferences);
  const setApiKeys = useAppStore((state) => state.setApiKeys);
  const setCountry = useAppStore((state) => state.setCountry);
  const setStreamingServices = useAppStore(
    (state) => state.setStreamingServices
  );
  const clearApiKeys = useAppStore((state) => state.clearApiKeys);
  const resetPreferences = useAppStore((state) => state.resetPreferences);

  const [draftApiKeys, setDraftApiKeys] = useState<ApiKeys>(storedApiKeys);
  const [draftCountry, setDraftCountry] = useState<CountryCode>(
    storedPreferences.country
  );
  const [draftPreferWikidataArtwork, setDraftPreferWikidataArtwork] =
    useState<boolean>(storedPreferences.preferWikidataArtwork);
  const [draftServices, setDraftServices] = useState<string[]>(
    storedPreferences.streamingServices
  );
  const [visibleKeys, setVisibleKeys] =
    useState<Record<ApiProviderKey, boolean>>(INITIAL_VISIBILITY);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraftApiKeys(storedApiKeys);
  }, [storedApiKeys]);

  useEffect(() => {
    setDraftCountry(storedPreferences.country);
    setDraftPreferWikidataArtwork(storedPreferences.preferWikidataArtwork);
    setDraftServices(storedPreferences.streamingServices);
  }, [storedPreferences]);

  // Warn about unsaved changes
  useEffect(() => {
    const hasChanges =
      JSON.stringify(draftApiKeys) !== JSON.stringify(storedApiKeys) ||
      draftCountry !== storedPreferences.country ||
      draftPreferWikidataArtwork !== storedPreferences.preferWikidataArtwork ||
      JSON.stringify(draftServices) !==
        JSON.stringify(storedPreferences.streamingServices);

    if (hasChanges) {
      const handleBeforeUnload = (e: BeforeUnloadEvent) => {
        e.preventDefault();
        e.returnValue = '';
      };
      window.addEventListener('beforeunload', handleBeforeUnload);
      return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }
  }, [
    draftApiKeys,
    draftCountry,
    draftPreferWikidataArtwork,
    draftServices,
    storedApiKeys,
    storedPreferences,
  ]);

  const handleApiKeyChange = (provider: ApiProviderKey, value: string) => {
    setStatusMessage(null);
    setDraftApiKeys((prev) => ({
      ...prev,
      [provider]: value,
    }));
  };

  const toggleKeyVisibility = (provider: ApiProviderKey) => {
    setVisibleKeys((prev) => ({
      ...prev,
      [provider]: !prev[provider],
    }));
  };

  const handleServiceToggle = (serviceId: string) => {
    setStatusMessage(null);
    setDraftServices((prev) =>
      prev.includes(serviceId)
        ? prev.filter((id) => id !== serviceId)
        : [...prev, serviceId]
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const trimmedKeys: ApiKeys = {
      tmdb: draftApiKeys.tmdb.trim(),
      omdb: draftApiKeys.omdb.trim(),
      justWatch: draftApiKeys.justWatch.trim(),
    };

    setApiKeys(trimmedKeys);
    setCountry(draftCountry);
    useAppStore.getState().setPreferWikidataArtwork(draftPreferWikidataArtwork);
    setStreamingServices(draftServices);
    setDraftApiKeys(trimmedKeys);
    setStatusMessage('Settings saved locally to your browser.');
  };

  const handleReset = () => {
    clearApiKeys();
    resetPreferences();
    setDraftApiKeys({ ...DEFAULT_API_KEYS });
    setDraftCountry(DEFAULT_PREFERENCES.country);
    setDraftPreferWikidataArtwork(DEFAULT_PREFERENCES.preferWikidataArtwork);
    setDraftServices([...DEFAULT_PREFERENCES.streamingServices]);
    setVisibleKeys(INITIAL_VISIBILITY);
    setStatusMessage('Settings reset to defaults.');
  };

  return (
    <section className="max-w-3xl mx-auto py-6 space-y-6">
      <header className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-2">
        <h1 className="text-3xl font-bold text-slate-900">Settings</h1>
        <p className="text-slate-600">
          Manage your external API credentials, region, and preferred streaming
          services.
        </p>
      </header>

      <div className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
        <ShieldCheck
          className="w-5 h-5 text-blue-600 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="space-y-1">
          <p className="font-medium">Client-side storage only</p>
          <p className="text-blue-800">
            Your API keys and preferences are stored exclusively in your
            browser's{' '}
            <code className="font-mono text-xs bg-blue-100 px-1 py-0.5 rounded">
              localStorage
            </code>{' '}
            and are never transmitted to a match-the-reel server. Public SPARQL
            discovery endpoints (Wikidata / DBpedia) do not require an API key.
          </p>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <fieldset className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-5">
          <legend className="flex items-center gap-2 px-2 text-lg font-semibold text-slate-900">
            <KeyRound className="w-5 h-5 text-slate-600" aria-hidden="true" />
            <span>API Credentials</span>
          </legend>

          {API_KEY_FIELDS.map((field) => {
            const isVisible = visibleKeys[field.key];
            return (
              <div key={field.key} className="space-y-1.5">
                <label
                  htmlFor={field.id}
                  className="block text-sm font-medium text-slate-800"
                >
                  {field.label}
                </label>
                <div className="flex gap-2">
                  <input
                    id={field.id}
                    name={field.key}
                    type={isVisible ? 'text' : 'password'}
                    value={draftApiKeys[field.key]}
                    onChange={(event) =>
                      handleApiKeyChange(field.key, event.target.value)
                    }
                    placeholder={field.placeholder}
                    autoComplete="off"
                    spellCheck={false}
                    aria-describedby={`${field.id}-hint`}
                    className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => toggleKeyVisibility(field.key)}
                    aria-label={
                      isVisible
                        ? `Hide ${field.label}`
                        : `Show ${field.label}`
                    }
                    aria-pressed={isVisible}
                    className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    {isVisible ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <p id={`${field.id}-hint`} className="text-xs text-slate-500">
                  {field.description}
                </p>
              </div>
            );
          })}
        </fieldset>

        <fieldset className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-6">
          <legend className="flex items-center gap-2 px-2 text-lg font-semibold text-slate-900">
            <MapPin className="w-5 h-5 text-slate-600" aria-hidden="true" />
            <span>Location & Streaming Preferences</span>
          </legend>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-1.5">
              <label
                htmlFor="country-select"
                className="block text-sm font-medium text-slate-800"
              >
                Region / Country
              </label>
              <select
                id="country-select"
                name="country"
                value={draftCountry}
                onChange={(event) => {
                  setStatusMessage(null);
                  setDraftCountry(event.target.value as CountryCode);
                }}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                {COUNTRY_OPTIONS.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.name}
                  </option>
                ))}
              </select>
              <p className="text-xs text-slate-500">
                Used to localise streaming availability results.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="prefer-wikidata-artwork"
                className="block text-sm font-medium text-slate-800"
              >
                Artwork Preference
              </label>
              <label
                htmlFor="prefer-wikidata-artwork"
                className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-sm cursor-pointer transition-colors h-[42px] ${
                  draftPreferWikidataArtwork
                    ? 'border-blue-500 bg-blue-50 text-slate-900 font-medium'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <input
                  id="prefer-wikidata-artwork"
                  type="checkbox"
                  checked={draftPreferWikidataArtwork}
                  onChange={(e) => {
                    setStatusMessage(null);
                    setDraftPreferWikidataArtwork(e.target.checked);
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Prefer Wikidata Artwork</span>
              </label>
              <p className="text-xs text-slate-500">
                When enabled, we use Wikidata images as the primary source.
                When disabled, we attempt to fetch thumbnails from DBpedia
                as a fallback/alternative.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Tv className="w-4 h-4 text-slate-600" aria-hidden="true" />
              <span className="text-sm font-medium text-slate-800">
                Places Available (Preferred Streaming Services)
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Select the streaming platforms you subscribe to or wish to
              prioritise.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {STREAMING_PROVIDERS.map((provider) => {
                const checked = draftServices.includes(provider.id);
                const checkboxId = `provider-${provider.id}`;
                return (
                  <label
                    key={provider.id}
                    htmlFor={checkboxId}
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm cursor-pointer transition-colors ${
                      checked
                        ? 'border-blue-500 bg-blue-50 text-slate-900 font-medium'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      id={checkboxId}
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleServiceToggle(provider.id)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>{provider.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Reset to Defaults</span>
          </button>

          <button
            type="submit"
            className="inline-flex items-center rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            Save Settings
          </button>
        </div>
      </form>
    </section>
  );
}
