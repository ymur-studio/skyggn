import assert from 'node:assert/strict'
import { test } from 'node:test'

import { sse } from '../lib/fake-model.mjs'

// Stands in for the HTTP response: the events written to it, when each was, and whether it ended.
function response() {
  const res = {
    events: [],
    isEnded: false,
    writeHead() {},
    write(chunk) {
      res.events.push({ name: /^event: (\S+)/.exec(chunk)?.[1], at: performance.now() })
    },
    end() {
      res.isEnded = true
    },
  }
  return res
}

const names = res => res.events.map(event => event.name)
const TOOL = { type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'ls' } }
const UP_TO_THE_TOOL = ['message_start', 'content_block_start', 'content_block_delta', 'content_block_stop']
const THE_END = ['message_delta', 'message_stop']

test('a response is sent whole at once, unless it is told to stay open after a tool block', async () => {
  // The checks that send a response do not wait for it, so it must be over when the call returns.
  const plain = response()
  sse(plain, [TOOL], 'tool_use')
  assert.equal(plain.isEnded, true)
  assert.deepEqual(names(plain), [...UP_TO_THE_TOOL, ...THE_END])

  // Told to stay open: the tool block is whole, which is when the engine starts the tool, and
  // the response's end comes only after the wait.
  const open = response()
  const sent = sse(open, [TOOL], 'tool_use', { openAfterTool: 80 })
  assert.equal(open.isEnded, false)
  assert.deepEqual(names(open), UP_TO_THE_TOOL)
  await sent
  assert.equal(open.isEnded, true)
  assert.deepEqual(names(open), [...UP_TO_THE_TOOL, ...THE_END])
  const [blockEnd, messageEnd] = [open.events[3].at, open.events[4].at]
  assert.ok(messageEnd - blockEnd >= 70, `the response ended ${messageEnd - blockEnd} ms after its tool block`)

  // Only a tool block is waited after: a response of text alone has no tool to start.
  const text = response()
  sse(text, [{ type: 'text', text: 'ok' }], 'end_turn', { openAfterTool: 80 })
  assert.equal(text.isEnded, true)
})
