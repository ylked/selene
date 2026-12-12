import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChipGroup, RadioChips } from './Chips'

afterEach(cleanup)

describe('chips', () => {
  it('toggles checkbox chips', () => {
    const onChange = vi.fn()
    render(<ChipGroup legend="Symptoms" name="s" prefix="symptom" options={['cramps', 'acne'] as const} value={['acne']} onChange={onChange} />)
    expect(screen.getByRole('group', { name: 'Symptoms' })).toBeTruthy()
    expect((screen.getByLabelText('Acné') as HTMLInputElement).checked).toBe(true)
    fireEvent.click(screen.getByLabelText('Crampes'))
    expect(onChange).toHaveBeenCalledWith(['acne', 'cramps'])
  })

  it('offers an explicit none choice for radios', () => {
    const onChange = vi.fn()
    render(<RadioChips legend="Flow" name="f" prefix="flow" options={['light', 'heavy'] as const} value="light" onChange={onChange} />)
    fireEvent.click(screen.getByLabelText('Aucun'))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('renders user text as text, never as HTML', () => {
    render(<ChipGroup legend={'<img src=x onerror=alert(1)>'} name="x" prefix="symptom" options={[] as const} value={[]} onChange={() => {}} />)
    expect(document.querySelector('img')).toBeNull()
  })
})
