import { describe, expect, it } from 'vitest'
import { emptySettings, LLM_SETTINGS_KEY, loadSettings, parseStoredSettings } from '../../app/utils/llm-settings'
import { MODEL_PRESETS } from '../../shared/utils/llm'

function memoryStorage(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

describe('stored LLM settings with a retired model preset', () => {
  const retired = JSON.stringify({
    provider: 'anthropic',
    preset: 'claude-sonnet-4-5',
    customModel: 'my-model',
    apiKey: 'test-key-placeholder',
  })

  it('switches to the provider default and keeps the key and custom model', () => {
    const { settings, invalid } = parseStoredSettings(retired)
    expect(invalid).toBe(false)
    expect(settings).toEqual({
      provider: 'anthropic',
      preset: MODEL_PRESETS.anthropic[0],
      customModel: 'my-model',
      apiKey: 'test-key-placeholder',
    })
  })

  it('does not remove the stored value', () => {
    const storage = memoryStorage({ [LLM_SETTINGS_KEY]: retired })
    expect(loadSettings(() => storage).apiKey).toBe('test-key-placeholder')
    expect(storage.data.has(LLM_SETTINGS_KEY)).toBe(true)
  })

  it('keeps a preset that is still listed', () => {
    const preset = MODEL_PRESETS.openai[1]
    const raw = JSON.stringify({ provider: 'openai', preset, customModel: '', apiKey: '' })
    expect(parseStoredSettings(raw).settings.preset).toBe(preset)
  })
})

describe('stored LLM settings that do not match the shape (Req 11.7)', () => {
  it.each([
    ['an unknown provider', { provider: 'other', preset: 'x', customModel: '', apiKey: '' }],
    ['a missing field', { provider: 'anthropic', preset: 'x', customModel: '' }],
    ['a non-string field', { provider: 'anthropic', preset: 1, customModel: '', apiKey: '' }],
  ])('gives empty settings for %s and removes the value', (_name, value) => {
    const storage = memoryStorage({ [LLM_SETTINGS_KEY]: JSON.stringify(value) })
    expect(loadSettings(() => storage)).toEqual(emptySettings())
    expect(storage.data.has(LLM_SETTINGS_KEY)).toBe(false)
  })
})

it('defaults to claude-haiku-5-5 for Anthropic', () => {
  expect(emptySettings().preset).toBe('claude-haiku-5-5')
})
