import { describe, it, expect } from 'vitest'
import { stripSecrets, pickSecrets, hasSecrets, keepDeviceSecrets } from './secrets.js'
import { mergeStates, differsFromRemote, prepareImport } from './merge.js'

const at = '2026-12-20T10:00:00.000Z'
const later = '2026-12-21T10:00:00.000Z'

const withKeys = (gemini, perenual, extra = {}) => ({
  plants: [],
  customCatalog: [],
  settings: { geminiKey: gemini, perenualKey: perenual, reminderHour: 9, ...extra },
  settingsFieldAt: { geminiKey: at, perenualKey: at, reminderHour: at },
  settingsUpdatedAt: at,
})

describe('stripSecrets', () => {
  it('removes both keys and their stamps, keeps other settings', () => {
    const s = stripSecrets(withKeys('g-1', 'p-1'))
    expect(s.settings).toEqual({ reminderHour: 9 })
    expect(s.settingsFieldAt).toEqual({ reminderHour: at })
    expect(hasSecrets(s)).toBe(false)
  })

  it('does not touch the original state', () => {
    const orig = withKeys('g-1', 'p-1')
    stripSecrets(orig)
    expect(orig.settings.geminiKey).toBe('g-1')
  })

  it('leaves no key anywhere in the serialized payload', () => {
    const json = JSON.stringify({ state: stripSecrets(withKeys('g-secret', 'p-secret')) })
    expect(json).not.toContain('g-secret')
    expect(json).not.toContain('p-secret')
    expect(json).not.toContain('geminiKey')
    expect(json).not.toContain('perenualKey')
  })

  it('copes with missing settings', () => {
    expect(stripSecrets({ plants: [] })).toEqual({ plants: [] })
    expect(stripSecrets(null)).toBe(null)
  })
})

describe('pickSecrets', () => {
  it('ignores empty and blank keys', () => {
    expect(pickSecrets({ geminiKey: '', perenualKey: '  ' })).toEqual({})
    expect(pickSecrets({ geminiKey: 'g', perenualKey: '' })).toEqual({ geminiKey: 'g' })
    expect(pickSecrets(undefined)).toEqual({})
  })
})

describe('keepDeviceSecrets', () => {
  it("keeps this device's keys over the incoming ones", () => {
    const out = keepDeviceSecrets(withKeys('remote-g', 'remote-p'), { geminiKey: 'mine-g', perenualKey: 'mine-p' }, { geminiKey: 'remote-g', perenualKey: 'remote-p' })
    expect(out.settings.geminiKey).toBe('mine-g')
    expect(out.settings.perenualKey).toBe('mine-p')
  })

  it('takes an incoming key once when the device has none', () => {
    const out = keepDeviceSecrets(withKeys('remote-g', ''), { geminiKey: '' }, { geminiKey: 'remote-g' })
    expect(out.settings.geminiKey).toBe('remote-g')
    expect(out.settings.perenualKey).toBe('')
  })

  it('drops the stamps so a key never wins a merge on another device', () => {
    const out = keepDeviceSecrets(withKeys('g', 'p'), {}, {})
    expect(out.settingsFieldAt).toEqual({ reminderHour: at })
  })
})

describe('sync round trip', () => {
  it('a remote file that still has keys counts as changed, so it gets rewritten without them', () => {
    const remote = withKeys('old-g', 'old-p')
    const local = withKeys('new-g', 'new-p')
    const { state: merged } = mergeStates(local, remote)
    const kept = keepDeviceSecrets(merged, local.settings, remote.settings)
    expect(kept.settings.geminiKey).toBe('new-g')
    expect(differsFromRemote(stripSecrets(kept), remote)).toBe(true)
    const uploaded = JSON.stringify(stripSecrets(kept))
    expect(uploaded).not.toContain('new-g')
    expect(uploaded).not.toContain('old-g')
  })

  it('a newer remote key stamp cannot overwrite the device key', () => {
    const remote = { ...withKeys('old-g', 'old-p'), settingsFieldAt: { geminiKey: later, perenualKey: later }, settingsUpdatedAt: later }
    const local = withKeys('new-g', 'new-p')
    const { state: merged } = mergeStates(local, remote)
    const kept = keepDeviceSecrets(merged, local.settings, remote.settings)
    expect(kept.settings.geminiKey).toBe('new-g')
    expect(kept.settings.perenualKey).toBe('new-p')
  })

  it('a clean remote file is not rewritten just because the device has keys', () => {
    const local = withKeys('g', 'p')
    const remote = stripSecrets(local)
    const { state: merged } = mergeStates(local, remote)
    const kept = keepDeviceSecrets(merged, local.settings, remote.settings)
    expect(differsFromRemote(stripSecrets(kept), remote)).toBe(false)
  })
})

describe('restoring a backup', () => {
  it('keeps the device keys and stamps nothing for them', () => {
    const backup = withKeys('backup-g', 'backup-p')
    const current = withKeys('mine-g', '')
    const prepared = prepareImport(stripSecrets(backup), current, later)
    expect(prepared.settingsFieldAt).toEqual({ reminderHour: later })
    const kept = keepDeviceSecrets(prepared, current.settings, backup.settings)
    expect(kept.settings.geminiKey).toBe('mine-g')
    expect(kept.settings.perenualKey).toBe('backup-p')
  })
})
