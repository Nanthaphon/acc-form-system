import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { addNewDoc, clearNewDocs, readNewDocs, useNewDocCount } from './newDocs'

beforeEach(() => localStorage.clear())

function Count({ uid }: { uid: string }) {
  return <span>{useNewDocCount(uid)}</span>
}

describe('newDocs — the count on the ประวัติ menu', () => {
  it('counts each document saved, once, until the history is opened', () => {
    render(<Count uid="me" />)
    expect(screen.getByText('0')).toBeInTheDocument()
    act(() => { addNewDoc('me', 'a'); addNewDoc('me', 'b'); addNewDoc('me', 'a') })
    expect(screen.getByText('2')).toBeInTheDocument()
    act(() => clearNewDocs('me'))
    expect(screen.getByText('0')).toBeInTheDocument()
  })

  it('keeps each person their own', () => {
    addNewDoc('me', 'a')
    expect(readNewDocs('someone-else')).toEqual([])
  })
})
