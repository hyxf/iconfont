/** Command-line entry point for Spider crawl, verification, retry, and import commands. */
import { CommanderError } from 'commander'
import { createProgram } from './cli/program.js'
import { log, message } from './core/json.js'

void createProgram()
  .parseAsync(process.argv)
  .catch(error => {
    if (error instanceof CommanderError) {
      process.exitCode = error.exitCode === 0 ? 0 : 2
      return
    }
    log('ERROR', message(error))
    process.exitCode = 1
  })
