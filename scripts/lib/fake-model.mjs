// A scripted stand-in for the model, in the API's streaming format. It costs nothing, and lets
// the real engine run real tools with no model behind it.
//
// `openAfterTool` keeps the response open that many milliseconds after a tool_use block has
// ended, as a real one stays open while the model writes on. The engine starts a tool once its
// block has ended, so with this the response ends with its tool already under way.
export async function sse(res, blocks, stopReason, { openAfterTool = 0 } = {}) {
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`)
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  send('message_start', { message: { id: 'msg_fake', type: 'message', role: 'assistant', model: 'claude-fake', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } })
  for (const [index, block] of blocks.entries()) {
    if (block.type === 'text') {
      send('content_block_start', { index, content_block: { type: 'text', text: '' } })
      send('content_block_delta', { index, delta: { type: 'text_delta', text: block.text } })
    } else {
      send('content_block_start', { index, content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} } })
      send('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } })
    }
    send('content_block_stop', { index })
    if (block.type !== 'text' && openAfterTool > 0) await new Promise(done => setTimeout(done, openAfterTool))
  }
  send('message_delta', { delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 1 } })
  send('message_stop', {})
  res.end()
}

export const bashInBackground = (id, command, description) =>
  ({ type: 'tool_use', id, name: 'Bash', input: { command, description, run_in_background: true } })

// Each line the command prints is one event of the monitor, which the engine ends at its deadline.
export const monitor = (id, command, description, deadlineMs = 60000) =>
  ({ type: 'tool_use', id, name: 'Monitor', input: { command, description, timeout_ms: deadlineMs } })
