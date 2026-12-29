import test from 'node:test'
import assert from 'node:assert/strict'
import { FACTORY_LOCALE_MESSAGES } from '../src/ui/locale.ts'
import { relativeAge } from '../src/ui/run/relativeAge.ts'
import {
  PROMPT_TEMPLATES,
  promptScaffold,
  promptTemplateById,
} from '../src/ui/work-item/promptTemplates.ts'

/** Minimal stand-in for the DSH locale translator, reading the shipped dictionaries. */
function translator(locale) {
  const dict = FACTORY_LOCALE_MESSAGES[locale]

  return (key, params) => {
    const template = dict[key] ?? key

    if (params === undefined) return template

    return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
  }
}

test('prompt templates expose the free-form and basic authoring aids in both locales', () => {
  assert.deepEqual(PROMPT_TEMPLATES.map(template => template.id), ['freeform', 'basic'])
  assert.equal(Object.isFrozen(PROMPT_TEMPLATES), true)

  for (const template of PROMPT_TEMPLATES) {
    for (const locale of ['en', 'zh']) {
      const dict = FACTORY_LOCALE_MESSAGES[locale]

      assert.ok(Object.hasOwn(dict, template.labelKey), `${template.labelKey} in ${locale}`)
      assert.ok(Object.hasOwn(dict, template.descriptionKey), `${template.descriptionKey} in ${locale}`)

      if (template.scaffoldKey !== null) {
        assert.ok(Object.hasOwn(dict, template.scaffoldKey), `${template.scaffoldKey} in ${locale}`)
      }
    }
  }

  assert.equal(promptTemplateById('basic').id, 'basic')
  assert.equal(promptTemplateById('freeform').id, 'freeform')
  assert.equal(promptTemplateById('anything-else').id, 'freeform')
})

test('the Basic scaffold comes from the active locale and Free-form inserts nothing', () => {
  const en = translator('en')
  const zh = translator('zh')

  assert.equal(promptScaffold('freeform', en), null)
  assert.equal(promptScaffold('freeform', zh), null)
  assert.equal(promptScaffold('basic', en), '## Overview\n\n## Requirements\n- \n\n## Constraints\n- ')
  assert.equal(promptScaffold('basic', zh), '## 概述\n\n## 需求\n- \n\n## 约束\n- ')
})

test('relativeAge reports just now, minutes, hours, and days in both locales', () => {
  const en = translator('en')
  const zh = translator('zh')
  const now = Date.now()

  assert.equal(relativeAge(now - 20_000, en), 'just now')
  assert.equal(relativeAge(now - 5 * 60_000, en), '5m ago')
  assert.equal(relativeAge(now - 2 * 3_600_000, en), '2h ago')
  assert.equal(relativeAge(now - 3 * 86_400_000, en), '3d ago')

  assert.equal(relativeAge(now - 20_000, zh), '刚刚')
  assert.equal(relativeAge(now - 5 * 60_000, zh), '5 分钟前')
  assert.equal(relativeAge(now - 2 * 3_600_000, zh), '2 小时前')
  assert.equal(relativeAge(now - 3 * 86_400_000, zh), '3 天前')

  assert.equal(relativeAge(now + 60_000, en), 'just now', 'future timestamps clamp to just now')
})
