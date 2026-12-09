import React, { useState, useRef, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, useColorScheme, Animated } from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { NotesBlock } from './ContentBlock';
import { MermaidDiagramModal } from './MermaidDiagramModal';

interface NotesBlockRendererProps {
  block: NotesBlock;
  onDelete?: () => void;
  onToggleCollapse?: () => void;
}

export const NotesBlockRenderer: React.FC<NotesBlockRendererProps> = ({
  block,
  onDelete,
  onToggleCollapse,
}) => {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const isCollapsed = block.collapsed ?? false;

  const depthLabels = ['Brief', 'Standard', 'Detailed', 'Comprehensive'];
  const depthLabel = depthLabels[block.depthLevel - 1] || 'Standard';

  // Animation values
  const chevronRotation = useRef(new Animated.Value(isCollapsed ? 1 : 0)).current;
  const contentHeight = useRef(new Animated.Value(isCollapsed ? 0 : 1)).current;

  useEffect(() => {
    Animated.timing(chevronRotation, {
      toValue: isCollapsed ? 1 : 0,
      duration: 250,
      useNativeDriver: true,
    }).start();

    Animated.timing(contentHeight, {
      toValue: isCollapsed ? 0 : 1,
      duration: 250,
      useNativeDriver: false,
    }).start();
  }, [isCollapsed, chevronRotation, contentHeight]);

  const chevronRotationStyle = {
    transform: [
      {
        rotate: chevronRotation.interpolate({
          inputRange: [0, 1],
          outputRange: ['0deg', '90deg'],
        }),
      },
    ],
  };

  const contentOpacity = contentHeight.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0, 1],
  });

  // Color mapping for depth levels (matching RichDocumentEditor)
  const depthColors = [
    '#98DDE4', // Light cyan - Brief/minimal
    '#6BAFFF', // Medium blue - Standard
    '#9D7EFF', // Purple - Detailed/deep
    '#D77AFF', // Vibrant purple - Comprehensive/extensive
  ];
  const depthColor = depthColors[block.depthLevel - 1] || '#6BAFFF';

  return (
    <View style={styles.container}>
      {/* Header */}
      <TouchableOpacity
        onPress={onToggleCollapse}
        style={[styles.header, isDark && styles.headerDark]}
        activeOpacity={0.7}
      >
        <View style={styles.headerLeft}>
          <Animated.View style={chevronRotationStyle}>
            <Ionicons name="chevron-forward" size={16} color={depthColor} />
          </Animated.View>
          <Ionicons name="sparkles" size={16} color={depthColor} />
          <View style={styles.headerContent}>
            <Text style={[styles.headerTitle, isDark && styles.headerTitleDark]}>
              Notes
            </Text>
            <View style={[styles.badge, { backgroundColor: `${depthColor}15`, borderColor: `${depthColor}40` }]}>
              <Text style={[styles.badgeText, { color: depthColor }]}>
                {depthLabel}
              </Text>
            </View>
          </View>
        </View>
        {onDelete && (
          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            style={styles.deleteButton}
            activeOpacity={0.7}
          >
            <Ionicons name="trash-outline" size={18} color="#FF3B30" />
          </TouchableOpacity>
        )}
      </TouchableOpacity>

      {/* Content - animated expand/collapse */}
      <Animated.View
        style={[
          styles.contentWrapper,
          {
            opacity: contentOpacity,
            maxHeight: contentHeight.interpolate({
              inputRange: [0, 1],
              outputRange: ['0%', '100%'],
            }),
          },
        ]}
        pointerEvents={isCollapsed ? 'none' : 'auto'}
      >
        <LaTeXRenderer content={block.content} isDark={isDark} />
      </Animated.View>
    </View>
  );
};

interface LaTeXRendererProps {
  content: string;
  isDark: boolean;
}
// Sanitize Mermaid diagrams by replacing Unicode math operators with ASCII
function sanitizeMermaidDiagram(code: string): string {
  if (!code) return code;
  let sanitized = code;

  // Replace Unicode math operators with ASCII equivalents
  const unicodeMap: { [key: string]: string } = {
    '−': '-',      // U+2212 MINUS SIGN
    '×': '*',      // U+00D7 MULTIPLICATION SIGN
    '÷': '/',      // U+00F7 DIVISION SIGN
    '∕': '/',      // U+2215 DIVISION SLASH
    '∗': '*',      // U+2217 ASTERISK OPERATOR
    '⋅': '*',      // U+22C5 DOT OPERATOR
    '·': '*',      // U+00B7 MIDDLE DOT
    '≤': '<=',     // U+2264 LESS-THAN OR EQUAL
    '≥': '>=',     // U+2265 GREATER-THAN OR EQUAL
    '≠': '!=',     // U+2260 NOT EQUAL
    '≈': '~=',     // U+2248 ALMOST EQUAL
    '≡': '===',    // U+2261 IDENTICAL TO
    '–': '-',      // U+2013 EN DASH
    '—': '-',      // U+2014 EM DASH
    '‐': '-',      // U+2010 HYPHEN
    '±': '+/-',    // U+00B1 PLUS-MINUS
    '\u00A0': ' ', // NO-BREAK SPACE
    '\u2009': ' ', // THIN SPACE
  };

  Object.entries(unicodeMap).forEach(([unicode, ascii]) => {
    sanitized = sanitized.replace(new RegExp(unicode, 'g'), ascii);
  });

  return sanitized;
}


const LaTeXRenderer: React.FC<LaTeXRendererProps> = ({ content, isDark }) => {
  const [height, setHeight] = useState(100);
  const [showDiagramModal, setShowDiagramModal] = useState(false);
  const [selectedDiagram, setSelectedDiagram] = useState('');

  // Notes can be Markdown (preferred) or legacy HTML; render + enhance inside the WebView
  const serializedContent = JSON.stringify(content ?? '').replace(/<\/script/gi, '<\\/script');
  // Generate HTML with Markdown, KaTeX, and Mermaid support
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">
      <script defer src="https://cdn.jsdelivr.net/npm/marked@11.1.1/marked.min.js"></script>
      <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js"></script>
      <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/contrib/auto-render.min.js"></script>
      <script defer src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script>
      <style>
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
          font-size: 15px;
          line-height: 1.6;
          color: #e0e0e0;
          background-color: transparent;
          padding: 12px;
          overflow-x: hidden;
        }
        body, p, li, div, span, a, td, th {
          color: #e0e0e0 !important;
        }
        h2 {
          font-size: 20px;
          font-weight: 700;
          margin-top: 16px;
          margin-bottom: 12px;
          color: #98dde4;
          border-bottom: 2px solid #333;
          padding-bottom: 8px;
        }
        h3 {
          font-size: 16px;
          font-weight: 600;
          margin-top: 12px;
          margin-bottom: 8px;
          color: #b3e5fc;
        }
        p {
          margin-bottom: 12px;
          line-height: 1.7;
        }
        .katex {
          font-size: 1.1em;
        }
        .katex-display {
          margin: 16px 0;
          overflow-x: auto;
          overflow-y: hidden;
        }
        .table-container {
          position: relative;
          margin: 10px 0;
          border-radius: 12px;
          border: 1px solid rgba(107, 175, 255, 0.2);
          background: linear-gradient(135deg, rgba(10, 14, 39, 0.8) 0%, rgba(15, 23, 42, 0.8) 100%);
          box-shadow: 0 4px 20px rgba(107, 175, 255, 0.08);
          overflow: hidden;
        }
        .table-wrapper {
          overflow-x: auto;
          border-radius: 12px;
        }
        .table-indicator {
          position: absolute;
          right: 0;
          top: 0;
          bottom: 0;
          width: 80px;
          background: linear-gradient(90deg, transparent 0%, rgba(107, 175, 255, 0.25) 70%, rgba(107, 175, 255, 0.35) 100%);
          pointer-events: none;
          opacity: 1;
          transition: opacity 0.5s ease-in;
          z-index: 10;
          border-radius: 0 12px 12px 0;
          box-shadow: inset -20px 0 20px -10px rgba(107, 175, 255, 0.15);
        }
        .table-container.scrolling .table-indicator {
          opacity: 0;
        }
        table {
          border-collapse: collapse;
          width: 100%;
          font-size: 12px;
        }
        th, td {
          border: 1px solid rgba(107, 175, 255, 0.15);
          padding: 6px 8px;
          text-align: left;
          color: #e0e0e0 !important;
          max-width: 150px;
          word-wrap: break-word;
          overflow-wrap: break-word;
        }
        th {
          background: linear-gradient(135deg, rgba(107, 175, 255, 0.1) 0%, rgba(157, 126, 255, 0.05) 100%);
          font-weight: 600;
          max-width: 120px;
          color: #ffffff !important;
        }
        code {
          background-color: #2a2a2a;
          padding: 2px 6px;
          border-radius: 3px;
          font-family: 'Courier New', monospace;
          font-size: 13px;
          color: #ff7f7f;
        }
        pre {
          background-color: #1a1a1a;
          border: 1px solid #333;
          border-radius: 6px;
          padding: 12px;
          overflow-x: auto;
          margin: 12px 0;
        }
        pre code {
          background-color: transparent;
          padding: 0;
          color: #e0e0e0;
          font-size: 12px;
        }
        ul, ol {
          margin-left: 24px;
          margin-bottom: 12px;
        }
        li {
          margin-bottom: 6px;
          line-height: 1.6;
        }
        .mermaid-wrapper {
          margin: 16px 0;
          background-color: #000;
          border: 1px solid #1a1a1a;
          border-radius: 8px;
          padding: 12px;
          overflow-x: auto;
        }
        .mermaid {
          display: flex;
          justify-content: center;
          margin: 0;
          background-color: transparent;
          border: none;
          border-radius: 0;
          padding: 8px 0;
          overflow-x: auto;
        }
        .mermaid {
          position: relative;
          width: 100%;
          min-height: 200px;
        }
        .mermaid svg {
          width: 100% !important;
          height: auto !important;
          max-width: 100% !important;
          display: block;
        }
        .mermaid svg g {
          transform-origin: center;
        }
        .mermaid pre {
          font-size: 12px;
          line-height: 1.4;
          word-break: break-word;
        }
        .mermaid-fallback-container {
          margin: 16px 0;
          padding: 12px;
          border-radius: 8px;
          border: 1px dashed rgba(255, 138, 128, 0.6);
          background-color: rgba(255, 138, 128, 0.08);
        }
        .mermaid-fallback-message {
          font-size: 12px;
          font-weight: 600;
          margin-bottom: 8px;
          color: #ff9e80;
        }
        .mermaid-fallback {
          margin: 0;
          background-color: #1a1a1a;
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 6px;
          padding: 12px;
          color: #e0e0e0;
          font-family: 'Courier New', monospace;
          font-size: 12px;
          white-space: pre-wrap;
          word-break: break-word;
        }
        .diagram-expand-btn {
          display: block;
          margin: 10px auto 0;
          padding: 6px 12px;
          background: linear-gradient(135deg, rgba(107, 175, 255, 0.1) 0%, rgba(157, 126, 255, 0.05) 100%);
          border: 1.5px solid #6BAFFF;
          border-radius: 6px;
          color: #6BAFFF;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          text-align: center;
          width: fit-content;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
          transition: all 200ms cubic-bezier(0.4, 0, 0.2, 1);
          box-shadow: 0 2px 8px rgba(107, 175, 255, 0.1);
          letter-spacing: 0.3px;
        }
        .diagram-expand-btn:active {
          background: linear-gradient(135deg, #6BAFFF 0%, #9D7EFF 100%);
          color: #ffffff;
          box-shadow: 0 4px 16px rgba(107, 175, 255, 0.4);
          transform: scale(0.98);
        }
      </style>
    </head>
    <body>
      <div id="content"></div>
      <script>
        const RAW_NOTES_CONTENT = ${serializedContent};

        // Sanitize Mermaid diagrams
        window.sanitizeMermaidDiagram = function(code) {
          if (!code) return code;
          let sanitized = code;
          const unicodeMap = {
            '−': '-', '×': '*', '÷': '/', '∕': '/', '∗': '*', '⋅': '*', '·': '*',
            '≤': '<=', '≥': '>=', '≠': '!=', '≈': '~=', '≡': '===',
            '–': '-', '—': '-', '‐': '-', '±': '+/-',
            '\\u00A0': ' ', '\\u2009': ' '
          };
          Object.entries(unicodeMap).forEach(function(entry) {
            const unicode = entry[0];
            const ascii = entry[1];
            sanitized = sanitized.replace(new RegExp(unicode, 'g'), ascii);
          });
          return sanitized;
        };

        const looksLikeHtml = function(text) {
          if (!text) return false;
          const trimmed = text.trim();
          if (!trimmed) return false;
          if (trimmed.startsWith('<')) return true;
          return /<\/[a-z]/i.test(trimmed) || /<[a-z][^>]*>/i.test(trimmed);
        };

        const escapeHtml = function(text) {
          if (!text) return '';
          return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        };

        const convertCodeBlocksToMermaid = function(root) {
          if (!root) return;
          const codeNodes = root.querySelectorAll('pre code');
          codeNodes.forEach((codeNode) => {
            const className = (codeNode.className || '').toLowerCase();
            if (!className.includes('language-mermaid') && !className.includes('lang-mermaid')) {
              return;
            }
            const mermaidSource = codeNode.textContent || '';
            const mermaidDiv = document.createElement('div');
            mermaidDiv.className = 'mermaid';
            mermaidDiv.textContent = mermaidSource;
            const pre = codeNode.parentElement;
            if (pre && pre.parentElement) {
              pre.parentElement.replaceChild(mermaidDiv, pre);
            } else if (pre) {
              pre.replaceWith(mermaidDiv);
            }
          });
        };

        const renderNotesContent = function() {
          const container = document.getElementById('content');
          if (!container) {
            return { container: null, hasKatexMarkup: false, format: 'unknown' };
          }
          const raw = RAW_NOTES_CONTENT || '';
          const trimmed = raw.trim();
          const treatAsHtml = looksLikeHtml(trimmed);
          let markup = raw;

          if (!treatAsHtml) {
            if (window.marked && typeof window.marked.parse === 'function') {
              window.marked.setOptions({ breaks: true, gfm: true });
              markup = window.marked.parse(raw);
            } else {
              markup = escapeHtml(raw).replace(/\n/g, '<br />');
              console.warn('[NotesRenderer] marked.js unavailable, using fallback rendering');
            }
          }

          container.innerHTML = markup;
          convertCodeBlocksToMermaid(container);

          return {
            container,
            hasKatexMarkup: markup.includes('class="katex"') || markup.includes('katex-html'),
            format: treatAsHtml ? 'html' : 'markdown'
          };
        };

        const applyKatexIfNeeded = function(container, hasKatexMarkup, attempt = 0) {
          if (!container || hasKatexMarkup) {
            return;
          }
          if (window.renderMathInElement) {
            try {
              window.renderMathInElement(container, {
                delimiters: [
                  { left: "$$", right: "$$", display: true },
                  { left: "\\[", right: "\\]", display: true },
                  { left: "\\(", right: "\\)", display: false },
                  { left: "$", right: "$", display: false }
                ],
                strict: "ignore",
                throwOnError: false
              });
              console.log('[KaTeX] Auto-render applied');
            } catch (err) {
              console.error('[KaTeX] Render failed: ' + err.message);
            }
            return;
          }
          if (attempt < 5) {
            setTimeout(() => applyKatexIfNeeded(container, hasKatexMarkup, attempt + 1), 120 * (attempt + 1));
          } else {
            console.warn('[KaTeX] Auto-render unavailable after retries');
          }
        };

        const mermaidConfig = {
          startOnLoad: false,
          theme: 'dark',
          securityLevel: 'loose',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          fontSize: 16,
          flowchart: {
            useMaxWidth: true,
            htmlLabels: true,
            curve: 'basis',
            padding: 20,
            nodeSpacing: 60,
            rankSpacing: 60
          },
          sequence: {
            useMaxWidth: true,
            actorFontSize: 16,
            noteFontSize: 14,
            messageFontSize: 14
          },
          gantt: {
            useMaxWidth: true,
            fontSize: 14
          },
          class: {
            useMaxWidth: true
          },
          state: {
            useMaxWidth: true
          }
        };

        const ensureMermaidReady = function(attempt = 0) {
          const instance = window.mermaid;
          if (instance && typeof instance.initialize === 'function') {
            if (!window.__mermaidInitialized) {
              instance.initialize(mermaidConfig);
              window.__mermaidInitialized = true;
            }
            return true;
          }
          if (attempt < 10) {
            setTimeout(() => ensureMermaidReady(attempt + 1), 120 * (attempt + 1));
          } else {
            console.warn('[Mermaid] Library unavailable');
          }
          return false;
        };

        // Override console.log to send to React Native
        const originalLog = console.log;
        const originalError = console.error;
        const originalWarn = console.warn;

        console.log = function(...args) {
          originalLog.apply(console, args);
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'log',
            message: args.join(' ')
          }));
        };

        console.error = function(...args) {
          originalError.apply(console, args);
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'log',
            message: 'ERROR: ' + args.join(' ')
          }));
        };

        console.warn = function(...args) {
          originalWarn.apply(console, args);
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'log',
            message: 'WARN: ' + args.join(' ')
          }));
        };

        const stripMermaidLabels = function() {
          const container = document.getElementById('content');
          if (!container) return;
          const stack = [container];
          while (stack.length) {
            const node = stack.pop();
            if (!node) continue;
            if (node.nodeType === 1) {
              const el = node;
              if (el.classList && (el.classList.contains('mermaid') || el.classList.contains('mermaid-fallback'))) {
                continue;
              }
              for (let i = el.childNodes.length - 1; i >= 0; i--) {
                stack.push(el.childNodes[i]);
              }
            } else if (node.nodeType === 3) {
              const parentEl = node.parentElement;
              if (parentEl && parentEl.closest('.mermaid')) {
                continue;
              }
              const original = node.nodeValue || '';
              if (!/Mermaid/i.test(original)) {
                continue;
              }
              let updated = original.replace(/\s*\(Mermaid\)\s*/gi, ' ');
              updated = updated.replace(/\bMermaid\b/gi, ' ');
              if (updated !== original) {
                node.nodeValue = updated.replace(/\s{2,}/g, ' ').trim();
              }
            }
          }
        };

        const onNotesContentReady = function() {
          const rendered = renderNotesContent();
          console.log('[NotesRenderer] Content ready (' + rendered.format + ')');
          stripMermaidLabels();
          applyKatexIfNeeded(rendered.container, rendered.hasKatexMarkup);
          ensureMermaidReady();

          const createExpandButton = function(diagramIndex) {
            const button = document.createElement('button');
            button.className = 'diagram-expand-btn';
            button.textContent = 'Expand Diagram';
            button.onclick = function() {
              window.ReactNativeWebView.postMessage(JSON.stringify({
                type: 'expandDiagram',
                diagramCode: originalDiagramCodes[diagramIndex]
              }));
            };
            return button;
          };

          const showDiagramFallback = function(wrapper, diagramIndex, reason, sanitizedCode) {
            if (!wrapper || wrapper.querySelector('.mermaid-fallback-container')) {
              return;
            }
            const fallbackContainer = document.createElement('div');
            fallbackContainer.className = 'mermaid-fallback-container';

            const message = document.createElement('p');
            message.className = 'mermaid-fallback-message';
            const trimmedReason = (reason || '').trim();
            const displayReason = trimmedReason.length > 160 ? trimmedReason.slice(0, 157) + '…' : trimmedReason;
            message.textContent = displayReason
              ? 'Diagram could not be rendered: ' + displayReason
              : 'Diagram could not be rendered. Showing source for manual fixes.';
            fallbackContainer.appendChild(message);

            const codeBlock = document.createElement('pre');
            codeBlock.className = 'mermaid-fallback';
            codeBlock.textContent = sanitizedCode || diagramCodes[diagramIndex] || 'Diagram source unavailable.';
            fallbackContainer.appendChild(codeBlock);

            const button = createExpandButton(diagramIndex);
            fallbackContainer.appendChild(button);

            wrapper.appendChild(fallbackContainer);
          };

          // Wrap tables that need horizontal scrolling
          document.querySelectorAll('table').forEach((table) => {
            // Check if table is wider than container
            setTimeout(() => {
              const tableWidth = table.scrollWidth;
              const parentWidth = table.parentElement.clientWidth;

              // Only wrap if table is actually wider than parent
              if (tableWidth > parentWidth && !table.parentElement.classList.contains('table-wrapper')) {
                // Create container with position relative
                const container = document.createElement('div');
                container.className = 'table-container';

                // Create scrollable wrapper
                const wrapper = document.createElement('div');
                wrapper.className = 'table-wrapper';

                // Create indicator overlay
                const indicator = document.createElement('div');
                indicator.className = 'table-indicator';

                // Build structure: container > wrapper > table
                //                       > indicator
                table.parentElement.insertBefore(container, table);
                container.appendChild(wrapper);
                wrapper.appendChild(table);
                container.appendChild(indicator);

                // Fade out indicator when user scrolls
                wrapper.addEventListener('scroll', function() {
                  if (!container.classList.contains('scrolling')) {
                    container.classList.add('scrolling');
                  }
                });
              }
            }, 50);
          });

          // Collect and validate Mermaid diagrams
          const mermaidDivs = document.querySelectorAll('.mermaid');

          // If no diagrams, send height immediately (no delay needed)
          if (mermaidDivs.length === 0) {
            console.log('[NotesRenderer] No diagrams, sending height immediately');
            const height = document.body.scrollHeight;
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'height', value: height }));
            return;
          }

          const originalDiagramCodes = [];
          const diagramCodes = [];
          const validDiagrams = [];
          const quoteMermaidPipes = function(code) {
            return code.replace(/(\[[^\]]*\|[^\]]*\])/g, (match) => {
              const inner = match.slice(1, -1).trim();
              if (/^".+"$/.test(inner) || /^'.+'$/.test(inner)) {
                return match;
              }
              const escaped = inner.replace(/"/g, '\\\"');
              return '["' + escaped + '"]';
            });
          };

          console.log('[Mermaid] Processing ' + mermaidDivs.length + ' diagram(s)');

          mermaidDivs.forEach((div, index) => {
            let code = div.textContent.trim();

            // Store original code before any processing
            originalDiagramCodes.push(code);

            // Store original code in data attribute for later retrieval
            div.setAttribute('data-diagram-index', index.toString());

            // Wrap diagram in a container for better separation
            const wrapper = document.createElement('div');
            wrapper.className = 'mermaid-wrapper';
            div.parentElement.insertBefore(wrapper, div);
            wrapper.appendChild(div);

            // Sanitize Unicode characters before validation
            const sanitizedCode = window.sanitizeMermaidDiagram(code);
            if (sanitizedCode !== code) {
              console.log('[Mermaid] Diagram ' + index + ' sanitized (Unicode → ASCII)');
              div.textContent = sanitizedCode;
            }

            const renderCode = quoteMermaidPipes(sanitizedCode);
            diagramCodes.push(renderCode);

            // Try to validate and fix diagram syntax
            try {
              const mermaidInstance = window.mermaid;
              if (!mermaidInstance || typeof mermaidInstance.parse !== 'function') {
                throw new Error('Mermaid parser unavailable');
              }
              mermaidInstance.parse(renderCode);
              validDiagrams.push({ index: index, valid: true, sanitizedCode: renderCode });
              console.log('[Mermaid] Diagram ' + index + ' VALID');
            } catch (e) {
              const message = e && e.message ? e.message : 'Unknown syntax error';
              console.error('[Mermaid] Diagram ' + index + ' VALIDATION FAILED: ' + message);
              validDiagrams.push({
                index: index,
                valid: false,
                sanitizedCode: renderCode,
                error: message
              });
            }
          });

          // Render Mermaid diagrams with validation
          (async function renderMermaidDiagrams() {
            try {
              // Replace invalid diagrams with readable fallbacks
              const fallbackDiagrams = [];
              validDiagrams.forEach((diagram) => {
                const mermaidDiv = mermaidDivs[diagram.index];
                if (!diagram.valid && mermaidDiv) {
                  fallbackDiagrams.push(diagram.index);
                  const wrapper = mermaidDiv.closest('.mermaid-wrapper') || mermaidDiv.parentElement;
                  if (mermaidDiv.parentElement) {
                    mermaidDiv.parentElement.removeChild(mermaidDiv);
                  }
                  showDiagramFallback(wrapper, diagram.index, diagram.error, diagram.sanitizedCode);
                }
              });

              if (fallbackDiagrams.length > 0) {
                console.warn('[Mermaid] Showing fallback for ' + fallbackDiagrams.length + ' invalid diagram(s)');
              }

              // Render only valid diagrams
              const mermaidInstance = window.mermaid;
              if (!mermaidInstance) {
                throw new Error('Mermaid library unavailable');
              }
              if (typeof mermaidInstance.run === 'function') {
                await mermaidInstance.run();
              } else if (typeof mermaidInstance.contentLoaded === 'function') {
                mermaidInstance.contentLoaded();
              } else {
                throw new Error('Mermaid instance missing render APIs');
              }

              const validCount = validDiagrams.filter(d => d.valid).length;
              console.log('[Mermaid] Successfully rendered ' + validCount + ' diagram(s)');

              // Add expand buttons to all diagrams (both valid and invalid that weren't removed)
              document.querySelectorAll('.mermaid').forEach((div) => {
                const diagramIndex = div.getAttribute('data-diagram-index');

                if (diagramIndex !== null) {
                  const wrapper = div.closest('.mermaid-wrapper');
                  // Check if button doesn't already exist in this wrapper
                  if (wrapper && !wrapper.querySelector('.diagram-expand-btn')) {
                    const index = parseInt(diagramIndex, 10);
                    wrapper.appendChild(createExpandButton(index));
                  }
                }
              });

              // Send height after mermaid rendering completes
              setTimeout(() => {
                stripMermaidLabels();
                const height = document.body.scrollHeight;
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'height', value: height }));
              }, 100);
            } catch (e) {
              console.error('[Mermaid] Rendering error: ' + e.message);
              // Show fallbacks for every diagram if rendering fails globally
              mermaidDivs.forEach((div, idx) => {
                const wrapper = div.closest('.mermaid-wrapper') || div.parentElement;
                if (div.parentElement) {
                  div.parentElement.removeChild(div);
                }
                const meta = validDiagrams.find(item => item.index === idx);
                const reason = (meta && meta.error) || (e && e.message) || 'Unknown render error';
                const sanitized = meta && meta.sanitizedCode;
                showDiagramFallback(wrapper, idx, reason, sanitized);
              });
              // Send height even if mermaid fails
              setTimeout(() => {
                stripMermaidLabels();
                const height = document.body.scrollHeight;
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'height', value: height }));
              }, 50);
            }
          })();
        };

        if (document.readyState === 'loading') {
          document.addEventListener("DOMContentLoaded", onNotesContentReady);
        } else {
          onNotesContentReady();
        }
      </script>
    </body>
    </html>
  `;

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'height') {
        setHeight(data.value + 20); // Add some padding
      } else if (data.type === 'log') {
        // Log messages from WebView for debugging
        console.log('[NotesRenderer WebView]', data.message);
      } else if (data.type === 'expandDiagram') {
        // Handle expand diagram request
        setSelectedDiagram(data.diagramCode);
        setShowDiagramModal(true);
      }
    } catch (error) {
      console.warn('Failed to parse WebView message:', error);
    }
  };

  return (
    <>
      <WebView
        originWhitelist={['*']}
        source={{ html }}
        style={[styles.webview, { height }]}
        scrollEnabled={false}
        onMessage={handleMessage}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        androidLayerType="hardware"
      />
      <MermaidDiagramModal
        visible={showDiagramModal}
        diagramCode={selectedDiagram}
        onClose={() => setShowDiagramModal(false)}
      />
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 16,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 0,
    borderBottomWidth: 0.5,
    borderBottomColor: 'rgba(142, 142, 147, 0.2)',
  },
  headerDark: {
    borderBottomColor: 'rgba(142, 142, 147, 0.2)',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  headerContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.4,
  },
  headerTitleDark: {
    color: '#FFFFFF',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  badgeDark: {
    // Removed - using dynamic colors
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.06,
  },
  badgeTextDark: {
    // Removed - using dynamic colors
  },
  deleteButton: {
    padding: 6,
    marginLeft: 8,
  },
  contentWrapper: {
    marginTop: 0,
    overflow: 'hidden',
  },
  webview: {
    backgroundColor: 'transparent',
  },
});
