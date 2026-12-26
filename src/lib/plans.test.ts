import { describe, expect, it } from 'vitest'
import { futureValue, monthsBetween, monthsToTarget, requiredMonthly } from './plans'

describe('plans', () => {
  it('sem juros é aritmética simples', () => {
    expect(futureValue(1000_00, 500_00, 0, 10)).toBe(6000_00)
    expect(requiredMonthly(6000_00, 1000_00, 0, 10)).toBe(500_00)
    expect(monthsToTarget(6000_00, 1000_00, 500_00, 0)).toBe(10)
  })

  it('aporte necessário e valor futuro são inversos', () => {
    const pmt = requiredMonthly(50_000_00, 5_000_00, 0.1, 36)
    expect(futureValue(5_000_00, pmt, 0.1, 36)).toBeGreaterThanOrEqual(50_000_00)
    expect(futureValue(5_000_00, pmt - 100, 0.1, 36)).toBeLessThan(50_000_00)
  })

  it('conta meses entre datas', () => {
    expect(monthsBetween('2026-01-15', '2026-07-15')).toBe(6)
    expect(monthsBetween('2026-01-15', '2026-07-14')).toBe(5)
    expect(monthsBetween('2026-07-15', '2026-01-15')).toBe(0)
  })
})
