#!/bin/bash

# Alma Content Diagnostic Script
# This script inspects failed sources and their content on the file system

echo "🚀 ALMA CONTENT DIAGNOSTIC TOOL"
echo "================================================================"

# Find the app's documents directory
# For iOS simulator, it's typically in ~/Library/Developer/CoreSimulator/Devices/
# We'll need to find the most recent one

echo ""
echo "🔍 Searching for app data directories..."
echo ""

# Search for metadata directories in iOS simulator
METADATA_DIRS=$(find ~/Library/Developer/CoreSimulator/Devices -name "metadata" -type d 2>/dev/null | grep -E "Documents/metadata$" | head -10)

if [ -z "$METADATA_DIRS" ]; then
    echo "❌ No metadata directories found in iOS Simulator"
    echo ""
    echo "💡 Make sure you've run the app at least once in the iOS simulator"
    exit 1
fi

echo "Found potential app data locations:"
echo "$METADATA_DIRS"
echo ""

# Process each metadata directory
while IFS= read -r METADATA_DIR; do
    DOCS_DIR=$(dirname "$METADATA_DIR")

    echo "================================================================"
    echo "📂 Checking: $DOCS_DIR"
    echo "================================================================"

    # Check for content-manifest.json
    if [ -f "$DOCS_DIR/content-manifest.json" ]; then
        echo "✅ Found content-manifest.json"
        echo ""
        echo "📋 Manifest Info:"
        cat "$DOCS_DIR/content-manifest.json" | python3 -m json.tool 2>/dev/null || cat "$DOCS_DIR/content-manifest.json"
        echo ""
    else
        echo "❌ No content-manifest.json found"
    fi

    # List failed sources
    echo ""
    echo "🔍 Scanning for failed sources..."
    echo ""

    FAILED_COUNT=0

    for SOURCE_FILE in "$METADATA_DIR"/source_*.json; do
        if [ -f "$SOURCE_FILE" ]; then
            # Check if source has failed sync status
            if grep -q '"sync_status".*"failed"' "$SOURCE_FILE" || grep -q '"sync_error"' "$SOURCE_FILE"; then
                FAILED_COUNT=$((FAILED_COUNT + 1))

                echo "────────────────────────────────────────────────────────────────"
                TITLE=$(grep -o '"title"[[:space:]]*:[[:space:]]*"[^"]*"' "$SOURCE_FILE" | cut -d'"' -f4)
                CONTENT_ID=$(grep -o '"content_id"[[:space:]]*:[[:space:]]*"[^"]*"' "$SOURCE_FILE" | cut -d'"' -f4)
                SYNC_ERROR=$(grep -o '"sync_error"[[:space:]]*:[[:space:]]*"[^"]*"' "$SOURCE_FILE" | cut -d'"' -f4)

                echo "📄 SOURCE: $TITLE"
                echo "   File: $(basename "$SOURCE_FILE")"
                echo "   Sync Error: $SYNC_ERROR"
                echo "   Content ID: $CONTENT_ID"
                echo ""

                # Check if content file exists
                if [ -n "$CONTENT_ID" ]; then
                    CONTENT_FILE="$DOCS_DIR/content/$CONTENT_ID"

                    if [ -f "$CONTENT_FILE" ]; then
                        SIZE=$(stat -f%z "$CONTENT_FILE" 2>/dev/null || stat -c%s "$CONTENT_FILE" 2>/dev/null)
                        echo "   ✅ Content file exists: $CONTENT_FILE"
                        echo "   📏 File size: $SIZE bytes"

                        # Read first few characters
                        PREVIEW=$(head -c 200 "$CONTENT_FILE" 2>/dev/null)
                        PREVIEW_LEN=${#PREVIEW}

                        echo "   📝 Content length: $PREVIEW_LEN chars (preview)"

                        if [ $PREVIEW_LEN -eq 0 ]; then
                            echo "   ⚠️  WARNING: File is EMPTY!"
                        else
                            echo "   📖 Content preview:"
                            echo "      \"$PREVIEW...\""
                        fi
                    else
                        echo "   ❌ Content file NOT found: $CONTENT_FILE"

                        # Search for similar files
                        CONTENT_DIR="$DOCS_DIR/content"
                        if [ -d "$CONTENT_DIR" ]; then
                            SHORT_ID=${CONTENT_ID:0:8}
                            echo "   🔍 Searching for files matching $SHORT_ID..."
                            find "$CONTENT_DIR" -name "*$SHORT_ID*" -type f 2>/dev/null | while read -r MATCH; do
                                echo "      - Found: $(basename "$MATCH")"
                            done
                        fi
                    fi
                else
                    echo "   ❌ No content_id in source metadata!"
                fi

                echo ""
                echo "   Full source metadata:"
                cat "$SOURCE_FILE" | python3 -m json.tool 2>/dev/null || cat "$SOURCE_FILE"
                echo ""
            fi
        fi
    done

    echo ""
    if [ $FAILED_COUNT -eq 0 ]; then
        echo "✅ No failed sources found in this location"
    else
        echo "📊 Total failed sources: $FAILED_COUNT"
    fi
    echo ""

done <<< "$METADATA_DIRS"

echo "================================================================"
echo "✅ Diagnostic complete"
echo "================================================================"
