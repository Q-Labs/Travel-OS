import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Three workflows hand work to each other by name: ci.yml uploads an artifact,
// deploy-preview.yml downloads it, and release.yml starts when CI passes on main.
// Rename one side and the previews or the release silently stop, so these pin
// the names the sides share. They read the files as text; they do not run them.

const root = join(__dirname, '..', '..', '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

describe('the Netlify pipeline files', () => {
  it('exist: netlify.toml and both workflows, with no build command in netlify.toml', () => {
    for (const file of ['netlify.toml', '.github/workflows/deploy-preview.yml', '.github/workflows/release.yml']) {
      expect(existsSync(join(root, file)), file).toBe(true);
    }
    // Netlify never builds this repo: GitHub Actions does, and uploads the result.
    expect(read('netlify.toml')).not.toMatch(/^\s*command\s*=/m);
  });

  it('are driven by the workflow called CI', () => {
    expect(read('.github/workflows/ci.yml')).toMatch(/^name: CI$/m);
    expect(read('.github/workflows/deploy-preview.yml')).toMatch(/workflows: \[CI\]/);
    expect(read('.github/workflows/release.yml')).toMatch(/workflows: \[CI\]/);
  });

  it('share the name of the preview artifact', () => {
    expect(read('.github/workflows/ci.yml')).toMatch(/name: preview\b/);
    expect(read('.github/workflows/deploy-preview.yml')).toMatch(/name: preview\b/);
  });

  it('make the preview from a demo build, so it never needs a database', () => {
    // The preview is the build the end-to-end job already made with VITE_DEMO=true.
    expect(read('playwright.config.ts')).toMatch(/VITE_DEMO: 'true'/);
    expect(read('.github/workflows/ci.yml')).toMatch(/cp -R dist preview\/dist/);
  });

  it('tag and deploy only what passed CI on main', () => {
    const release = read('.github/workflows/release.yml');
    expect(release).toMatch(/branches: \[main\]/);
    expect(release).toMatch(/workflow_run\.event == 'push'/);
    expect(release).toMatch(/workflow_run\.conclusion == 'success'/);
  });
});

describe('a release build', () => {
  const release = read('.github/workflows/release.yml');

  it('stops, with a message, when VITE_DEMO is true (#119)', () => {
    expect(release).toMatch(/Refuse a demo build/);
    expect(release).toMatch(/VITE_DEMO: \$\{\{ vars\.VITE_DEMO \}\}/);
    expect(release).toMatch(/A release build must not be a demo build/);
  });

  it('is also checked after it is built, for the demo user baked into a demo bundle', () => {
    expect(release).toMatch(/grep -rq 'demo-user' dist/);
  });

  it('can install the private Cobalt package with the built-in token when no other is set (#152)', () => {
    // The workflow's own permissions are contents: write (the tag job pushes a tag),
    // which leaves `packages` at none for every job. The deploy job runs `npm ci`
    // with the built-in token as its fallback, so it must say it can read packages.
    const deploy = release.split(/^ {2}deploy:$/m)[1];
    expect(deploy).toMatch(/npm ci/);
    expect(deploy).toMatch(/permissions:\s*\n\s+contents: read\s*\n\s+packages: read/);
  });

  it('does not migrate the database yet: that step arrives with #116', () => {
    expect(release).not.toMatch(/db:migrate/);
  });
});
