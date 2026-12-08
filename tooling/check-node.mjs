import { readFileSync } from 'node:fs'
import process from 'node:process'

export function nodeVersionProblem(runningVersion, nvmrcText) {
  const wantedMajor = nvmrcText.trim().replace(/^v/, '').split('.')[0]
  const runningMajor = runningVersion.replace(/^v/, '').split('.')[0]

  if (wantedMajor === runningMajor) {
    return undefined
  }

  return `Node ${runningVersion} is running; this repository needs Node ${wantedMajor} (.nvmrc). Run \`nvm use\`.\n`
}

if (import.meta.filename === process.argv[1]) {
  const nvmrcText = readFileSync(new URL('../.nvmrc', import.meta.url), 'utf8')
  const problem = nodeVersionProblem(process.version, nvmrcText)

  if (problem !== undefined) {
    process.stderr.write(problem)
    process.exitCode = 1
  }
}
