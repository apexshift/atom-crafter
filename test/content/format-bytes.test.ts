// @vitest-environment node

import * as csvFormat from '../../electron/formats/csv.ts';
import * as frontmatterFormat from '../../electron/formats/frontmatter.ts';
import * as jsonFormat from '../../electron/formats/json.ts';
import * as ndjsonFormat from '../../electron/formats/ndjson.ts';
import { transplant } from '../../electron/formats/transplant.ts';
import * as tomlFormat from '../../electron/formats/toml.ts';
import * as yamlFormat from '../../electron/formats/yaml.ts';

const jsonSrc = '{\n  "$schema": "./schema.json",\n  "title": "Old",\n  "draft": false\n}\n';
const yamlSrc = 'title: Old\n# keep\nanswer: |\n  line\nitems: [1, 2]\n';
const tomlSrc = '# header\nlimits = { projects = 1, seats = 2 }\n\n[team]\nname = "Ada"\n';
const csvSrc = 'name,role\n"Ada",admin\nGrace,editor\n';
const ndjsonSrc = '{"id":1,"open":true}\n\n{"id":2,"open":true}\n';
const frontmatterSrc = '---\ntitle: Old\n---\nBody stays.\n';

describe('format bytes', () => {
  test('json replaces one value and leaves the rest of the file', () => {
    expect(jsonFormat.applyEdits(jsonSrc, [])).toBe(jsonSrc);
    expect(jsonFormat.applyEdits(jsonSrc, [{ path: ['title'], value: 'New' }])).toBe(
      '{\n  "$schema": "./schema.json",\n  "title": "New",\n  "draft": false\n}\n',
    );
    expect(jsonFormat.parseData(jsonSrc)).toEqual({
      $schema: './schema.json',
      title: 'Old',
      draft: false,
    });
  });

  test('yaml keeps a comment and quotes a scalar that would break the file', () => {
    expect(yamlFormat.applyEdits(yamlSrc, [])).toBe(yamlSrc);
    expect(yamlFormat.applyEdits(yamlSrc, [{ path: ['title'], value: 'New' }])).toBe(
      'title: New\n# keep\nanswer: |\n  line\nitems: [1, 2]\n',
    );
    expect(yamlFormat.applyEdits('title: Old\n', [{ path: ['note'], value: 'draft: true' }])).toBe(
      'title: Old\nnote: "draft: true"\n',
    );
    expect(yamlFormat.parseData(yamlSrc)).toEqual({
      title: 'Old',
      answer: 'line\n',
      items: [1, 2],
    });
  });

  test('toml patches a value inside an inline table', () => {
    expect(tomlFormat.applyEdits(tomlSrc, [{ path: ['limits', 'projects'], value: 3 }])).toBe(
      '# header\nlimits = { projects = 3, seats = 2 }\n\n[team]\nname = "Ada"\n',
    );
    expect(tomlFormat.parseData(tomlSrc)).toEqual({
      limits: { projects: 1, seats: 2 },
      team: { name: 'Ada' },
    });
  });

  test('csv rewrites the edited cell and keeps a quoted neighbour', () => {
    expect(csvFormat.applyEdits(csvSrc, [{ path: [0, 'role'], value: 'owner' }])).toBe(
      'name,role\n"Ada",owner\nGrace,editor\n',
    );
    expect(csvFormat.parseData(csvSrc)).toEqual([
      { name: 'Ada', role: 'admin' },
      { name: 'Grace', role: 'editor' },
    ]);
  });

  test('ndjson rewrites one record and leaves the other line', () => {
    expect(ndjsonFormat.applyEdits(ndjsonSrc, [{ path: [1, 'open'], value: false }])).toBe(
      '{"id":1,"open":true}\n\n{"id":2,"open":false}\n',
    );
    expect(ndjsonFormat.parseData(ndjsonSrc)).toEqual([
      { id: 1, open: true },
      { id: 2, open: true },
    ]);
  });

  test('frontmatter edits the block and leaves the body', () => {
    expect(frontmatterFormat.applyEdits(frontmatterSrc, [{ path: ['title'], value: 'New' }])).toBe(
      '---\ntitle: New\n---\nBody stays.\n',
    );
    expect(frontmatterFormat.parse(frontmatterSrc)).toEqual({
      data: { title: 'Old' },
      frontmatter: 'title: Old',
      body: 'Body stays.\n',
      offset: 19,
    });
  });

  test('transplant places the serializer diff back into the original', () => {
    expect(transplant('title: "Old"\n# keep\n', 'title: Old\n# keep\n', 'title: New\n# keep\n')).toBe(
      'title: New\n# keep\n',
    );
  });
});
