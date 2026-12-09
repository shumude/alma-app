import React from 'react';
import { Modal, View, TouchableOpacity, StyleSheet, useColorScheme, StatusBar } from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';

interface MermaidDiagramModalProps {
  visible: boolean;
  diagramCode: string;
  onClose: () => void;
}

export const MermaidDiagramModal: React.FC<MermaidDiagramModalProps> = ({
  visible,
  diagramCode,
  onClose,
}) => {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const insets = useSafeAreaInsets();

  // Generate full-screen HTML for the diagram
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0, minimum-scale=0.5, maximum-scale=5.0, user-scalable=yes">
      <script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script>
      <style>
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }
        html {
          background-color: #0a0a0a !important;
        }
        body {
          width: 100%;
          height: 100%;
          overflow: auto;
          background-color: #0a0a0a !important;
        }
        #diagram-container {
          display: flex;
          justify-content: center;
          align-items: center;
          width: 100%;
          min-height: 100vh;
          padding: 20px;
          background-color: #0a0a0a;
          overflow: auto;
        }
        #mermaid-target {
          width: 100%;
          display: flex;
          justify-content: center;
        }
        #mermaid-target svg {
          width: 100% !important;
          height: auto !important;
          max-width: 100% !important;
          display: block;
        }
        #mermaid-target svg text,
        #mermaid-target svg tspan,
        #mermaid-target svg .nodeLabel,
        #mermaid-target svg .edgeLabel,
        #mermaid-target svg foreignObject div {
          fill: #ffffff !important;
          color: #ffffff !important;
          visibility: visible !important;
          opacity: 1 !important;
        }
        .error-message {
          color: #ff6b6b;
          padding: 20px;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
          font-size: 16px;
          text-align: center;
          display: none;
        }
      </style>
    </head>
    <body>
      <div id="diagram-container">
        <div id="mermaid-target"></div>
      </div>
      <script>
        // Store the diagram code
        const diagramCode = decodeURIComponent("${encodeURIComponent(diagramCode)}");

        console.log('[MermaidDiagramModal] Original diagram code received (length ' + diagramCode.length + ')');
        console.log('[MermaidDiagramModal] First 200 chars:', diagramCode.substring(0, 200));

        // Sanitize Mermaid diagram (same as NotesBlockRenderer)
        function sanitizeMermaidDiagram(code) {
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
        }

        // Quote pipes in brackets (same as NotesBlockRenderer)
        function quoteMermaidPipes(code) {
          return code.replace(/(\\[[^\\]]*\\|[^\\]]*\\])/g, function(match) {
            const inner = match.slice(1, -1).trim();
            if (/^\".+\"$/.test(inner) || /^'.+'$/.test(inner)) {
              return match;
            }
            const escaped = inner.replace(/\"/g, '\\\\"');
            return '["' + escaped + '"]';
          });
        }

        mermaid.initialize({
          startOnLoad: false,
          theme: 'dark',
          securityLevel: 'loose',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          fontSize: 16,
          flowchart: {
            useMaxWidth: false,
            htmlLabels: true,
            curve: 'basis',
            padding: 20,
            nodeSpacing: 60,
            rankSpacing: 60
          },
          sequence: {
            useMaxWidth: false,
            actorFontSize: 16,
            noteFontSize: 14,
            messageFontSize: 14
          },
          gantt: {
            useMaxWidth: false,
            fontSize: 14
          },
          class: {
            useMaxWidth: false
          },
          state: {
            useMaxWidth: false
          }
        });

        document.addEventListener("DOMContentLoaded", async function() {
          try {
            const target = document.getElementById('mermaid-target');

            // Process the diagram code - it's now raw Mermaid syntax (not HTML-escaped)
            let processedCode = diagramCode;

            // Remove mermaid code fence markers if present
            const backtick = String.fromCharCode(96);
            processedCode = processedCode
              .replace(new RegExp('^\\s*' + backtick + '{3}mermaid\\s*','i'), '')
              .replace(new RegExp('\\s*' + backtick + '{3}\\s*$','i'), '')
              .trim();

            // Sanitize unicode characters that Mermaid doesn't handle well
            processedCode = sanitizeMermaidDiagram(processedCode);

            // Apply pipe quoting
            processedCode = quoteMermaidPipes(processedCode);

            console.log('[MermaidDiagramModal] Processed diagram code (length ' + processedCode.length + ')');
            console.log('[MermaidDiagramModal] First 200 chars:', processedCode.substring(0, 200));

            // Render the diagram using mermaid.render()
            const { svg } = await mermaid.render('mermaid-diagram', processedCode);
            target.innerHTML = svg;

            console.log('[MermaidDiagramModal] Diagram rendered successfully');

            // Hide any error elements that mermaid might have added
            setTimeout(() => {
              target.querySelectorAll('text, tspan').forEach(el => {
                const text = (el.textContent || '').toLowerCase();
                if (text.includes('error') || text.includes('syntax')) {
                  console.log('[MermaidDiagramModal] Hiding error element:', el.textContent);
                  const parent = el.parentElement;
                  if (parent) parent.style.display = 'none';
                }
              });
            }, 100);
          } catch (e) {
            console.error('[MermaidDiagramModal] Mermaid rendering error:', e.message);
            console.error('[MermaidDiagramModal] Full error:', e);
            
            // Don't show error to user - just show blank or minimal message
            const target = document.getElementById('mermaid-target');
            target.innerHTML = '<div class="error-message" style="display: block;">Unable to render diagram</div>';
          }
        });
      </script>
    </body>
    </html>
  `;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <StatusBar backgroundColor="#0a0a0a" barStyle="light-content" />
        {/* Close button */}
        <View
          style={[
            styles.header,
            { paddingTop: insets.top + 10, backgroundColor: '#0a0a0a', borderBottomColor: '#333333' }
          ]}
        >
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeButton}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close" size={28} color="#ffffff" />
          </TouchableOpacity>
        </View>

        {/* WebView with diagram */}
        <WebView
          originWhitelist={['*']}
          source={{ html }}
          style={[styles.webview, { backgroundColor: '#0a0a0a' }]}
          scalesPageToFit={true}
          showsHorizontalScrollIndicator={true}
          showsVerticalScrollIndicator={true}
          bounces={true}
          scrollEnabled={true}
          directionalLockEnabled={false}
          androidLayerType="hardware"
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 0,
  },
  closeButton: {
    padding: 8,
  },
  webview: {
    flex: 1,
  },
});
