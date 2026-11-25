import { beforeEach, describe, expect, it } from 'vitest'
import { recallSigner, rememberSigners } from './lastSigners'

beforeEach(() => localStorage.clear())

describe('lastSigners', () => {
  it('recalls who a line was sent to on this form, else on any form', () => {
    rememberSigners('me', 'claim', { head: 'boss', acc: '' })
    expect(recallSigner('me', 'claim', 'head')).toBe('boss')
    expect(recallSigner('me', 'claim', 'acc')).toBe('')          // left for paper
    expect(recallSigner('me', 'other-form', 'head')).toBe('boss') // a form not sent before
    expect(recallSigner('me', 'claim', 'approver')).toBeUndefined()
  })

  it('keeps each person their own', () => {
    rememberSigners('me', 'claim', { head: 'boss' })
    expect(recallSigner('someone-else', 'claim', 'head')).toBeUndefined()
  })

  it('a form keeps its own pick over the one from another form', () => {
    rememberSigners('me', 'claim', { head: 'boss' })
    rememberSigners('me', 'travel', { head: 'other' })
    expect(recallSigner('me', 'claim', 'head')).toBe('boss')
  })
})
