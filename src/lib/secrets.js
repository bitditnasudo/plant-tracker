// API keys stay on the device that holds them.
//
// The Gemini and Perenual keys sit in state.settings so the components can
// read them like any other setting, but they must never leave this device:
// not in the Drive sync file, not in the daily snapshots copied from it, and
// not in a JSON export. Everything that serializes state for Drive or for a
// download goes through stripSecrets(); everything that takes state in from
// Drive or a backup puts this device's own keys back with keepDeviceSecrets().

export const SECRET_KEYS = ['geminiKey', 'perenualKey']

const without = (obj, keys) => {
  if (!obj || typeof obj !== 'object') return obj
  const out = { ...obj }
  for (const k of keys) delete out[k]
  return out
}

// A copy of the app state with the keys (and their merge stamps) removed.
export function stripSecrets(state) {
  if (!state || typeof state !== 'object') return state
  const out = { ...state }
  if (state.settings) out.settings = without(state.settings, SECRET_KEYS)
  if (state.settingsFieldAt) out.settingsFieldAt = without(state.settingsFieldAt, SECRET_KEYS)
  return out
}

// The non-empty keys in a settings object.
export function pickSecrets(settings) {
  const out = {}
  for (const k of SECRET_KEYS) {
    const v = settings?.[k]
    if (typeof v === 'string' && v.trim()) out[k] = v
  }
  return out
}

// Does this state still carry a key? (Used to clean an old sync file.)
export const hasSecrets = state => Object.keys(pickSecrets(state?.settings)).length > 0

// Put the device's keys back onto state that came from Drive or a backup.
// The device's own key always wins. A key that only the incoming copy has is
// taken once, so a device that relied on an older synced key keeps working
// after this change; it is never uploaded again.
export function keepDeviceSecrets(state, deviceSettings, incomingSettings) {
  const stripped = stripSecrets(state)
  const keys = { ...pickSecrets(incomingSettings), ...pickSecrets(deviceSettings) }
  const settings = { ...(stripped.settings || {}) }
  for (const k of SECRET_KEYS) settings[k] = keys[k] || ''
  return { ...stripped, settings }
}
