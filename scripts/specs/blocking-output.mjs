// What a spec run loads after the network guard (node --import, through NODE_OPTIONS): a spec file's process writes
// its output before it goes on. Left to node, what does not fit the pipe to the test runner is queued, and under
// --test-force-exit the process ends without waiting for the queue: reports would be lost from the log, a failing
// test's name and message among them. In a spec file's own process alone, since the reports are its: any other program
// a spec starts inherits NODE_OPTIONS too, and one that writes more than a pipe holds to a parent that does not read
// yet would wait for ever.
if (process.argv[1]?.endsWith('.spec.mjs')) for (const stream of [process.stdout, process.stderr]) stream._handle?.setBlocking?.(true)
