const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

// Project directory (apps/mobile) and monorepo root directory
const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// 1. Watch only shared workspace & root node_modules (avoid crawling apps/admin/dist or apps/api/dist on OneDrive)
config.watchFolders = [
  path.resolve(monorepoRoot, 'packages/shared'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// 2. Let Metro know where to resolve packages and in what order
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// 3. Ensure shared package resolves directly to packages/shared
config.resolver.extraNodeModules = {
  '@adpayon/shared': path.resolve(monorepoRoot, 'packages/shared'),
};

module.exports = config;
