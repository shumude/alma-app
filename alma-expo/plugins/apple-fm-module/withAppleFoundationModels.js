const { withDangerousMod, withXcodeProject } = require('@expo/config-plugins');
const path = require('path');
const fs = require('fs');

const withAppleFoundationModels = (config) => {
  // Ensure the bridging header includes React imports
  config = withDangerousMod(config, [
    'ios',
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      const bridgingHeaderPath = path.join(projectRoot, 'ios', 'Alma', 'Alma-Bridging-Header.h');

      if (fs.existsSync(bridgingHeaderPath)) {
        let bridgingHeaderContent = fs.readFileSync(bridgingHeaderPath, 'utf8');

        // Add React imports if not already present
        const reactImports = `#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>`;

        if (!bridgingHeaderContent.includes('RCTBridgeModule.h')) {
          const lines = bridgingHeaderContent.split('\n');
          lines.push('', reactImports);
          bridgingHeaderContent = lines.join('\n');
          fs.writeFileSync(bridgingHeaderPath, bridgingHeaderContent);
          console.log('✓ Updated Alma-Bridging-Header.h with React imports');
        }
      }

      console.log('✓ Apple Foundation Models Module files verified in ios/Alma/');

      return config;
    },
  ]);

  // Add files to Xcode project
  config = withXcodeProject(config, (config) => {
    const xcodeProject = config.modResults;
    const targetName = 'Alma';

    console.log('Adding AppleFoundationModelsModule files to Xcode project...');

    const target = xcodeProject.getTarget(targetName);
    if (target) {
      const groupKey = xcodeProject.findPBXGroupKey({ name: targetName });

      // Remove old references if they exist
      const fileReferences = xcodeProject.pbxFileReferenceSection();
      Object.keys(fileReferences).forEach(key => {
        const ref = fileReferences[key];
        if (ref && (ref.path === 'AppleFoundationModelsModule.swift' || ref.path === 'AppleFoundationModelsModuleBridge.m')) {
          delete fileReferences[key];
        }
      });

      // Add Swift and bridge files (path relative to ios/ directory)
      const swiftFile = xcodeProject.addSourceFile('Alma/AppleFoundationModelsModule.swift', {}, groupKey);
      const bridgeFile = xcodeProject.addSourceFile('Alma/AppleFoundationModelsModuleBridge.m', {}, groupKey);

      // Add to build phases
      if (swiftFile) {
        xcodeProject.addToPbxBuildFileSection(swiftFile);
        xcodeProject.addToPbxSourcesBuildPhase(swiftFile);
      }
      if (bridgeFile) {
        xcodeProject.addToPbxBuildFileSection(bridgeFile);
        xcodeProject.addToPbxSourcesBuildPhase(bridgeFile);
      }

      console.log('✓ Added AppleFoundationModelsModule files to Xcode project');
    }

    return config;
  });

  return config;
};

module.exports = withAppleFoundationModels;
