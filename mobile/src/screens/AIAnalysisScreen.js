import React, { useState, useEffect } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  ScrollView, 
  Image, 
  ActivityIndicator,
  Dimensions,
  TouchableOpacity
} from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import api from '../services/apiService';
import { COLORS, SPACING, BORDER_RADIUS } from '../constants/theme';
import { Brain, ShieldCheck, AlertTriangle, ChevronLeft, Download } from 'lucide-react-native';

const { width } = Dimensions.get('window');

const AIAnalysisScreen = () => {
  const route = useRoute();
  const navigation = useNavigation();
  const { id } = route.params;
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    fetchResults();
  }, [id]);

  const fetchResults = async () => {
    try {
      const data = await api.getAIResults(id);
      if (data && (data.resultEnsembleImage || data.detectionsEnsemble)) {
        setResults(data);
      } else {
        // If no results, maybe it hasn't been analyzed yet
        // In a real app, we might trigger analysis here or show a "Run AI" button
      }
    } catch (error) {
      console.error('Failed to fetch AI results:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleRunAnalysis = async () => {
    setAnalyzing(true);
    try {
      const data = await api.runAIAnalysis(id);
      setResults(data.aiResults || data);
    } catch (error) {
      console.error('AI Analysis failed:', error);
    } finally {
      setAnalyzing(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>Fetching AI Insights...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {results ? (
          <>
            <View style={styles.summaryCard}>
              <View style={styles.summaryHeader}>
                <View style={styles.iconCircle}>
                  <Brain color={COLORS.white} size={24} />
                </View>
                <View>
                  <Text style={styles.summaryTitle}>Ensemble AI Result</Text>
                  <Text style={styles.summarySub}>Analyzed: {new Date(results.analyzedAt || Date.now()).toLocaleDateString()}</Text>
                </View>
              </View>
              
              <View style={styles.findingRow}>
                <View style={[styles.findingBadge, { backgroundColor: results.detectionsEnsemble?.length > 0 ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)' }]}>
                  {results.detectionsEnsemble?.length > 0 ? (
                    <AlertTriangle color={COLORS.danger} size={16} />
                  ) : (
                    <ShieldCheck color={COLORS.success} size={16} />
                  )}
                  <Text style={[styles.findingText, { color: results.detectionsEnsemble?.length > 0 ? COLORS.danger : COLORS.success }]}>
                    {results.detectionsEnsemble?.length > 0 
                      ? `${results.detectionsEnsemble.length} Detections Found` 
                      : 'No Anomalies Detected'}
                  </Text>
                </View>
              </View>
            </View>

            {results.resultEnsembleImage && (
              <View style={styles.imageSection}>
                <Text style={styles.sectionTitle}>AI Annotated View</Text>
                <View style={styles.imageContainer}>
                  <Image 
                    source={{ uri: `${api.defaults.baseURL}/uploads/${results.resultEnsembleImage}` }}
                    style={styles.aiImage}
                    resizeMode="contain"
                  />
                  <TouchableOpacity style={styles.downloadBtn}>
                    <Download color={COLORS.white} size={20} />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Detection Details</Text>
              {results.detectionsEnsemble && results.detectionsEnsemble.length > 0 ? (
                results.detectionsEnsemble.map((det, index) => (
                  <View key={index} style={styles.detectionCard}>
                    <View style={styles.detHeader}>
                      <Text style={styles.detClass}>{det.class || 'Anomaly'}</Text>
                      <Text style={styles.detScore}>{(det.score * 100).toFixed(1)}% Confidence</Text>
                    </View>
                    <Text style={styles.detMeta}>Location: [{det.bbox?.map(b => b.toFixed(0)).join(', ')}]</Text>
                  </View>
                ))
              ) : (
                <View style={styles.noDetectionCard}>
                  <ShieldCheck color={COLORS.success} size={32} />
                  <Text style={styles.noDetectionText}>All clear. No significant findings identified by the AI models.</Text>
                </View>
              )}
            </View>
          </>
        ) : (
          <View style={styles.noResultsContainer}>
            <Brain color={COLORS.secondary} size={64} style={{ marginBottom: SPACING.lg }} />
            <Text style={styles.noResultsTitle}>No AI Analysis Found</Text>
            <Text style={styles.noResultsText}>Run the AI ensemble analysis to detect potential findings in the CT scan.</Text>
            
            <TouchableOpacity 
              style={styles.runBtn}
              onPress={handleRunAnalysis}
              disabled={analyzing}
            >
              <LinearGradient colors={COLORS.primaryGradient} style={styles.runBtnGradient}>
                {analyzing ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <>
                    <Brain color={COLORS.white} size={24} />
                    <Text style={styles.runBtnText}>Run AI Ensemble</Text>
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.light,
  },
  content: {
    padding: SPACING.lg,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: SPACING.md,
    color: COLORS.secondary,
    fontWeight: '600',
  },
  summaryCard: {
    backgroundColor: COLORS.white,
    borderRadius: BORDER_RADIUS.xl,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.md,
  },
  summaryTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.dark,
  },
  summarySub: {
    fontSize: 12,
    color: COLORS.secondary,
  },
  findingRow: {
    marginTop: SPACING.sm,
  },
  findingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  findingText: {
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 6,
  },
  imageSection: {
    marginBottom: SPACING.xl,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.dark,
    marginBottom: SPACING.md,
  },
  imageContainer: {
    backgroundColor: '#000',
    borderRadius: BORDER_RADIUS.lg,
    overflow: 'hidden',
    height: width - SPACING.lg * 2,
    justifyContent: 'center',
  },
  aiImage: {
    width: '100%',
    height: '100%',
  },
  downloadBtn: {
    position: 'absolute',
    top: SPACING.md,
    right: SPACING.md,
    backgroundColor: 'rgba(0,0,0,0.5)',
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  section: {
    marginBottom: SPACING.xl,
  },
  detectionCard: {
    backgroundColor: COLORS.white,
    padding: SPACING.md,
    borderRadius: BORDER_RADIUS.lg,
    marginBottom: SPACING.sm,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.danger,
  },
  detHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  detClass: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.dark,
  },
  detScore: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.secondary,
  },
  detMeta: {
    fontSize: 11,
    color: COLORS.secondary,
  },
  noDetectionCard: {
    backgroundColor: 'rgba(16, 185, 129, 0.05)',
    padding: SPACING.lg,
    borderRadius: BORDER_RADIUS.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.2)',
  },
  noDetectionText: {
    textAlign: 'center',
    marginTop: SPACING.md,
    color: COLORS.secondary,
    lineHeight: 20,
  },
  noResultsContainer: {
    alignItems: 'center',
    marginTop: 100,
    paddingHorizontal: SPACING.xl,
  },
  noResultsTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.dark,
    marginBottom: SPACING.sm,
  },
  noResultsText: {
    textAlign: 'center',
    color: COLORS.secondary,
    lineHeight: 22,
    marginBottom: SPACING.xl,
  },
  runBtn: {
    width: '100%',
    borderRadius: BORDER_RADIUS.lg,
    overflow: 'hidden',
  },
  runBtnGradient: {
    height: 60,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  runBtnText: {
    color: COLORS.white,
    fontSize: 18,
    fontWeight: '700',
    marginLeft: 12,
  }
});

export default AIAnalysisScreen;
