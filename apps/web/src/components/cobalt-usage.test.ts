import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Travel OS uses the Cobalt design system (@q-labs/cobalt). These guards fail
// when someone hand-rolls UI that Cobalt already provides, so the app cannot
// quietly grow a second design system again.

const here = __dirname;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

const files = sources(here).map((path) => ({ path: path.replace(`${here}/`, ''), text: readFileSync(path, 'utf8') }));

const hits = (pattern: RegExp) => files.filter((f) => pattern.test(f.text)).map((f) => f.path);

describe('Cobalt design system usage', () => {
  it.each([
    ['Button', /className=(\{`|")btn[ "`]/],
    ['Input', /<input\b/],
    ['ProgressMini', /className="mini-progress"/],
    // any class token that is, or ends in, "av" / "avatar" (e.g. split-avatar, settle-av);
    // containers such as tcard-avatars are fine
    ['Avatar', /className="(?:[^"]* )?(?:[\w-]*-)?(?:av|avatar)[ "]/],
    ['NavItem', /className=\{?[^>]*nav-item/],
    ['Sidebar', /<aside className="sidebar"/],
    ['Topbar', /className="topbar"/],
    ['DashboardLayout', /className="app"/],
    ['LogoMark', /className="brand-mark"/],
    ['MetricCard', /className="metric[ "]/],
    ['Banner', /className=[^>]*\bbanner\b/],
    ['Chip', /className=[^>]*\bfilter-chip\b/],
    ['SegmentedControl', /className=[^>]*["'`]segment["'` ]/],
    ['Skeleton', /className="[^"]*skeleton/],
    ['Checkbox', /role="checkbox"/],
    ['Stepper', /className="stepper"/],
    ['Toast', /className=[^>]*\btoast\b/],
    ['Badge', /className=[^>]*(?:integ-status|source-chip|trip-category-chip)/],
    ['Modal', /<dialog\b|className="(?:[^"]* )?modal(?:-backdrop)?[ "]/],
  ])('hand-rolls no replacement for Cobalt %s', (_component, pattern) => {
    expect(hits(pattern)).toEqual([]);
  });

  it('keeps no local copy of a component Cobalt provides', () => {
    const local = files.map((f) => f.path);
    expect(local.filter((p) => /(^|\/)(MiniProgress|Avatar|MetricTile|AppShell|Banner|Toast|Sheet)\.tsx$/.test(p))).toEqual([]);
  });

  // The trip categories are the one exception: Cobalt has no set of colours for telling six kinds of thing apart.
  it('sets no colour of its own in styles.css, only Cobalt tokens', () => {
    const css = readFileSync(join(here, '../styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const own = css.split('\n').filter((line) => /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(|:[^;]*\b(?:white|black)\b(?!-)/i.test(line.replace(/var\([^)]*\)/g, '')));
    expect(own.filter((line) => !line.trim().startsWith('--cat-'))).toEqual([]);
  });
});
