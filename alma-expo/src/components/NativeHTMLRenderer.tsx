import React, { useState } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

interface NativeHTMLRendererProps {
  html: string;
  isDark: boolean;
}

export const NativeHTMLRenderer: React.FC<NativeHTMLRendererProps> = ({ html, isDark }) => {
  const [webHeight, setWebHeight] = useState(200);
  const screenWidth = Dimensions.get('window').width;
  const hasMermaid = /<div\s+class=\"mermaid\"/i.test(html);

  const doc = `<!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">
      ${hasMermaid ? '<script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script>' : ''}
      <style>
        *{ box-sizing: border-box; }
        body { margin:0; padding:12px; background: transparent; color: #ffffff; }
        h1,h2,h3,h4, p, li, span, div, table, th, td { color: #ffffff; }
        .katex-display { margin: 14px 0; overflow-x:auto; }
        table { border-collapse: collapse; width: 100%; font-size: 12px; color:#ffffff; }
        th, td { border: 1px solid rgba(255,255,255,0.2); padding: 6px 8px; }
      </style>
    </head>
    <body>
      <div id="content">${html}</div>
      <script>
        (function(){
          try { if (window.mermaid) { mermaid.initialize({ startOnLoad:false, theme: '${isDark ? 'dark' : 'neutral'}' }); mermaid.contentLoaded(); } } catch(e) {}
          function sendH(){ var h = document.body.scrollHeight || document.documentElement.scrollHeight; if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type:'height', value:h })); }
          window.addEventListener('load', sendH);
          setTimeout(sendH, 60);
        })();
      </script>
    </body>
    </html>`;

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'height') setWebHeight(Math.max(120, data.value));
    } catch {}
  };

  return (
    <WebView
      originWhitelist={["*"]}
      source={{ html: doc, baseUrl: '' }}
      style={{ height: webHeight, backgroundColor: 'transparent', width: screenWidth }}
      onMessage={handleMessage}
      scrollEnabled={false}
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
    />
  );
};

const styles = StyleSheet.create({});
