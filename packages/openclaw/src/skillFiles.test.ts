/**
 * @module skillFiles.test
 * That the skill the build writes can be loaded from the folder the manifest names. Writes to a temporary directory.
 */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { validateSkillFrontmatter } from '@karmaniverous/jeeves';
import { WATCHER_SKILL } from '@karmaniverous/jeeves-watcher-core';
import { afterEach, expect, it } from 'vitest';

import { writeSkill } from './skillFiles.js';

const root = mkdtempSync(join(tmpdir(), 'watcher-skill-'));

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

it(
  'writes a loadable skill where the manifest says it is',
  {
    meta: {
      harm: 'silent-failure',
      catches:
        'The skill has a broken header or is in the wrong folder, so the agent works without it.',
    },
  },
  () => {
    writeSkill(join(root, 'dist'), WATCHER_SKILL);
    const { skills } = JSON.parse(
      readFileSync(new URL('../openclaw.plugin.json', import.meta.url), 'utf8'),
    ) as { skills: string[] };
    expect(skills).toHaveLength(1);
    const text = readFileSync(join(root, skills[0], 'SKILL.md'), 'utf8');
    expect(validateSkillFrontmatter(text).name).toBe('jeeves-watcher');
  },
);
