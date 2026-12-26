import { describe, expect, it } from 'vitest'
import { THRESHOLDS, classify, nearestBorder } from './social'

describe('classify', () => {
  it.each([
    [900, 'populaires'],
    [1747.99, 'populaires'],
    [1748, 'moyennes_inferieures'],
    [1832, 'moyennes_inferieures'],
    [2227.99, 'moyennes_inferieures'],
    [2228, 'moyennes'],
    [3231.99, 'moyennes'],
    [3232, 'aisees'],
    [4455.99, 'aisees'],
    [4456, 'riches'],
  ])('%s €/mês → %s', (value, key) => expect(classify(value).key).toBe(key))

  it('avisa quando está abaixo da linha de pobreza', () => {
    expect(classify(THRESHOLDS.pauvrete - 1).hint).toMatch(/abaixo da linha de pobreza/)
    expect(classify(THRESHOLDS.pauvrete + 1).hint).toMatch(/acima da linha de pobreza/)
  })
})

describe('nearestBorder', () => {
  it('detecta a fronteira próxima, em qualquer lado', () => {
    expect(nearestBorder(1832)).toMatchObject({ limit: 1748, distance: 84 })
    expect(nearestBorder(1700)).toMatchObject({ limit: 1748, distance: 48 })
    expect(nearestBorder(3300)).toMatchObject({ limit: 3232 })
  })
  it('nada por perto', () => expect(nearestBorder(2500)).toBeNull())
})
