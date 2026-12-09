import { Command, InvalidArgumentError, Option } from 'commander'
import path from 'node:path'
import { config as databaseConfig, resolveCallerPath } from '@svghub/database/config'
import { runCommand } from '../commands/run.js'
import { retryErrorsCommand } from '../commands/retry-errors.js'
import { verifyCommand } from '../commands/verify.js'
import { importCommand } from '../commands/import.js'
import type { Options, Stage } from '../core/types.js'

interface CommandValues {
  limit?: number
  delay?: number
  timeout?: number
  retries?: number
  workers?: number
  stage?: Stage
  refresh?: boolean
  ignoreErrors?: boolean
}

function parseInteger(value: string): number {
  const normalized = value.trim()
  if (!/^[+-]?\d(?:_?\d)*$/.test(normalized)) throw new InvalidArgumentError('expected an integer')
  const parsed = Number(normalized.replaceAll('_', ''))
  if (!Number.isSafeInteger(parsed)) throw new InvalidArgumentError('expected a safe integer')
  return parsed
}

function parseFloatValue(value: string): number {
  const normalized = value.trim()
  if (!/^[+-]?(?:(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/.test(normalized))
    throw new InvalidArgumentError('expected a finite number')
  const parsed = Number(normalized)
  if (!Number.isFinite(parsed)) throw new InvalidArgumentError('expected a finite number')
  return parsed
}

function rangedInteger(min: number, max?: number): (value: string) => number {
  return value => {
    const parsed = parseInteger(value)
    if (parsed < min || (max !== undefined && parsed > max))
      throw new InvalidArgumentError(`expected an integer from ${min} to ${max ?? 'infinity'}`)
    return parsed
  }
}

function rangedFloat(min: number, inclusive: boolean): (value: string) => number {
  return value => {
    const parsed = parseFloatValue(value)
    if (inclusive ? parsed < min : parsed <= min)
      throw new InvalidArgumentError(
        `expected a number ${inclusive ? 'at least' : 'greater than'} ${min}`
      )
    return parsed
  }
}

function addRequestOptions(command: Command): Command {
  return command
    .addOption(
      new Option('--delay <seconds>', 'Seconds between requests')
        .argParser(rangedFloat(0, true))
        .default(0.3)
    )
    .addOption(
      new Option('--timeout <seconds>', 'Request timeout in seconds')
        .argParser(rangedFloat(0, false))
        .default(20)
    )
    .addOption(
      new Option('--retries <count>', 'Retries per request').argParser(rangedInteger(0)).default(3)
    )
    .addOption(
      new Option('--workers <count>', 'Parallel detail workers')
        .argParser(rangedInteger(1, 64))
        .default(16)
    )
}

function optionsFor(program: Command, command: Command, name: Options['command']): Options {
  const global = program.opts<{ output: string }>()
  const local = command.opts<CommandValues>()
  return {
    command: name,
    output: resolveCallerPath(global.output),
    limit: local.limit ?? 15,
    delay: local.delay ?? 0.3,
    timeout: local.timeout ?? 20,
    retries: local.retries ?? 3,
    workers: local.workers ?? 16,
    stage: local.stage ?? 'all',
    refresh: local.refresh ?? false,
    ignoreErrors: local.ignoreErrors ?? false,
  }
}

export function createProgram(): Command {
  const program = new Command()
    .name('spider')
    .description('Download and verify Iconfont collection and icon JSON')
    .option('--output <dir>', 'Output directory', path.join(databaseConfig.svgHome, 'downloads'))
    .exitOverride()

  const run = addRequestOptions(
    program
      .command('run', { isDefault: true })
      .description('Download collection listings, collection details, and icon details')
      .addOption(
        new Option('--limit <count>', 'Collections per page (1-15)')
          .argParser(rangedInteger(1, 15))
          .default(15)
      )
      .addOption(
        new Option('--stage <stage>', 'Crawl stage')
          .choices(['all', 'listings', 'collections', 'icons'])
          .default('all')
      )
      .option('--refresh', 'Refetch cached JSON files')
      .option('--ignore-errors', 'Skip IDs already listed in errors.json')
  )
  run.action(async () => {
    process.exitCode = await runCommand(optionsFor(program, run, 'run'))
  })

  const verify = program
    .command('verify')
    .description('Verify downloaded JSON without network requests')
  verify.action(() => {
    process.exitCode = verifyCommand(optionsFor(program, verify, 'verify'))
  })

  const retry = addRequestOptions(
    program.command('retry-errors').description('Retry failed icon details from errors.json')
  )
  retry.action(async () => {
    process.exitCode = await retryErrorsCommand(optionsFor(program, retry, 'retry-errors'))
  })

  const importer = program
    .command('import')
    .description('Rebuild SQLite and SVG files from downloaded collection and icon JSON')
    .option('--skip-deleted', 'Skip missing icons recorded as not found by Iconfont')
    .option('--skip-invalid-svg', 'Skip icons whose SVG data is invalid')
    .option(
      '--input <dir>',
      'Downloaded JSON directory',
      path.join(databaseConfig.svgHome, 'downloads')
    )
    .addOption(
      new Option('--workers <count>', 'Parallel SVG import workers')
        .argParser(rangedInteger(1, 64))
        .default(8)
    )
  importer.action(async () => {
    const local = importer.opts<{
      input: string
      workers: number
      skipDeleted?: boolean
      skipInvalidSvg?: boolean
    }>()
    process.exitCode = await importCommand(resolveCallerPath(local.input), local.workers, {
      skipDeleted: local.skipDeleted,
      skipInvalidSvg: local.skipInvalidSvg,
    })
  })

  return program
}
