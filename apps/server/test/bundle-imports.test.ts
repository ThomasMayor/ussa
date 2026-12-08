import { describe, expect, it } from 'vitest'
import { bundleImportProblems, importedPackages } from '../scripts/bundle-imports.ts'

const bundle = `import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { createHash } from "node:crypto";
import { z } from "zod/mini";
import * as fs from "fs";
export { start } from "./chunk.js";
import {
  readFile,
  writeFile
} from "fs-extra";
const lazy = await import("@fastify/compress");
// import { trap } from "not-an-import";
`

describe('importedPackages (server bundle check)', () => {
  it('lists the packages a bundle imports, statically, over several lines or dynamically, without builtins or relative files', () => {
    expect(importedPackages(bundle)).toEqual(['fastify', '@fastify/static', 'zod', 'fs-extra', '@fastify/compress'])
  })
})

describe('bundleImportProblems (server bundle check)', () => {
  it('accepts a bundle that imports only the declared production dependencies', () => {
    expect(
      bundleImportProblems(bundle, ['fastify', '@fastify/static', '@fastify/compress', 'zod', 'fs-extra']),
    ).toEqual([])
  })

  it('names every imported package that is not a production dependency', () => {
    expect(bundleImportProblems(`${bundle}import { XMLParser } from "fast-xml-parser";\n`, ['fastify', 'zod'])).toEqual(
      ['@fastify/static', 'fs-extra', '@fastify/compress', 'fast-xml-parser'],
    )
  })
})
