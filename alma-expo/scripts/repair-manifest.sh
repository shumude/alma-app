#!/bin/bash

# Alma Manifest Repair Script
# This script finds orphaned content files and adds them to the manifest

echo "🔧 ALMA MANIFEST REPAIR TOOL"
echo "================================================================"

# Find the app's documents directory
METADATA_DIR=$(find ~/Library/Developer/CoreSimulator/Devices -name "metadata" -type d 2>/dev/null | grep -E "Documents/metadata$" | head -1)

if [ -z "$METADATA_DIR" ]; then
    echo "❌ No metadata directory found"
    exit 1
fi

DOCS_DIR=$(dirname "$METADATA_DIR")
CONTENT_DIR="$DOCS_DIR/content"
MANIFEST_FILE="$DOCS_DIR/content-manifest.json"

echo "📂 Documents: $DOCS_DIR"
echo "📦 Content Dir: $CONTENT_DIR"
echo "📋 Manifest: $MANIFEST_FILE"
echo ""

if [ ! -f "$MANIFEST_FILE" ]; then
    echo "❌ Manifest file not found"
    exit 1
fi

if [ ! -d "$CONTENT_DIR" ]; then
    echo "❌ Content directory not found"
    exit 1
fi

# Create backup of manifest
BACKUP_FILE="$MANIFEST_FILE.backup.$(date +%Y%m%d_%H%M%S)"
cp "$MANIFEST_FILE" "$BACKUP_FILE"
echo "💾 Created backup: $BACKUP_FILE"
echo ""

# Read existing manifest
echo "📋 Reading current manifest..."
EXISTING_IDS=$(cat "$MANIFEST_FILE" | python3 -c "import json, sys; manifest = json.load(sys.stdin); print(' '.join(manifest['entries'].keys()))")
echo "   Found $(echo $EXISTING_IDS | wc -w | tr -d ' ') existing entries"
echo ""

# Scan for orphaned files
echo "🔍 Scanning for orphaned content files..."
ORPHANED_COUNT=0
ORPHANED_FILES=""

for CONTENT_FILE in "$CONTENT_DIR"/*.txt; do
    if [ -f "$CONTENT_FILE" ]; then
        FILENAME=$(basename "$CONTENT_FILE")

        # Check if this file is in the manifest
        if ! echo "$EXISTING_IDS" | grep -q "$FILENAME"; then
            ORPHANED_COUNT=$((ORPHANED_COUNT + 1))
            ORPHANED_FILES="$ORPHANED_FILES $FILENAME"

            SIZE=$(stat -f%z "$CONTENT_FILE" 2>/dev/null || stat -c%s "$CONTENT_FILE" 2>/dev/null)
            echo "   📄 Found orphan: $FILENAME ($SIZE bytes)"
        fi
    fi
done

echo ""

if [ $ORPHANED_COUNT -eq 0 ]; then
    echo "✅ No orphaned files found. Manifest is in sync!"
    exit 0
fi

echo "⚠️  Found $ORPHANED_COUNT orphaned files"
echo ""
echo "Would you like to add these files to the manifest? (y/n)"
read -r RESPONSE

if [ "$RESPONSE" != "y" ] && [ "$RESPONSE" != "Y" ]; then
    echo "❌ Repair cancelled"
    exit 0
fi

echo ""
echo "🔧 Repairing manifest..."
echo ""

# Use Python to update the manifest
python3 << 'PYTHON_SCRIPT'
import json
import os
from datetime import datetime

docs_dir = os.environ.get('DOCS_DIR')
content_dir = os.path.join(docs_dir, 'content')
manifest_file = os.path.join(docs_dir, 'content-manifest.json')

# Load manifest
with open(manifest_file, 'r') as f:
    manifest = json.load(f)

# Scan content directory
added_count = 0
for filename in os.listdir(content_dir):
    if filename.endswith('.txt'):
        content_id = filename
        file_path = os.path.join(content_dir, filename)

        # Check if already in manifest
        if content_id not in manifest['entries']:
            # Get file info
            stat_info = os.stat(file_path)
            size = stat_info.st_size
            created_at = datetime.fromtimestamp(stat_info.st_ctime).isoformat() + 'Z'
            now = datetime.utcnow().isoformat() + 'Z'

            # Add to manifest
            manifest['entries'][content_id] = {
                'contentId': content_id,
                'localPath': f'file://{file_path}',
                'mimeType': 'text/plain',
                'size': size,
                'createdAt': created_at,
                'lastAccessedAt': now
            }

            added_count += 1
            print(f'   ✅ Added: {content_id} ({size} bytes)')

# Update manifest timestamp
manifest['updatedAt'] = datetime.utcnow().isoformat() + 'Z'

# Save manifest
with open(manifest_file, 'w') as f:
    json.dump(manifest, f, indent=2)

print(f'\n📊 Added {added_count} entries to manifest')
PYTHON_SCRIPT

echo ""
echo "================================================================"
echo "✅ Manifest repair complete!"
echo "================================================================"
echo ""
echo "📋 Updated manifest saved to: $MANIFEST_FILE"
echo "💾 Backup saved to: $BACKUP_FILE"
echo ""
echo "💡 Now try syncing your failed sources again in the app"
echo ""
