import { describe, expect, it } from 'vitest';

import { hermeticGitEnv } from './git';

describe('hermeticGitEnv', () => {
  it(
    'drops inherited GIT_* variables and disables prompts',
    {
      meta: {
        harm: 'data-loss',
        catches:
          "Tests started from a git hook commit into the developer's own repository.",
      },
    },
    () => {
      const base = {
        PATH: '/bin',
        GIT_DIR: '/elsewhere/.git',
        GIT_ASKPASS: '/editor/askpass.sh',
        git_config_count: '1',
        SSH_ASKPASS: '/usr/bin/ssh-askpass',
        GCM_INTERACTIVE: 'always',
      };
      const env = hermeticGitEnv(base);
      expect(env).toMatchObject({
        PATH: '/bin',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_TERMINAL_PROMPT: '0',
        GCM_INTERACTIVE: 'never',
        GIT_ASKPASS: '',
        SSH_ASKPASS: '',
      });
      expect(env.GIT_DIR).toBeUndefined();
      expect(env.git_config_count).toBeUndefined();
      expect(env.XDG_CONFIG_HOME).toBeTypeOf('string');
      expect(base.GIT_ASKPASS).toBe('/editor/askpass.sh');
    },
  );
});
