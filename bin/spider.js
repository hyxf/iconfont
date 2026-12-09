#!/usr/bin/env node

import('../dist/spider/cli.js').catch(error => {
  console.error(error)
  process.exitCode = 1
})
