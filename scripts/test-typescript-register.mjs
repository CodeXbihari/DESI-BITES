// Node-only test resolver for the extensionless TypeScript imports that Metro
// resolves in application builds. Never used by Expo or production runtime.
import { registerHooks } from 'node:module';
registerHooks({ resolve(specifier, context, nextResolve) {
  try { return nextResolve(specifier, context); }
  catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND' || !specifier.startsWith('.') || /\.[a-z]+$/i.test(specifier)) throw error;
    for (const suffix of ['.ts', '.tsx']) {
      try { return nextResolve(specifier + suffix, context); } catch (candidate) {
        if (candidate.code !== 'ERR_MODULE_NOT_FOUND') throw candidate;
      }
    }
    throw error;
  }
} });
