/**
 * Diagnostic script to inspect failed sources and their content
 * Run with: npx ts-node scripts/diagnoseContent.ts
 */

import { File, Directory, Paths } from 'expo-file-system';
import * as path from 'path';

const documentsDir = Paths.document.uri;
const metadataDir = `${documentsDir}metadata/`;
const contentDir = `${documentsDir}content/`;

interface SourceMetadata {
  id: string;
  title: string;
  type: string;
  content_id?: string;
  audio_content_id?: string;
  sync_status?: string;
  sync_error?: string;
  [key: string]: any;
}

async function inspectContentManifest() {
  console.log('\n📋 INSPECTING CONTENT MANIFEST\n');
  console.log('='.repeat(60));

  const manifestPath = `${documentsDir}content-manifest.json`;
  const manifestFile = new File(manifestPath);

  if (!manifestFile.exists) {
    console.log('❌ Content manifest not found at:', manifestPath);
    return null;
  }

  const manifestContent = await manifestFile.text();
  const manifest = JSON.parse(manifestContent);

  console.log(`✅ Manifest version: ${manifest.version}`);
  console.log(`📦 Total entries: ${Object.keys(manifest.entries || {}).length}\n`);

  return manifest;
}

async function inspectFailedSources() {
  console.log('\n🔍 INSPECTING FAILED SOURCES\n');
  console.log('='.repeat(60));

  const metadataDirectory = new Directory(metadataDir);

  if (!metadataDirectory.exists) {
    console.log('❌ Metadata directory not found');
    return [];
  }

  const metadataItems = await metadataDirectory.list();
  const failedSources: SourceMetadata[] = [];

  for (const item of metadataItems) {
    const itemName = item instanceof File ? item.name : (item instanceof Directory ? item.name : String(item));

    if (itemName.startsWith('source_') && itemName.endsWith('.json')) {
      try {
        const file = new File(`${metadataDir}${itemName}`);
        const content = await file.text();
        const source: SourceMetadata = JSON.parse(content);

        if (source.sync_status === 'failed' || source.sync_error) {
          failedSources.push(source);
        }
      } catch (error) {
        console.warn(`⚠️  Failed to parse ${itemName}:`, error);
      }
    }
  }

  console.log(`\nFound ${failedSources.length} failed sources\n`);
  return failedSources;
}

async function diagnoseSource(source: SourceMetadata, manifest: any) {
  console.log('\n' + '─'.repeat(60));
  console.log(`📄 SOURCE: ${source.title}`);
  console.log('─'.repeat(60));
  console.log(`ID: ${source.id}`);
  console.log(`Type: ${source.type}`);
  console.log(`Sync Status: ${source.sync_status || 'unknown'}`);
  console.log(`Sync Error: ${source.sync_error || 'none'}`);
  console.log(`Content ID: ${source.content_id || 'MISSING'}`);
  console.log(`Audio Content ID: ${source.audio_content_id || 'N/A'}`);

  // Check if content_id exists in manifest
  if (source.content_id) {
    console.log('\n🔎 Checking content_id in manifest...');

    const manifestEntry = manifest?.entries?.[source.content_id];
    if (manifestEntry) {
      console.log('✅ Found in manifest:');
      console.log(`   Path: ${manifestEntry.localPath}`);
      console.log(`   MIME Type: ${manifestEntry.mimeType}`);
      console.log(`   Size: ${manifestEntry.size} bytes`);
      console.log(`   Created: ${manifestEntry.createdAt}`);

      // Check if file actually exists
      const file = new File(manifestEntry.localPath);
      if (file.exists) {
        console.log(`   File Exists: ✅`);

        // Check if file has content
        try {
          const fileContent = await file.text();
          const contentLength = fileContent?.length || 0;
          const trimmedLength = fileContent?.trim().length || 0;

          console.log(`   File Size: ${file.size} bytes`);
          console.log(`   Content Length: ${contentLength} chars`);
          console.log(`   Trimmed Length: ${trimmedLength} chars`);

          if (trimmedLength === 0) {
            console.log('   ⚠️  WARNING: File exists but content is empty or whitespace-only!');
            console.log(`   Raw content: "${fileContent}"`);
          } else {
            console.log(`   Content preview: "${fileContent.substring(0, 100)}..."`);
          }
        } catch (error) {
          console.log(`   ❌ Error reading file:`, error);
        }
      } else {
        console.log(`   File Exists: ❌ (orphaned manifest entry)`);
      }
    } else {
      console.log('❌ NOT found in manifest!');

      // Try to find the file directly in content directory
      console.log('\n🔍 Searching for content file directly...');
      const contentDirectory = new Directory(contentDir);
      if (contentDirectory.exists) {
        const contentItems = await contentDirectory.list();
        const matchingFiles = contentItems.filter(item => {
          const name = item instanceof File ? item.name : (item instanceof Directory ? item.name : String(item));
          return name.includes(source.content_id!.substring(0, 8));
        });

        if (matchingFiles.length > 0) {
          console.log(`✅ Found ${matchingFiles.length} potential matching files:`);
          for (const match of matchingFiles) {
            const name = match instanceof File ? match.name : (match instanceof Directory ? match.name : String(match));
            console.log(`   - ${name}`);
          }
        } else {
          console.log('❌ No matching files found in content directory');
        }
      }
    }
  } else {
    console.log('\n❌ No content_id set for this source!');
  }

  // Check legacy paths if they exist
  if (source.local_path) {
    console.log('\n📁 Checking legacy local_path...');
    console.log(`   Path: ${source.local_path}`);
    const legacyFile = new File(source.local_path);
    console.log(`   Exists: ${legacyFile.exists ? '✅' : '❌'}`);
  }

  console.log();
}

async function main() {
  console.log('\n🚀 ALMA CONTENT DIAGNOSTIC TOOL\n');
  console.log('='.repeat(60));
  console.log(`Documents Directory: ${documentsDir}`);
  console.log(`Metadata Directory: ${metadataDir}`);
  console.log(`Content Directory: ${contentDir}`);

  // Inspect manifest
  const manifest = await inspectContentManifest();

  // Inspect failed sources
  const failedSources = await inspectFailedSources();

  if (failedSources.length === 0) {
    console.log('\n✅ No failed sources found!');
    return;
  }

  // Diagnose each failed source
  for (const source of failedSources) {
    await diagnoseSource(source, manifest);
  }

  // Summary
  console.log('\n' + '='.repeat(60));
  console.log('📊 SUMMARY');
  console.log('='.repeat(60));
  console.log(`Total failed sources: ${failedSources.length}`);
  console.log(`\nSources with errors:`);
  failedSources.forEach(s => {
    console.log(`  - "${s.title}": ${s.sync_error || 'Unknown error'}`);
  });
  console.log('\n' + '='.repeat(60));
  console.log('\n💡 RECOMMENDATIONS:\n');
  console.log('1. If content files exist but are empty, the original content was lost');
  console.log('2. If content_id is missing, the source was created without storing content');
  console.log('3. If manifest entry is missing but file exists, manifest is corrupt');
  console.log('4. Check the source creation flow to ensure content is stored properly\n');
}

main().catch(console.error);
