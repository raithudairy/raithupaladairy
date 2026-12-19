const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(projectRoot);

// 1. Watch all files inside the monorepo so changes in packages/shared & packages/ui-tokens reload.
config.watchFolders = [monorepoRoot];

// 2. Resolve modules from apps/android/node_modules first, then root node_modules.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// 3. Prevent Metro from walking up into sibling apps (e.g. apps/web's React 18).
config.resolver.disableHierarchicalLookup = true;

// 4. Support "exports" maps used by @raithupaladairy/shared and @raithupaladairy/ui-tokens.
config.resolver.unstable_enablePackageExports = true;

module.exports = config;
