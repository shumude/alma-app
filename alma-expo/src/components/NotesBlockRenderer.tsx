import React, { useState, useRef, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, useColorScheme, Animated, Dimensions } from 'react-native';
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

  const depthColors = ['#98DDE4', '#6BAFFF', '#9D7EFF', '#D77AFF'];
  const depthColor = depthColors[block.depthLevel - 1] || '#6BAFFF';

  return (
    <View style={styles.container}>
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
            <Text style={[styles.headerTitle, isDark && styles.headerTitleDark]}>Notes</Text>
            <View style={[styles.badge, { backgroundColor: `${depthColor}15`, borderColor: `${depthColor}40` }]}>
              <Text style={[styles.badgeText, { color: depthColor }]}>{depthLabel}</Text>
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

      <Animated.View
        style={[
          styles.contentWrapper,
          {
            opacity: contentOpacity,
            maxHeight: contentHeight.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
          },
        ]}
        pointerEvents={isCollapsed ? 'none' : 'auto'}
      >
        <SimpleWebView content={block.content} />
      </Animated.View>
    </View>
  );
};

interface SimpleWebViewProps {
  content: string;
}

const SimpleWebView: React.FC<SimpleWebViewProps> = ({ content }) => {
  const [height, setHeight] = useState(120);
  const [showDiagramModal, setShowDiagramModal] = useState(false);
  const [selectedDiagram, setSelectedDiagram] = useState('');
  const screenWidth = Dimensions.get('window').width;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">
  <style>
    html,body{margin:0;padding:0;width:100%;overflow-x:hidden;box-sizing:border-box;}
    body{padding:12px;background:transparent;color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.6;max-width:100%;word-wrap:break-word;}
    #content{max-width:100%;overflow-x:hidden;box-sizing:border-box;}
    h1,h2,h3,h4,p,li,span,div,th,td{color:#ffffff;max-width:100%;box-sizing:border-box;}
    h1,h2,h3,h4{word-wrap:break-word;overflow-wrap:break-word;}
    p,li{word-wrap:break-word;overflow-wrap:break-word;}
    .katex-error{display:none!important;}
    .katex .katex-error{display:none!important;}
    .table-container{position:relative;margin:16px 0;}
    .table-wrapper{width:100%;max-width:100%;overflow-x:visible;overflow-y:hidden;-webkit-overflow-scrolling:touch;}
    .table-wrapper.scrollable{overflow-x:auto;}
    .scroll-indicator,.mermaid-scroll-indicator,.katex-scroll-indicator{position:absolute;top:0;right:0;bottom:0;width:40px;background:linear-gradient(to left,rgba(59,130,246,0.5),transparent);pointer-events:none;opacity:1;transition:opacity 0.3s;z-index:10;}
    .scroll-indicator.hidden,.mermaid-scroll-indicator.hidden,.katex-scroll-indicator.hidden{opacity:0;}
    table{border-collapse:collapse;width:100%;max-width:100%;font-size:12px;table-layout:fixed;}
    table.auto-width{min-width:100%;width:150vw;max-width:150vw;table-layout:fixed;}
    table.auto-width th,table.auto-width td{padding:6px 10px;white-space:normal;overflow:visible;word-wrap:break-word;height:auto;}
    th{border:1px solid rgba(59,130,246,0.3);padding:8px 10px;text-align:left;word-wrap:break-word;overflow-wrap:break-word;background:linear-gradient(135deg,rgba(59,130,246,0.15),rgba(147,51,234,0.15));font-weight:600;color:#ffffff;}
    td{border:1px solid rgba(255,255,255,0.2);padding:6px 8px;text-align:left;word-wrap:break-word;overflow-wrap:break-word;}
    .katex-display{margin:14px 0;overflow-x:auto;max-width:100%;position:relative;}
    .katex-display.has-scroll::after{content:'';position:absolute;top:0;right:0;bottom:0;width:40px;background:linear-gradient(to left,rgba(59,130,246,0.5),transparent);pointer-events:none;opacity:1;transition:opacity 0.3s;z-index:10;}
    .katex-display.has-scroll.scrolled::after{opacity:0;}
    .mermaid-wrapper{position:relative;margin:16px 0;width:100%;max-width:100%;overflow-x:auto;overflow-y:hidden;box-sizing:border-box;background-color:#000;border:1px solid #1a1a1a;border-radius:8px;padding:12px;}
    .mermaid{cursor:pointer;transition:opacity 0.2s;width:100%;display:flex;justify-content:center;align-items:center;}
    .mermaid svg{width:100%!important;height:auto!important;max-width:100%!important;display:block;}
    .mermaid svg text,.mermaid svg tspan,.mermaid svg .nodeLabel,.mermaid svg .edgeLabel,.mermaid text,.mermaid tspan{fill:#ffffff!important;color:#ffffff!important;}
    .mermaid:hover{opacity:0.85;}
    .expand-button{position:absolute;top:8px;right:8px;background:rgba(0,0,0,0.7);border:1px solid rgba(255,255,255,0.3);border-radius:6px;padding:6px 10px;color:#ffffff;font-size:12px;font-weight:600;cursor:pointer;z-index:10;display:flex;align-items:center;gap:4px;transition:all 0.2s;-webkit-user-select:none;user-select:none;}
    .expand-button:hover{background:rgba(0,0,0,0.85);border-color:rgba(255,255,255,0.5);}
    .expand-icon{width:14px;height:14px;}
  </style>
  <script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script>
  <script>
    if(window.mermaid){
      window.mermaid.initialize({
        startOnLoad:false,
        theme:'dark',
        securityLevel:'loose',
        fontFamily:'-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        fontSize:16,
        flowchart:{
          useMaxWidth:true,
          htmlLabels:false,
          curve:'basis',
          padding:10,
          nodeSpacing:30,
          rankSpacing:30,
          harrowLength:12,
          harrowSize:8
        },
        sequence:{
          useMaxWidth:true,
          actorFontSize:16,
          noteFontSize:14,
          messageFontSize:14
        },
        gantt:{
          useMaxWidth:true,
          fontSize:14
        },
        class:{
          useMaxWidth:true
        },
        state:{
          useMaxWidth:true
        }
      });
    }
  </script>
</head>
<body>
  <div id="content">${content}</div>
  <script>
    (function(){
      // Forward console logs to React Native
      var originalLog = console.log;
      var originalWarn = console.warn;
      var originalError = console.error;

      console.log = function() {
        var args = Array.prototype.slice.call(arguments);
        var message = args.map(function(arg) {
          return typeof arg === 'object' ? JSON.stringify(arg) : String(arg);
        }).join(' ');
        if(window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({type:'log', level:'log', message:message}));
        }
        originalLog.apply(console, arguments);
      };

      console.warn = function() {
        var args = Array.prototype.slice.call(arguments);
        var message = args.map(function(arg) {
          return typeof arg === 'object' ? JSON.stringify(arg) : String(arg);
        }).join(' ');
        if(window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({type:'log', level:'warn', message:message}));
        }
        originalWarn.apply(console, arguments);
      };

      console.error = function() {
        var args = Array.prototype.slice.call(arguments);
        var message = args.map(function(arg) {
          return typeof arg === 'object' ? JSON.stringify(arg) : String(arg);
        }).join(' ');
        if(window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({type:'log', level:'error', message:message}));
        }
        originalError.apply(console, arguments);
      };

      function sendHeight(){
        var h=document.body.scrollHeight||document.documentElement.scrollHeight||200;
        if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({type:'height',value:h}));
      }
      
      // Sanitize Mermaid diagram code
      function sanitizeMermaidDiagram(code){
        if(!code)return code;
        var sanitized=code;
        var unicodeMap={
          '−':'-','×':'*','÷':'/','∕':'/','∗':'*','⋅':'*','·':'*',
          '≤':'<=','≥':'>=','≠':'!=','≈':'~=','≡':'===',
          '–':'-','—':'-','‐':'-','±':'+/-',
          '\\u00A0':' ','\\u2009':' '
        };
        for(var unicode in unicodeMap){
          var ascii=unicodeMap[unicode];
          sanitized=sanitized.replace(new RegExp(unicode,'g'),ascii);
        }
        return sanitized;
      }

      // Quote pipes in brackets - ORIGINAL VERSION (don't modify, it breaks content)
      function quoteMermaidPipes(code){
        // Just return code as-is for now - we'll handle escaping differently
        return code;
      }

      window.addEventListener('load',async function(){
        try{
          // Hide KaTeX errors and broken elements
          function hideKatexErrors(){
            // Hide elements with katex-error class
            var katexErrors=document.querySelectorAll('.katex-error');
            katexErrors.forEach(function(el){
              console.log('[KaTeX] Found error element, hiding it');
              // Hide just the katex error element, not the entire parent td/th
              var parent=el.closest('.katex, p, li, div');
              if(parent && parent.tagName !== 'TD' && parent.tagName !== 'TH'){
                parent.style.display='none';
              } else {
                // For table cells, just hide the error element itself
                el.style.display='none';
              }
            });

            // Check for error text in KaTeX spans
            var katexSpans=document.querySelectorAll('.katex');
            katexSpans.forEach(function(el){
              var text=el.textContent||'';
              if(text.includes('ParseError')||text.includes('KaTeX parse error')||text.includes('&#x')){
                console.log('[KaTeX] Found parse error in element, hiding');
                el.style.display='none';
              }
            });

            // Hide elements with visible HTML entities (indicates encoding failure)
            // But don't hide table cells - just hide the problematic spans within them
            var allText=document.querySelectorAll('p, li, span');
            allText.forEach(function(el){
              var text=el.textContent||'';
              if(text.match(/&#x[0-9a-fA-F]+;/)||text.match(/&#\d+;/)){
                console.log('[HTML] Found visible HTML entities, hiding element');
                el.style.display='none';
              }
            });
          }

          // Run immediately and after a delay
          hideKatexErrors();
          setTimeout(hideKatexErrors,200);

          // Wrap all tables and make them scrollable if they have >3 columns
          var tables=document.querySelectorAll('table');
          tables.forEach(function(table){
            if(!table.parentNode.classList.contains('table-wrapper')){
              // Create container for positioning
              var container=document.createElement('div');
              container.className='table-container';
              table.parentNode.insertBefore(container,table);

              // Create wrapper for scrolling
              var wrapper=document.createElement('div');
              wrapper.className='table-wrapper';
              container.appendChild(wrapper);
              wrapper.appendChild(table);

              // Count columns (check first row)
              var firstRow=table.querySelector('tr');
              var columnCount=0;
              if(firstRow){
                columnCount=firstRow.querySelectorAll('th,td').length;
              }
              console.log('[Table] Column count:',columnCount);

              // If more than 3 columns, make it scrollable with auto-width
              if(columnCount>3){
                wrapper.classList.add('scrollable');
                table.classList.add('auto-width');
                console.log('[Table] Enabled scrolling for wide table');

                // Create scroll indicator
                var indicator=document.createElement('div');
                indicator.className='scroll-indicator';
                container.appendChild(indicator);

                // Add scroll listener to fade gradient when scrolled
                wrapper.addEventListener('scroll',function(){
                  var scrollLeft=wrapper.scrollLeft;
                  var maxScroll=wrapper.scrollWidth-wrapper.clientWidth;

                  // If scrolled past 20% of max scroll, fade out the gradient
                  if(scrollLeft>maxScroll*0.2){
                    indicator.classList.add('hidden');
                  }else{
                    indicator.classList.remove('hidden');
                  }
                });
              }else{
                console.log('[Table] Keeping table fitted (<=3 columns)');
              }
            }
          });

          var originals=[];
          var nodes=document.querySelectorAll('.mermaid');

          console.log('[Mermaid CLIENT] Found ' + nodes.length + ' mermaid diagram(s) in HTML');

          // Capture original diagram code BEFORE rendering
          nodes.forEach(function(el,i){
            originals[i]=(el.textContent||'').trim();
            el.setAttribute('data-m-index', String(i));
            console.log('[Mermaid CLIENT] Diagram ' + i + ' - Length: ' + originals[i].length);
            console.log('[Mermaid CLIENT] Diagram ' + i + ' - First 200 chars:', originals[i].substring(0, 200));
            console.log('[Mermaid CLIENT] Diagram ' + i + ' - Full content:', originals[i]);

            // Wrap each mermaid div in a wrapper for positioning the button
            var wrapper = document.createElement('div');
            wrapper.className = 'mermaid-wrapper';
            el.parentNode.insertBefore(wrapper, el);
            wrapper.appendChild(el);
          });

          // Process diagram code the same way as the modal
          nodes.forEach(function(el,i){
            console.log('[Mermaid CLIENT] Processing diagram ' + i);
            var processedCode=sanitizeMermaidDiagram(originals[i]);
            console.log('[Mermaid CLIENT] Diagram ' + i + ' - After sanitize:', processedCode.substring(0, 200));
            processedCode=quoteMermaidPipes(processedCode);
            console.log('[Mermaid CLIENT] Diagram ' + i + ' - After quote pipes:', processedCode.substring(0, 200));
            el.textContent=processedCode;
            console.log('[Mermaid CLIENT] Diagram ' + i + ' - Set as textContent');
          });

          // Render diagrams using mermaid.run() like v0
          if(window.mermaid&&window.mermaid.run){
            console.log('[Mermaid CLIENT] Starting mermaid.run() for ' + nodes.length + ' diagrams');
            if(nodes.length===0){
              console.warn('[Mermaid CLIENT] No .mermaid elements found in DOM');
            }
            try{
              await window.mermaid.run({querySelector:'.mermaid'});
              console.log('[Mermaid CLIENT] Successfully rendered diagrams with mermaid.run()');

              // Force all text elements to be visible and validate renders
              setTimeout(function(){
                document.querySelectorAll('.mermaid').forEach(function(mermaidDiv){
                  var diagramIndex = mermaidDiv.getAttribute('data-m-index');
                  console.log('[Mermaid CLIENT] Validating diagram ' + diagramIndex);

                  var svg=mermaidDiv.querySelector('svg');

                  // Check if diagram rendered properly
                  if(!svg){
                    console.warn('[Mermaid CLIENT] Diagram ' + diagramIndex + ' - No SVG found, hiding');
                    var wrapper=mermaidDiv.closest('.mermaid-wrapper');
                    if(wrapper)wrapper.style.display='none';
                    return;
                  }

                  console.log('[Mermaid CLIENT] Diagram ' + diagramIndex + ' - SVG found successfully');
                  console.log('[Mermaid CLIENT] SVG dimensions - width:', svg.getAttribute('width'), 'height:', svg.getAttribute('height'));
                  console.log('[Mermaid CLIENT] SVG viewBox:', svg.getAttribute('viewBox'));

                  // Check for error indicators
                  var errorText=svg.querySelector('text');
                  if(errorText&&errorText.textContent&&errorText.textContent.toLowerCase().includes('syntax error')){
                    console.warn('[Mermaid CLIENT] Diagram ' + diagramIndex + ' - Syntax error detected:', errorText.textContent);
                    var wrapper=mermaidDiv.closest('.mermaid-wrapper');
                    if(wrapper)wrapper.style.display='none';
                    return;
                  }

                  console.log('[Mermaid CLIENT] Diagram ' + diagramIndex + ' - Rendering successful!');

                  // Force text visibility
                  var textEls=svg.querySelectorAll('text, tspan, .nodeLabel, .edgeLabel, foreignObject div');
                  console.log('[Mermaid CLIENT] Diagram ' + diagramIndex + ' - Found ' + textEls.length + ' text elements');
                  textEls.forEach(function(el){
                    el.style.fill='#ffffff';
                    el.style.color='#ffffff';
                    el.style.visibility='visible';
                    el.style.opacity='1';
                    el.setAttribute('fill', '#ffffff');
                  });

                  // Also set fill attribute on all tspan and text elements
                  svg.querySelectorAll('text, tspan').forEach(function(el){
                    el.setAttribute('fill', '#ffffff');
                    el.setAttribute('color', '#ffffff');
                  });
                });
              },100);
            }catch(renderError){
              console.error('[Mermaid CLIENT] Render error:', renderError);
              console.error('[Mermaid CLIENT] Error details:', renderError.message, renderError.stack);
              // Hide all diagrams if render fails
              document.querySelectorAll('.mermaid-wrapper').forEach(function(wrapper){
                wrapper.style.display='none';
              });
            }
          }else{
            console.warn('[Mermaid CLIENT] window.mermaid or window.mermaid.run not available');
          }

          // Add scroll indicators to all scrollable elements
          setTimeout(function(){
            // Check all potentially scrollable elements
            var scrollableElements=document.querySelectorAll('.katex-display');
            scrollableElements.forEach(function(el){
              // Check if element has overflow
              setTimeout(function(){
                if(el.scrollWidth>el.clientWidth){
                  el.classList.add('has-scroll');

                  // Add scroll listener
                  el.addEventListener('scroll',function(){
                    if(el.scrollLeft>0){
                      el.classList.add('scrolled');
                    }else{
                      el.classList.remove('scrolled');
                    }
                  });
                }
              },50);
            });
          },150);

          // Add expand buttons and click handlers after render
          setTimeout(function(){
            document.querySelectorAll('.mermaid').forEach(function(el){
              var i=el.getAttribute('data-m-index');
              var wrapper = el.parentNode;

              // Create expand button
              var button = document.createElement('div');
              button.className = 'expand-button';
              button.innerHTML = '<svg class="expand-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg><span>Expand</span>';

              // Add button click handler
              button.addEventListener('click',function(e){
                e.stopPropagation();
                var code = originals[i]||'';
                console.log('[NotesBlockRenderer] Expand button clicked for diagram ' + i + '. Length:', code.length);
                console.log('[NotesBlockRenderer] First 200 chars:', code.substring(0, 200));
                if(window.ReactNativeWebView){
                  window.ReactNativeWebView.postMessage(JSON.stringify({
                    type:'expandDiagram',
                    diagramCode: code
                  }));
                }
              });

              wrapper.appendChild(button);
            });
            setTimeout(sendHeight,120);
          },100);
        }catch(e){
          console.warn('[NotesBlockRenderer] Error:', e);
          setTimeout(sendHeight,120);
        }
      });
    })();
  </script>
</body>
</html>`;

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'height') {
        setHeight(Math.max(120, data.value));
      } else if (data.type === 'expandDiagram') {
        console.log('[NotesBlockRenderer] Received expandDiagram message. Code length:', data.diagramCode?.length);
        setSelectedDiagram(data.diagramCode || '');
        setShowDiagramModal(true);
      } else if (data.type === 'log') {
        // Forward WebView console logs to React Native
        console.log('[WebView]', data.message);
      }
    } catch {}
  };

  return (
    <>
      <WebView
        originWhitelist={['*']}
        source={{ html, baseUrl: '' }}
        style={{ height, width: screenWidth - 24, backgroundColor: 'transparent' }}
        scrollEnabled={false}
        onMessage={handleMessage}
        scalesPageToFit={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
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
  container: { marginVertical: 16, overflow: 'hidden' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 0.5, borderBottomColor: 'rgba(142, 142, 147, 0.2)' },
  headerDark: { borderBottomColor: 'rgba(142, 142, 147, 0.2)' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  headerContent: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { fontSize: 17, fontWeight: '600', color: '#FFFFFF', letterSpacing: -0.4 },
  headerTitleDark: { color: '#FFFFFF' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, alignSelf: 'flex-start' },
  badgeText: { fontSize: 11, fontWeight: '600', letterSpacing: 0.06 },
  deleteButton: { padding: 6, marginLeft: 8 },
  contentWrapper: { marginTop: 0, overflow: 'hidden' },
});
