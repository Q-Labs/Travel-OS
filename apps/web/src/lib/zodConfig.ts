import { z } from 'zod';

/**
 * Stops zod generating code at run time. By default zod probes `new Function` to see whether it
 * can compile a faster parser; under a Content-Security-Policy without `unsafe-eval` the probe
 * fails harmlessly but is still reported as a violation (#123). The site keeps `eval` forbidden,
 * so the browser app turns generation off, at the cost of slightly slower parsing of the
 * few hundred rows an account holds.
 *
 * zod decides when a schema is built, not when it first parses, and the app builds its schemas as
 * its modules load. So this runs as soon as the module is imported, and `main.tsx` imports it
 * first. Importing it anywhere later is too late.
 */
export function forbidCodeGeneration(): void {
  z.config({ jitless: true });
}

forbidCodeGeneration();
