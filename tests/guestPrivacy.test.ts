/**
 * Source guards for the family side of guests: a parent page may use only the
 * shared rows. The database refuses the rest anyway (migration 0032); this
 * keeps a mistake from being written in the first place.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const PARENT_FILES = [
  ...readdirSync(new URL('../src/pages/parent/', import.meta.url)).map((name) => `src/pages/parent/${name}`),
  'src/components/ParentGuests.tsx',
  'src/lib/useFamilyScope.ts',
]

void describe('guests on the family side', () => {
  for (const file of PARENT_FILES) {
    void it(`${file} never touches the owner's guest details`, () => {
      assert.doesNotMatch(read(file), /guestPrivate|guestCorrections|GuestPrice|guestMoney|GuestEditor|GuestLogEditor/)
    })
  }

  void it('never passes an incident to a guest log', () => {
    // Exactly these two props: nothing named incident, and no spread that could carry one.
    assert.deepEqual(read('src/components/ParentGuests.tsx').match(/<GuestLogCard[^>]*>/g), ['<GuestLogCard guest={guest} log={log} />'])
  })
})
