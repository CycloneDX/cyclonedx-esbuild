/*!
This file is part of CycloneDX generator for esbuild.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.

SPDX-License-Identifier: Apache-2.0
Copyright (c) OWASP Foundation. All Rights Reserved.
*/

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { Builders, Factories } = require('@cyclonedx/cyclonedx-library/Contrib/FromNodePackageJson')
const license = require('@cyclonedx/cyclonedx-library/Contrib/License')
const { expect, it, jest } = require('@jest/globals')
const parse = require('spdx-expression-parse')

const { BomBuilder } = require('../dist/builders')
const { PackageUrlFactory } = require('../dist/factories')

it('reads each candidate once per BOM and reloads manifests on the next build', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cdx-'))
  const pkg = path.join(root, 'node_modules', 'demo')
  const manifest = path.join(pkg, 'package.json')
  const sub = path.join(pkg, 'lib', 'package.json')
  const nested = path.join(pkg, 'node_modules', 'child')
  const builder = new BomBuilder(
    new Builders.ComponentBuilder(new Factories.ExternalReferenceFactory(), new license.Factories.LicenseFactory(parse)),
    new PackageUrlFactory(),
    new license.Utils.LicenseEvidenceGatherer()
  )
  const logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn() }
  const read = jest.spyOn(fs, 'readFileSync')
  const decode = jest.spyOn(JSON, 'parse')
  try {
    fs.mkdirSync(path.dirname(sub), { recursive: true })
    fs.mkdirSync(nested, { recursive: true })
    fs.writeFileSync(sub, '{"type":"module"}')
    fs.writeFileSync(path.join(nested, 'package.json'), '{"name":"child","version":"2.0.0"}')
    const inputs = {}
    const output = {}
    for (const dir of ['lib', 'node_modules/child']) {
      for (const name of ['a.js', 'b.js', 'c.js']) {
        const file = 'node_modules/demo/' + dir + '/' + name
        fs.writeFileSync(path.join(root, file), '')
        inputs[file] = { imports: [], bytes: 1 }
        output[file] = { bytesInOutput: 1 }
      }
    }
    const meta = { inputs, outputs: { 'out.js': { inputs: output } } }
    for (const version of ['1.0.0', '1.1.0']) {
      const data = JSON.stringify({ name: 'demo', version })
      fs.writeFileSync(manifest, data)
      read.mockClear()
      decode.mockClear()
      const bom = builder.fromMetafile(meta, root, false, true, logger)
      expect(Array.from(bom.components, item => item.name + '@' + item.version).sort()).toEqual(['child@2.0.0', 'demo@' + version])
      for (const file of [manifest, sub, path.join(nested, 'package.json')]) {
        expect(read.mock.calls.filter(([name]) => name === file)).toHaveLength(1)
      }
      expect(decode.mock.calls.filter(([value]) => value === data)).toHaveLength(1)
    }
  } finally {
    decode.mockRestore()
    read.mockRestore()
    fs.rmSync(root, { recursive: true, force: true })
  }
})
