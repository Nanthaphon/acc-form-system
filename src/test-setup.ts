import '@testing-library/jest-dom'
import { afterEach } from 'vitest'

// What a list remembers of where it was left lives in sessionStorage
// (shared/rememberedView). Each test starts from a list nobody has used.
afterEach(() => { try { sessionStorage.clear() } catch { /* a test that blocks storage */ } })
