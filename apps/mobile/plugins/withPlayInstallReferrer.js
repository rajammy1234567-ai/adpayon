const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const INSTALL_REFERRER_DEP = "implementation 'com.android.installreferrer:installreferrer:2.2'";

/**
 * Expo Config Plugin for:
 * 1. Official Google Play Install Referrer Client native module (PlayInstallReferrerModule/Package).
 * 2. Safe dynamic package placement matching config.android.package (survives clean prebuild).
 * 3. Optional verified HTTPS Android App Links intent filter for /r/ when EXPO_PUBLIC_REFERRAL_DOMAIN is set.
 * 4. Custom-scheme deep link support for adpayon://r/<code>.
 */
function withPlayInstallReferrer(config) {
  // 1. Copy Kotlin source files into the active Android package directory
  config = withDangerousMod(config, [
    'android',
    async (configProps) => {
      const androidPackage = configProps.android?.package || 'com.adpayon.app';
      const packagePath = androidPackage.split('.').join(path.sep);
      const sourceDir = path.join(__dirname, 'native');
      const targetDir = path.join(
        configProps.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        packagePath
      );

      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      for (const fileName of ['PlayInstallReferrerModule.kt', 'PlayInstallReferrerPackage.kt']) {
        const srcFile = path.join(sourceDir, fileName);
        const destFile = path.join(targetDir, fileName);
        if (fs.existsSync(srcFile)) {
          const raw = fs.readFileSync(srcFile, 'utf8');
          const updated = raw.replace(/^package\s+[a-zA-Z0-9_.]+/m, `package ${androidPackage}`);
          fs.writeFileSync(destFile, updated, 'utf8');
        }
      }

      return configProps;
    },
  ]);

  // 2. Add official Google Play Install Referrer dependency to app/build.gradle
  config = withAppBuildGradle(config, (configProps) => {
    let contents = configProps.modResults.contents;
    if (!contents.includes('com.android.installreferrer:installreferrer')) {
      contents = contents.replace(
        /dependencies\s*\{/,
        `dependencies {\n    ${INSTALL_REFERRER_DEP}`
      );
    }
    configProps.modResults.contents = contents;
    return configProps;
  });

  // 3. Register PlayInstallReferrerPackage in MainApplication.kt
  config = withMainApplication(config, (configProps) => {
    const androidPackage = configProps.android?.package || 'com.adpayon.app';
    let contents = configProps.modResults.contents;

    const packageLineMatch = contents.match(/^package\s+([a-zA-Z0-9_.]+)/m);
    const mainAppPackage = packageLineMatch ? packageLineMatch[1] : '';
    const importLine = `import ${androidPackage}.PlayInstallReferrerPackage`;
    if (mainAppPackage && mainAppPackage !== androidPackage && !contents.includes(importLine)) {
      contents = contents.replace(/^package\s+[a-zA-Z0-9_.]+/m, `$&\n\n${importLine}`);
    }

    if (!contents.includes('PlayInstallReferrerPackage()')) {
      if (contents.includes('add(PackageInstallCheckerPackage())')) {
        contents = contents.replace(
          'add(PackageInstallCheckerPackage())',
          'add(PackageInstallCheckerPackage())\n          add(PlayInstallReferrerPackage())'
        );
      } else if (contents.includes('packageList = PackageList(this).packages')) {
        contents = contents.replace(
          'packageList = PackageList(this).packages',
          'packageList =\n        PackageList(this).packages.apply {\n          add(PlayInstallReferrerPackage())\n        }'
        );
      } else if (contents.includes('PackageList(this).packages')) {
        contents = contents.replace(
          'PackageList(this).packages',
          'PackageList(this).packages.apply {\n          add(PlayInstallReferrerPackage())\n        }'
        );
      }
    }

    configProps.modResults.contents = contents;
    return configProps;
  });

  // 4. Add Android App Links intent-filter for /r/ when a verified domain is configured
  config = withAndroidManifest(config, (configProps) => {
    const referralDomain = (process.env.EXPO_PUBLIC_REFERRAL_DOMAIN || '').trim();
    const manifest = configProps.modResults;
    const app = manifest.manifest?.application?.[0];
    const mainActivity = app?.activity?.find(
      (a) => a.$?.['android:name'] === '.MainActivity'
    );
    if (!mainActivity || !referralDomain || !/^[a-z0-9.-]+$/i.test(referralDomain)) {
      return configProps;
    }

    if (!Array.isArray(mainActivity['intent-filter'])) {
      mainActivity['intent-filter'] = [];
    }

    const alreadyHasHost = mainActivity['intent-filter'].some((filter) =>
      (filter.data || []).some(
        (d) =>
          d.$?.['android:scheme'] === 'https' &&
          d.$?.['android:host'] === referralDomain &&
          d.$?.['android:pathPrefix'] === '/r/'
      )
    );

    if (!alreadyHasHost) {
      mainActivity['intent-filter'].push({
        $: { 'android:autoVerify': 'true' },
        action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
        category: [
          { $: { 'android:name': 'android.intent.category.DEFAULT' } },
          { $: { 'android:name': 'android.intent.category.BROWSABLE' } },
        ],
        data: [
          {
            $: {
              'android:scheme': 'https',
              'android:host': referralDomain,
              'android:pathPrefix': '/r/',
            },
          },
        ],
      });
    }

    return configProps;
  });

  return config;
}

module.exports = withPlayInstallReferrer;
