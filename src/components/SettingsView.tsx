import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';

export function SettingsView() {
  const { userSettings, refreshProfile } = useAuth();
  const [preferredLanguage, setPreferredLanguage] = useState<'auto' | 'en' | 'ta'>(
    userSettings?.preferredLanguage || 'auto'
  );
  const [voiceAutoSpeak, setVoiceAutoSpeak] = useState<boolean>(
    userSettings?.voiceAutoSpeak || false
  );

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (userSettings) {
      setPreferredLanguage(userSettings.preferredLanguage);
      setVoiceAutoSpeak(userSettings.voiceAutoSpeak);
    }
  }, [userSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    setError(null);
    try {
      await apiRequest('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({
          preferredLanguage,
          voiceAutoSpeak,
        }),
      });
      await refreshProfile();
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-6 md:px-10">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-100">
            Workspace & Language Settings
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Configure multilingual conversation defaults and voice playback preferences.
          </p>
        </div>

        {error && (
          <div className="px-4 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-6">
          <div className="p-5 rounded-xl bg-[#101421] border border-slate-800/90 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-100">
              Language & Voice Preferences
            </h3>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Conversation Language Mode
              </label>
              <select
                value={preferredLanguage}
                onChange={(e) =>
                  setPreferredLanguage(e.target.value as 'auto' | 'en' | 'ta')
                }
                className="w-full sm:w-72 px-3 py-2 rounded-lg bg-[#090B12] border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="auto">Auto-Detect (English & தமிழ்)</option>
                <option value="en">English Only</option>
                <option value="ta">Tamil (தமிழ்)</option>
              </select>
              <p className="text-xs text-slate-500">
                Auto-Detect mirrors whether you write or speak in English, Tamil, or mixed Tanglish.
              </p>
            </div>

            <div className="pt-2 flex items-center justify-between gap-4 border-t border-slate-800/70">
              <div>
                <p className="text-sm font-medium text-slate-200">
                  Auto-Play AI Speech Responses
                </p>
                <p className="text-xs text-slate-500">
                  Automatically speak assistant replies aloud after each turn.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={voiceAutoSpeak}
                onClick={() => setVoiceAutoSpeak((v) => !v)}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                  voiceAutoSpeak ? 'bg-indigo-600' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    voiceAutoSpeak ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div>
              {savedNotice && (
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Settings saved to your profile</span>
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-sm font-medium text-white flex items-center gap-2 transition-all"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save Settings</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
