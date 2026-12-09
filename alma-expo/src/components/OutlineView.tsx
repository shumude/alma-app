import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { v4 as uuidv4 } from 'uuid';
import { Source, SummaryNode, isApiError } from '../types';
import { api } from '../services/api';
import { supabase } from '../config/supabase';
import { storageSettings } from '../services/storageSettings';
import { localStorageService } from '../services/localStorage';

interface OutlineViewProps {
  source: Source;
  nodes: SummaryNode[];
  onNodeSelect: (node: SummaryNode) => void;
  onNodesUpdate: (nodes: SummaryNode[]) => void;
  sourceContent?: string;
}

export default function OutlineView({
  source,
  nodes,
  onNodeSelect,
  onNodesUpdate,
  sourceContent,
}: OutlineViewProps) {
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const [loadingNodes, setLoadingNodes] = useState<Set<string>>(new Set());
  const [expandedBullets, setExpandedBullets] = useState<Set<string>>(new Set());
  const [expandedSubBullets, setExpandedSubBullets] = useState<Set<string>>(new Set());
  const [aiExpandedBullets, setAiExpandedBullets] = useState<Map<string, SummaryNode[]>>(new Map());
  const [aiExpandedSubBullets, setAiExpandedSubBullets] = useState<Map<string, SummaryNode[]>>(new Map());
  const [loadingAiBullets, setLoadingAiBullets] = useState<Set<string>>(new Set());
  const [loadingAiSubBullets, setLoadingAiSubBullets] = useState<Set<string>>(new Set());
  const [depthLevel, setDepthLevel] = useState(2);
  const [generatingOutline, setGeneratingOutline] = useState(false);

  // Load stored outline nodes when component mounts
  useEffect(() => {
    const loadStoredNodes = async () => {
      if (nodes.length === 0) {  // Only load if no nodes are already provided
        try {
          const storedNodes = await localStorageService.loadOutlineNodes(source.id);
          if (storedNodes.length > 0) {
            console.log('📝 [OUTLINE] Loaded stored nodes:', storedNodes.length);
            // Expand all bullets by default when loading stored nodes
            expandAllBullets(storedNodes);
            onNodesUpdate(storedNodes);
          }
        } catch (error) {
          console.warn('📝 [OUTLINE] Failed to load stored nodes:', error);
        }
      }
    };

    loadStoredNodes();
  }, [source.id]); // Only depend on source.id to avoid infinite re-renders

  // Expand bullets when nodes are provided as props
  useEffect(() => {
    if (nodes.length > 0) {
      expandAllBullets(nodes);
    }
  }, [nodes]);

  const getDepthLabel = (depth: number) => {
    const labels = {
      1: 'Minimal',
      2: 'Basic', 
      3: 'Moderate',
      4: 'Detailed',
      5: 'Extensive'
    };
    return labels[depth as keyof typeof labels] || 'Unknown';
  };

  const getDepthDescription = (depth: number) => {
    const descriptions = {
      1: 'High-level overview',
      2: 'Key concepts', 
      3: 'Balanced detail',
      4: 'Comprehensive coverage',
      5: 'In-depth analysis'
    };
    return descriptions[depth as keyof typeof descriptions] || '';
  };

  const getNodeDepth = (path: string) => {
    return path.split('.').length;
  };

  const getNodesByParent = (parentPath: string | null) => {
    return nodes.filter((node) => {
      if (parentPath === null) {
        return !node.path.includes('.');
      }
      return (
        node.path.startsWith(parentPath + '.') &&
        node.path.split('.').length === parentPath.split('.').length + 1
      );
    });
  };

  const toggleNode = async (node: SummaryNode) => {
    const newExpanded = new Set(expandedNodes);
    
    if (newExpanded.has(node.path)) {
      newExpanded.delete(node.path);
    } else {
      newExpanded.add(node.path);
      
      if (node.has_children && getNodesByParent(node.path).length === 0) {
        await expandNode(node);
      }
    }
    
    setExpandedNodes(newExpanded);
  };

  const toggleBullet = (nodeId: string, bulletIndex: number) => {
    const bulletId = `${nodeId}-bullet-${bulletIndex}`;
    const newExpanded = new Set(expandedBullets);
    
    if (newExpanded.has(bulletId)) {
      newExpanded.delete(bulletId);
    } else {
      newExpanded.add(bulletId);
    }
    
    setExpandedBullets(newExpanded);
  };

  const toggleSubBullet = (nodeId: string, bulletIndex: number, subBulletIndex: number) => {
    const subBulletId = `${nodeId}-bullet-${bulletIndex}-sub-${subBulletIndex}`;
    const newExpanded = new Set(expandedSubBullets);
    
    if (newExpanded.has(subBulletId)) {
      newExpanded.delete(subBulletId);
    } else {
      newExpanded.add(subBulletId);
    }
    
    setExpandedSubBullets(newExpanded);
  };

  const expandAllBullets = (nodesToExpand: SummaryNode[]) => {
    const newExpandedBullets = new Set<string>();
    const newExpandedSubBullets = new Set<string>();
    
    nodesToExpand.forEach((node) => {
      if (Array.isArray(node.bullets)) {
        node.bullets.forEach((bullet, bulletIndex) => {
          const bulletChildren = typeof bullet === 'object' ? bullet.children || [] : [];
          if (bulletChildren.length > 0) {
            const bulletId = `${node.id}-bullet-${bulletIndex}`;
            newExpandedBullets.add(bulletId);
            
            // Also expand sub-bullets if they have children (future-proofing)
            bulletChildren.forEach((child, childIndex) => {
              const subBulletId = `${node.id}-bullet-${bulletIndex}-sub-${childIndex}`;
              newExpandedSubBullets.add(subBulletId);
            });
          }
        });
      }
    });
    
    setExpandedBullets(newExpandedBullets);
    setExpandedSubBullets(newExpandedSubBullets);
  };

  const expandBulletWithAI = async (node: SummaryNode, bulletIndex: number, bulletText: string) => {
    const bulletId = `${node.id}-bullet-${bulletIndex}`;
    const bulletPath = `${node.path}.${bulletIndex + 1}`;
    
    setLoadingAiBullets(new Set([...loadingAiBullets, bulletId]));
    
    try {
      const result = await api.expand(
        sourceContent || bulletText,
        bulletPath,
        bulletText
      );
      
      if (!isApiError(result)) {
        const newAiExpanded = new Map(aiExpandedBullets);
        newAiExpanded.set(bulletId, result.children);
        setAiExpandedBullets(newAiExpanded);
        
        // Auto-expand the bullet to show AI content
        const newExpanded = new Set(expandedBullets);
        newExpanded.add(bulletId);
        setExpandedBullets(newExpanded);
      }
    } catch (error) {
      console.error('Failed to expand bullet with AI:', error);
      alert('Failed to expand bullet. Please try again.');
    } finally {
      const newLoading = new Set(loadingAiBullets);
      newLoading.delete(bulletId);
      setLoadingAiBullets(newLoading);
    }
  };

  const expandSubBulletWithAI = async (node: SummaryNode, bulletIndex: number, subBulletIndex: number, subBulletText: string) => {
    const subBulletId = `${node.id}-bullet-${bulletIndex}-sub-${subBulletIndex}`;
    const subBulletPath = `${node.path}.${bulletIndex + 1}.${subBulletIndex + 1}`;
    
    setLoadingAiSubBullets(new Set([...loadingAiSubBullets, subBulletId]));
    
    try {
      const result = await api.expand(
        sourceContent || subBulletText,
        subBulletPath,
        subBulletText
      );
      
      if (!isApiError(result)) {
        const newAiExpanded = new Map(aiExpandedSubBullets);
        newAiExpanded.set(subBulletId, result.children);
        setAiExpandedSubBullets(newAiExpanded);
        
        // Auto-expand the sub-bullet to show AI content
        const newExpanded = new Set(expandedSubBullets);
        newExpanded.add(subBulletId);
        setExpandedSubBullets(newExpanded);
      }
    } catch (error) {
      console.error('Failed to expand sub-bullet with AI:', error);
      alert('Failed to expand sub-bullet. Please try again.');
    } finally {
      const newLoading = new Set(loadingAiSubBullets);
      newLoading.delete(subBulletId);
      setLoadingAiSubBullets(newLoading);
    }
  };

  const expandNode = async (node: SummaryNode) => {
    setLoadingNodes(new Set([...loadingNodes, node.path]));
    
    try {
      const result = await api.expand(
        sourceContent || node.text, 
        node.path, 
        node.text  // Pass the node text as parent content
      );
      
      if (!isApiError(result)) {
        const { data: userData } = await supabase.auth.getUser();
        const userId = userData?.user?.id || 'anonymous';
        
        const newNodes: SummaryNode[] = [];
        for (const child of result.children) {
          const newNode = {
            id: `temp-${uuidv4()}`,  // Temporary ID for UI
            user_id: userId,
            source_id: source.id,
            path: child.path,
            text: child.text,
            has_children: child.has_children,
            created_at: new Date().toISOString(),
          };

          // Note: Nodes are now saved via rich document JSON system
          newNodes.push(newNode);
        }
        
        onNodesUpdate([...nodes, ...newNodes]);
      }
    } finally {
      const newLoadingNodes = new Set(loadingNodes);
      newLoadingNodes.delete(node.path);
      setLoadingNodes(newLoadingNodes);
    }
  };

  const generateOutline = async () => {
    if (!sourceContent) return;
    
    setGeneratingOutline(true);
    try {
      const result = await api.generateOutline(sourceContent, depthLevel, source.id);
      
      console.log('📝 [OUTLINE] API result:', result);
      console.log('📝 [OUTLINE] API result stringified:', JSON.stringify(result, null, 2));
      
      if (!isApiError(result)) {
        const { data: userData } = await supabase.auth.getUser();
        const userId = userData?.user?.id || 'anonymous';
        
        if (!result.nodes || !Array.isArray(result.nodes)) {
          console.error('Invalid API response - missing nodes array:', result);
          return;
        }
        
        // Check storage mode to decide where to save nodes
        await storageSettings.loadSettings();
        const isLocalMode = storageSettings.isLocalOnly();
        
        console.log('📝 [OUTLINE] Storage mode:', isLocalMode ? 'local' : 'cloud');
        
        const newNodes: SummaryNode[] = [];
        for (const node of result.nodes) {
          console.log('📝 [OUTLINE] Raw node from API:', JSON.stringify(node, null, 2));
          
          // Handle new format with title and bullets
          const newNode = {
            id: `temp-${uuidv4()}`,  // Temporary ID for UI
            user_id: userId,
            source_id: source.id,
            path: node.path,
            title: node.title,  // New field
            text: node.text || (node.bullets ? node.bullets.join(' ') : ''), // Backward compatibility
            bullets: node.bullets,  // New field
            has_children: node.hasChildren,
            children: node.children,  // New field
            created_at: new Date().toISOString(),
          };
          
          console.log('📝 [OUTLINE] Creating node:', JSON.stringify(newNode, null, 2));
          
          // Note: Nodes are now saved via rich document JSON system
          console.log('📝 [OUTLINE] Using in-memory node (saved to rich document JSON)');
          newNodes.push(newNode);
        }
        
        console.log('📝 [OUTLINE] Final newNodes array:', newNodes);
        
        // Save nodes to local storage for persistence
        try {
          await localStorageService.saveOutlineNodes(source.id, newNodes);
        } catch (error) {
          console.warn('📝 [OUTLINE] Failed to save nodes to local storage:', error);
        }
        
        // Expand all bullets by default
        expandAllBullets(newNodes);
        
        onNodesUpdate(newNodes);
      } else {
        console.error('❌ [OUTLINE] API error:', result.error);
        alert(`Failed to generate outline: ${result.error}`);
      }
    } catch (error) {
      console.error('💥 [OUTLINE] Fatal error:', error);
      alert(`Error generating outline: ${String(error)}`);
    } finally {
      setGeneratingOutline(false);
    }
  };

  const renderNode = (node: SummaryNode, level: number = 0) => {
    const depth = getNodeDepth(node.path);
    if (depth > depthLevel) return null;
    
    const children = getNodesByParent(node.path);
    const isExpanded = expandedNodes.has(node.path);
    const isLoading = loadingNodes.has(node.path);
    
    // Check if this is the new bullet format
    const isBulletFormat = node.bullets && node.bullets.length > 0;
    
    return (
      <View key={node.id} style={[styles.nodeContainer, { marginLeft: level * 20 }]}>
        <View style={styles.nodeHeader}>
          <View style={styles.nodeContent}>
            {node.has_children && (
              <TouchableOpacity
                style={styles.expandButton}
                onPress={() => toggleNode(node)}
              >
                {isLoading ? (
                  <ActivityIndicator size="small" color="#007AFF" />
                ) : (
                  <Ionicons
                    name={isExpanded ? 'chevron-down' : 'chevron-forward'}
                    size={20}
                    color="#007AFF"
                  />
                )}
              </TouchableOpacity>
            )}
            {/* AI Expand Button for Main Node */}
            <TouchableOpacity
              style={styles.mainAiExpandButton}
              onPress={() => expandNode(node)}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color="#FF6B35" />
              ) : (
                <Ionicons
                  name="sparkles"
                  size={14}
                  color="#FF6B35"
                />
              )}
            </TouchableOpacity>
            <View style={styles.nodeTextContainer}>
              {isBulletFormat ? (
                <>
                  {/* Display title with bullet marker */}
                  {node.title && (
                    <View style={styles.titleContainer}>
                      <Text style={styles.bulletMarker}>•</Text>
                      <Text style={styles.nodeTitle}>{node.title}</Text>
                    </View>
                  )}
                  {/* Display bullet points */}
                  {node.bullets.map((bullet, index) => {
                    // Handle both string and object formats
                    const bulletText = typeof bullet === 'string' ? bullet : bullet.text;
                    const bulletChildren = typeof bullet === 'object' ? bullet.children || [] : [];
                    const bulletId = `${node.id}-bullet-${index}`;
                    const isBulletExpanded = expandedBullets.has(bulletId);
                    const hasBulletChildren = bulletChildren.length > 0;
                    
                    return (
                      <View key={index} style={styles.bulletContainer}>
                        <View style={styles.bulletHeaderContainer}>
                          {hasBulletChildren && (
                            <TouchableOpacity
                              style={styles.bulletExpandButton}
                              onPress={() => toggleBullet(node.id, index)}
                            >
                              <Ionicons
                                name={isBulletExpanded ? 'chevron-down' : 'chevron-forward'}
                                size={14}
                                color="#007AFF"
                              />
                            </TouchableOpacity>
                          )}
                          {/* AI Expand Button */}
                          <TouchableOpacity
                            style={styles.aiExpandButton}
                            onPress={() => expandBulletWithAI(node, index, bulletText)}
                            disabled={loadingAiBullets.has(bulletId)}
                          >
                            {loadingAiBullets.has(bulletId) ? (
                              <ActivityIndicator size="small" color="#FF6B35" />
                            ) : (
                              <Ionicons
                                name="sparkles"
                                size={12}
                                color="#FF6B35"
                              />
                            )}
                          </TouchableOpacity>
                          <Text style={styles.mainBulletMarker}>•</Text>
                        </View>
                        <View style={styles.bulletContentContainer}>
                          <TouchableOpacity 
                            style={styles.bulletTextContainer}
                            onPress={() => hasBulletChildren && toggleBullet(node.id, index)}
                            disabled={!hasBulletChildren}
                          >
                            <Text style={styles.bulletText}>{bulletText}</Text>
                          </TouchableOpacity>
                          {/* Display children of this specific bullet */}
                          {hasBulletChildren && isBulletExpanded && (
                            <View style={styles.subBulletsContainer}>
                              {bulletChildren.map((child, childIndex) => {
                                const subBulletId = `${node.id}-bullet-${index}-sub-${childIndex}`;
                                const isSubBulletExpanded = expandedSubBullets.has(subBulletId);
                                const hasSubChildren = false; // Original sub-bullets don't have children
                                const hasAiChildren = aiExpandedSubBullets.has(subBulletId);
                                
                                return (
                                  <View key={childIndex} style={styles.subBulletContainer}>
                                    <View style={styles.subBulletHeaderContainer}>
                                      {(hasSubChildren || hasAiChildren) && (
                                        <TouchableOpacity
                                          style={styles.subBulletExpandButton}
                                          onPress={() => toggleSubBullet(node.id, index, childIndex)}
                                        >
                                          <Ionicons
                                            name={isSubBulletExpanded ? 'chevron-down' : 'chevron-forward'}
                                            size={12}
                                            color="#007AFF"
                                          />
                                        </TouchableOpacity>
                                      )}
                                      {/* AI Expand Button for Sub-bullets */}
                                      <TouchableOpacity
                                        style={styles.aiExpandSubButton}
                                        onPress={() => expandSubBulletWithAI(node, index, childIndex, child)}
                                        disabled={loadingAiSubBullets.has(subBulletId)}
                                      >
                                        {loadingAiSubBullets.has(subBulletId) ? (
                                          <ActivityIndicator size="small" color="#FF6B35" />
                                        ) : (
                                          <Ionicons
                                            name="sparkles"
                                            size={10}
                                            color="#FF6B35"
                                          />
                                        )}
                                      </TouchableOpacity>
                                      <Text style={styles.subBulletMarker}>◦</Text>
                                    </View>
                                    <TouchableOpacity 
                                      style={styles.subBulletTextContainer}
                                      onPress={() => (hasSubChildren || hasAiChildren) && toggleSubBullet(node.id, index, childIndex)}
                                      disabled={!hasSubChildren && !hasAiChildren}
                                    >
                                      <Text style={styles.subBulletText}>{child}</Text>
                                    </TouchableOpacity>
                                    {/* Display AI-generated content for sub-bullets */}
                                    {hasAiChildren && isSubBulletExpanded && (
                                      <View style={styles.aiSubBulletsContainer}>
                                        {aiExpandedSubBullets.get(subBulletId)?.map((aiChild, aiIndex) => (
                                          <View key={aiIndex} style={styles.aiSubBulletContainer}>
                                            <Text style={styles.aiSubBulletMarker}>▸</Text>
                                            <Text style={styles.aiSubBulletText}>{aiChild.text}</Text>
                                          </View>
                                        ))}
                                      </View>
                                    )}
                                  </View>
                                );
                              })}
                            </View>
                          )}
                          {/* Display AI-generated content for bullets */}
                          {aiExpandedBullets.has(bulletId) && isBulletExpanded && (
                            <View style={styles.aiBulletsContainer}>
                              {aiExpandedBullets.get(bulletId)?.map((aiChild, aiIndex) => (
                                <View key={`ai-${aiIndex}`} style={styles.aiSubBulletContainer}>
                                  <Text style={styles.aiSubBulletMarker}>▸</Text>
                                  <Text style={styles.aiSubBulletText}>{aiChild.text}</Text>
                                </View>
                              ))}
                            </View>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </>
              ) : (
                <>
                  {/* Fallback to old format */}
                  <Text style={styles.nodePath}>{node.path}</Text>
                  <Text style={styles.nodeText}>
                    {node.text}
                  </Text>
                </>
              )}
            </View>
          </View>
        </View>
        
        {isExpanded && children.map((child) => renderNode(child, level + 1))}
      </View>
    );
  };

  const rootNodes = getNodesByParent(null);

  return (
    <View style={styles.container}>
      <View style={styles.controls}>
        <View style={styles.depthInfo}>
          <Text style={styles.depthLabel}>{getDepthLabel(depthLevel)}</Text>
          <Text style={styles.depthDescription}>{getDepthDescription(depthLevel)}</Text>
        </View>
        <View style={styles.depthButtons}>
          <TouchableOpacity
            style={styles.depthButton}
            onPress={() => setDepthLevel(Math.max(1, depthLevel - 1))}
          >
            <Ionicons name="remove" size={20} color="#007AFF" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.depthButton}
            onPress={() => setDepthLevel(Math.min(5, depthLevel + 1))}
          >
            <Ionicons name="add" size={20} color="#007AFF" />
          </TouchableOpacity>
        </View>
      </View>
      
      <ScrollView style={styles.scrollView} contentContainerStyle={{ paddingBottom: 100 }}>
        {rootNodes.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>
              No outline available for this source yet.
            </Text>
            {sourceContent && (
              <TouchableOpacity
                style={[styles.generateButton, generatingOutline && styles.generateButtonDisabled]}
                onPress={generateOutline}
                disabled={generatingOutline}
              >
                {generatingOutline ? (
                  <ActivityIndicator size="small" color="#007AFF" />
                ) : (
                  <Ionicons name="list-outline" size={20} color="#007AFF" />
                )}
                <Text style={styles.generateButtonText}>
                  {generatingOutline ? 'Generating...' : 'Generate Outline'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          rootNodes.map((node) => renderNode(node))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  depthInfo: {
    flex: 1,
  },
  depthLabel: {
    fontSize: 18,
    fontWeight: '600',
    color: '#98DDE4',
    marginBottom: 2,
  },
  depthDescription: {
    fontSize: 13,
    color: '#999',
    fontWeight: '500',
  },
  depthButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  depthButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1a1a1a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollView: {
    flex: 1,
    padding: 16,
  },
  nodeContainer: {
    marginBottom: 16,
  },
  nodeHeader: {
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#333',
  },
  nodeContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  expandButton: {
    width: 24,
    height: 24,
    marginRight: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mainAiExpandButton: {
    width: 22,
    height: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
    backgroundColor: '#FFF5F0',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#FF6B35',
  },
  nodeTextContainer: {
    flex: 1,
  },
  // New bullet-point styles
  titleContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  bulletMarker: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#98DDE4',
    marginRight: 10,
    marginTop: 1,
  },
  nodeTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    flex: 1,
    lineHeight: 24,
  },
  bulletContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: 16,
    marginBottom: 8,
  },
  bulletHeaderContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bulletExpandButton: {
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 4,
  },
  aiExpandButton: {
    width: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 4,
    backgroundColor: '#FFF5F0',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#FF6B35',
  },
  bulletContentContainer: {
    flex: 1,
    flexDirection: 'column',
  },
  bulletTextContainer: {
    flex: 1,
  },
  bulletText: {
    fontSize: 15,
    color: '#CCC',
    lineHeight: 20,
    marginBottom: 3,
  },
  mainBulletMarker: {
    fontSize: 16,
    color: '#CCC',
    marginRight: 8,
    marginTop: 1,
    fontWeight: '500',
    minWidth: 8,
  },
  subBulletsContainer: {
    paddingLeft: 8,
    marginTop: 2,
    borderLeftWidth: 1,
    borderLeftColor: '#333',
  },
  subBulletContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 2,
    paddingLeft: 6,
  },
  subBulletHeaderContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  subBulletExpandButton: {
    width: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 3,
  },
  aiExpandSubButton: {
    width: 14,
    height: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 3,
    backgroundColor: '#FFF5F0',
    borderRadius: 7,
    borderWidth: 0.5,
    borderColor: '#FF6B35',
  },
  subBulletTextContainer: {
    flex: 1,
  },
  subBulletMarker: {
    fontSize: 12,
    color: '#999',
    marginRight: 6,
    marginTop: 1,
    minWidth: 6,
  },
  subBulletText: {
    flex: 1,
    fontSize: 14,
    color: '#AAA',
    lineHeight: 18,
  },
  // AI-generated content styles
  aiBulletsContainer: {
    paddingLeft: 12,
    marginTop: 4,
    borderLeftWidth: 2,
    borderLeftColor: '#FF6B35',
    backgroundColor: '#FFFAF8',
    borderRadius: 4,
    paddingVertical: 4,
  },
  aiSubBulletsContainer: {
    paddingLeft: 8,
    marginTop: 2,
    borderLeftWidth: 1,
    borderLeftColor: '#FF6B35',
    backgroundColor: '#FFFAF8',
    borderRadius: 3,
    paddingVertical: 2,
  },
  aiSubBulletContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 3,
    paddingLeft: 4,
  },
  aiSubBulletMarker: {
    fontSize: 12,
    color: '#FF6B35',
    marginRight: 6,
    marginTop: 2,
    fontWeight: '600',
    minWidth: 8,
  },
  aiSubBulletText: {
    flex: 1,
    fontSize: 13,
    color: '#8B4513',
    lineHeight: 17,
    fontStyle: 'italic',
  },
  // Old format styles (kept for backward compatibility)
  nodePath: {
    fontSize: 12,
    color: '#999',
    marginBottom: 4,
  },
  nodeText: {
    fontSize: 15,
    color: '#CCC',
  },
  emptyState: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: '#999',
    textAlign: 'center',
    marginBottom: 20,
  },
  generateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    gap: 8,
  },
  generateButtonDisabled: {
    opacity: 0.6,
  },
  generateButtonText: {
    fontSize: 16,
    color: '#98DDE4',
    fontWeight: '600',
  },
});