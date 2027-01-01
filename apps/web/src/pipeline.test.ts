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

  it('read the Netlify site ID as a repository variable, not a secret (handbook: secrets.md, #192)', () => {
    // The site ID is not confidential, so the handbook stores it as a variable; a secret would hide it in logs.
    for (const file of ['.github/workflows/deploy-preview.yml', '.github/workflows/release.yml']) {
      const workflow = read(file);
      expect(workflow, file).toContain('NETLIFY_SITE_ID: ${{ vars.NETLIFY_SITE_ID }}');
      expect(workflow, file).not.toContain('secrets.NETLIFY_SITE_ID');
    }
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

  it('redeploy by hand only a tag the workflow made, because it tags only what passed CI (#230)', () => {
    const release = read('.github/workflows/release.yml');
    const check = release.slice(release.indexOf('name: Check the tag is a tested commit'), release.indexOf('echo "Deploying $TAG'));
    expect(check).toContain('!= "github-actions[bot]@users.noreply.github.com"');
  });

  it('keep every waiting deploy, so a late older one cannot cancel the newest (#230)', () => {
    expect(read('.github/workflows/release.yml')).toMatch(
      /group: production-deploy\s*\n\s+cancel-in-progress: false\s*\n\s+queue: max$/m,
    );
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
});

describe('migrations (#116)', () => {
  const ci = read('.github/workflows/ci.yml');
  const release = read('.github/workflows/release.yml');

  it('have one command, db:migrate, that pushes with a pinned Supabase CLI to DIRECT_URL', () => {
    const script = JSON.parse(read('package.json')).scripts['db:migrate'] as string;
    expect(script).toMatch(/supabase@\d+\.\d+\.\d+ db push/);
    expect(script).toContain('"$DIRECT_URL"');
    // No consent flag on `db push`: a person running it against a real database is
    // asked first, and the workflows pass --yes themselves. (`npx --yes` is npx's
    // own flag, to install the pinned CLI without asking.)
    expect(script).not.toMatch(/db push.*--yes/);
  });

  it('are applied in CI to a throwaway Postgres 17, behind stand-ins for what Supabase ships', () => {
    expect(ci).toMatch(/image: postgres:17/);
    for (const file of ['supabase-roles.sql', 'supabase-auth-stub.sql', 'supabase-realtime-stub.sql']) {
      expect(existsSync(join(root, 'scripts', 'ci', file)), file).toBe(true);
      expect(ci).toContain(`scripts/ci/${file}`);
    }
    expect(ci).toMatch(/npm run db:migrate -- --yes/);
  });

  it('are checked twice in CI: applying again changes nothing, and each file runs again on its own', () => {
    expect(ci).toMatch(/up to date/);
    expect(ci).toMatch(/for f in supabase\/migrations\/\*\.sql/);
  });

  it('are checked in CI for the history matching the files and for no function open to the API', () => {
    expect(ci).toMatch(/schema_migrations/);
    expect(ci).toMatch(/has_function_privilege\('anon'/);
  });

  it('are applied on release before the build, so a failed migration stops the deploy', () => {
    const migrate = release.indexOf('name: Migrate database');
    expect(migrate).toBeGreaterThan(-1);
    expect(migrate).toBeLessThan(release.indexOf('name: Build'));
    expect(release).toMatch(/npm run db:migrate -- --yes/);
    // Never on a manual redeploy: rolling the code back must not touch the schema.
    expect(release.slice(migrate, release.indexOf('run:', migrate))).toMatch(/github\.event_name == 'workflow_run'/);
  });

  it('give the database secret to the migrate step only', () => {
    const uses = release.split('\n').filter((line) => line.includes('secrets.DIRECT_URL'));
    expect(uses).toHaveLength(1);
    const step = release.slice(release.indexOf('name: Migrate database'), release.indexOf('name: Refuse a demo build'));
    expect(step).toContain('secrets.DIRECT_URL');
  });
});

describe('the Edge Functions deploy', () => {
  it("answers the Supabase CLI's confirmation, which a workflow cannot", () => {
    // The first --yes is npx's own (install without asking). The CLI needs one after its command.
    expect(read('.github/workflows/release.yml')).toMatch(/supabase@[\d.]+ functions deploy .*--yes/);
  });
});
