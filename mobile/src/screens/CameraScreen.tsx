import React, { useState, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Alert,
  Linking,
} from 'react-native';
import {
  CameraView,
  useCameraPermissions,
  CameraType,
  FlashMode,
  BarcodeScanningResult,
} from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Haptics from 'expo-haptics';
import { Colors, getThemeColors } from '../constants/colors';
import { Spacing, BorderRadius, Typography, Shadows } from '../constants/theme';
import { CaptureButton } from '../components/camera/CaptureButton';
import { ScanningOverlay, CAMERA_RETICLE_SIZE } from '../components/camera/ScanningOverlay';
import { ScanningProgressOverlay } from '../components/camera/ScanningProgressOverlay';
import { FoodAnalysisModal } from '../components/nutrition/FoodAnalysisModal';
import { apiService } from '../services/api';
import { fetchProductByBarcode } from '../services/openFoodFacts';
import { FoodItemDetection, RecognitionResponse } from '../types';
import { useDietStore } from '../store/useDietStore';

export interface CapturedPhotoData {
  uri: string;
  base64?: string | null;
  width?: number;
  height?: number;
}

/**
 * Compresses and resizes high-resolution camera/gallery images before Base64 conversion.
 * Reduces 10MB camera frames to ~200-300KB, preventing memory spikes and frame drops.
 */
async function optimizeImageForAnalysis(sourceUri: string): Promise<{
  uri: string;
  base64?: string;
  width: number;
  height: number;
}> {
  try {
    const manipResult = await ImageManipulator.manipulateAsync(
      sourceUri,
      [{ resize: { width: 1024 } }],
      {
        compress: 0.7,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      }
    );
    return {
      uri: manipResult.uri,
      base64: manipResult.base64,
      width: manipResult.width,
      height: manipResult.height,
    };
  } catch (e) {
    console.warn('Image optimization skipped or failed, using original uri:', e);
    return { uri: sourceUri, width: 1024, height: 1024 };
  }
}

export interface CameraScreenProps {
  onNavigateToDashboard?: () => void;
  onNavigateToChat?: () => void;
  isActive?: boolean;
}

export const CameraScreen: React.FC<CameraScreenProps> = ({
  onNavigateToDashboard,
  onNavigateToChat,
  isActive = true,
}) => {
  const isDarkMode = useDietStore((state) => state.isDarkMode);
  const useMockData = useDietStore((state) => state.useMockData);
  const startBackgroundAnalysis = useDietStore((state) => state.startBackgroundAnalysis);
  const theme = getThemeColors(isDarkMode);

  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [flash, setFlash] = useState<FlashMode>('off');
  const [cameraMode, setCameraMode] = useState<'photo' | 'barcode'>('photo');
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [isOpeningGallery, setIsOpeningGallery] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [capturedImage, setCapturedImage] = useState<CapturedPhotoData | null>(null);
  const [isAnalysisModalVisible, setIsAnalysisModalVisible] = useState<boolean>(false);
  const [detectedFood, setDetectedFood] = useState<FoodItemDetection | undefined>(undefined);
  const [detectedFoods, setDetectedFoods] = useState<FoodItemDetection[] | undefined>(undefined);
  const [detectedPlateName, setDetectedPlateName] = useState<string | null>(null);
  const [isFinalizingAnalysis, setIsFinalizingAnalysis] = useState<boolean>(false);
  const [isBarcodeLoading, setIsBarcodeLoading] = useState<boolean>(false);
  const [scannedBarcodeText, setScannedBarcodeText] = useState<string | null>(null);

  const cameraRef = useRef<CameraView>(null);
  const lastScannedTimeRef = useRef<number>(0);
  const recognitionPromiseRef = useRef<Promise<RecognitionResponse | void> | null>(null);
  const lastRecognitionErrorRef = useRef<string | null>(null);

  // Cycle flash modes: off -> on -> auto -> off
  const handleCycleFlash = () => {
    Haptics.selectionAsync().catch(() => {});
    setFlash((prev) => {
      if (prev === 'off') return 'on';
      if (prev === 'on') return 'auto';
      return 'off';
    });
  };

  const getFlashDetails = () => {
    switch (flash) {
      case 'on':
        return { icon: '⚡', text: 'Açık' };
      case 'auto':
        return { icon: '⚡A', text: 'Oto' };
      default:
        return { icon: '⚡', text: 'Kapalı' };
    }
  };

  // Day 16: Open Food Facts Barcode Scan Handler
  const handleBarcodeScanned = async ({ data }: BarcodeScanningResult) => {
    if (!isActive || cameraMode !== 'barcode' || isBarcodeLoading) return;

    const now = Date.now();
    // Debounce 3 seconds to avoid duplicate triggers
    if (now - lastScannedTimeRef.current < 3000) return;
    lastScannedTimeRef.current = now;

    setIsBarcodeLoading(true);
    setScannedBarcodeText(data);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

    try {
      const result = await fetchProductByBarcode(data);

      setDetectedFood(result.detection);
      setDetectedFoods([result.detection]);
      setDetectedPlateName(null);
      setCapturedImage({
        uri:
          result.imageUrl ||
          'https://images.unsplash.com/photo-1550583724-b2692b85b150?auto=format&fit=crop&w=600&q=80',
      });
      // Directly open the bottom sheet FoodAnalysisModal with the recognized product nutrition
      setIsAnalysisModalVisible(true);
    } catch (error) {
      console.warn('Barkod taranırken hata oluştu:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Barkod bilgisi işlenemedi. Lütfen tekrar deneyin.';
      Alert.alert('Barkod Bilgisi', message);
    } finally {
      setIsBarcodeLoading(false);
      setScannedBarcodeText(null);
    }
  };

  // Day 9 & 10: Instant Photo Capture & Immediate Futuristic Laser Scan Flow
  const handleCapturePress = async () => {
    if (isCapturing) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    if (cameraMode === 'barcode') {
      if (useDietStore.getState().useMockData) {
        await handleBarcodeScanned({
          data: '8690637012345',
          type: 'ean13',
          cornerPoints: [],
          bounds: { origin: { x: 0, y: 0 }, size: { width: 0, height: 0 } },
        });
      } else {
        Alert.alert('Barkod Okuma', 'Barkodu veya QR kodu kameranın ortasına hizalayın; otomatik okunacaktır.');
      }
      return;
    }

    try {
      setIsCapturing(true);

      let imageUri: string | null = null;
      let width: number | undefined;
      let height: number | undefined;

      if (cameraRef.current) {
        try {
          const photo = await cameraRef.current.takePictureAsync({
            quality: 0.8,
            skipProcessing: false,
          });

          if (photo?.uri) {
            imageUri = photo.uri;
            width = photo.width;
            height = photo.height;
          }
        } catch (camErr) {
          console.warn(
            'Cihaz kamerasından çekim alınamadı, yedek mock görsel ile devam ediliyor:',
            camErr
          );
        }
      }

      // Fail-safe: demo görseli yalnızca mock modda kullan; canlı modda sessiz fake veri yok.
      if (!imageUri) {
        if (useDietStore.getState().useMockData) {
          imageUri =
            'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=1000&q=80';
        } else {
          Alert.alert('Kamera Hatası', 'Kamera görüntüsü alınamadı. Lütfen tekrar deneyin.');
          return;
        }
      }

      // Freeze the captured frame immediately at shutter resolution so there is zero
      // post-capture slide/lag, while compressing to 1024px JPEG asynchronously for the API.
      setCapturedImage({
        uri: imageUri,
        width,
        height,
      });
      setIsScanning(true);

      const rawUri = imageUri;
      lastRecognitionErrorRef.current = null;
      recognitionPromiseRef.current = (async () => {
        try {
          const optimized = await optimizeImageForAnalysis(rawUri);
          const payloadToAnalyze = optimized.base64 || optimized.uri;
          const res = await apiService.analyzeFoodImage(payloadToAnalyze);
          if (res?.detectedFoods && res.detectedFoods.length > 0) {
            setDetectedFood(res.detectedFoods[0]);
            setDetectedFoods(res.detectedFoods);
            setDetectedPlateName(res.plateName ?? null);
          }
          return res;
        } catch (err) {
          console.warn('Food recognition error:', err);
          lastRecognitionErrorRef.current =
            err instanceof Error && err.message
              ? err.message
              : 'Yapay zekâ tabağınızı analiz edemedi. Lütfen tekrar deneyin.';
          return undefined;
        }
      })();
    } catch (error) {
      console.error('Fotoğraf çekilirken hata oluştu:', error);
      const errMsg =
        error instanceof Error && error.message
          ? error.message
          : 'Fotoğraf kaydedilirken bir hata oluştu. Lütfen tekrar deneyin.';
      Alert.alert('Çekim Hatası', errMsg);
    } finally {
      setIsCapturing(false);
    }
  };

  // Day 9 & 10: Ultra-Fast Photo Picker from Gallery directly launching Laser Scan
  const handlePickImage = async () => {
    if (isOpeningGallery) return;

    try {
      setIsOpeningGallery(true);

      if (cameraRef.current) {
        try {
          await cameraRef.current.pausePreview();
        } catch {
          // Ignore
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        selectionLimit: 1,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

        // Optimize gallery photo before Base64 analysis
        const optimized = await optimizeImageForAnalysis(asset.uri);
        const finalUri = optimized.uri;
        const finalBase64 = optimized.base64 || asset.base64;

        setCapturedImage({
          uri: finalUri,
          base64: finalBase64,
          width: optimized.width || asset.width,
          height: optimized.height || asset.height,
        });
        // Immediately start laser scan on picked gallery image
        setIsScanning(true);

        // Concurrently query AI vision recognition service (live or mock) using Base64 data
        const payloadToAnalyze = finalBase64 || finalUri;
        lastRecognitionErrorRef.current = null;
        recognitionPromiseRef.current = apiService
          .analyzeFoodImage(payloadToAnalyze)
          .then((res) => {
            if (res?.detectedFoods && res.detectedFoods.length > 0) {
              setDetectedFood(res.detectedFoods[0]);
              setDetectedFoods(res.detectedFoods);
              setDetectedPlateName(res.plateName ?? null);
            }
            return res;
          })
          .catch((err) => {
            console.warn('Food recognition error:', err);
            lastRecognitionErrorRef.current =
              err instanceof Error && err.message
                ? err.message
                : 'Yapay zekâ tabağınızı analiz edemedi. Lütfen tekrar deneyin.';
          });
      }
    } catch (error) {
      console.error('Galeriden seçim yapılırken hata oluştu:', error);
      const errMsg =
        error instanceof Error && error.message
          ? error.message
          : 'Galeriden görsel seçilemedi.';
      Alert.alert('Galeri Hatası', errMsg);
    } finally {
      setIsOpeningGallery(false);
      if (cameraRef.current) {
        try {
          await cameraRef.current.resumePreview();
        } catch {
          // Ignore
        }
      }
    }
  };

  // Phase 3.1: Cal AI Non-Blocking Background Analysis Mode
  const handleRunInBackground = () => {
    if (!capturedImage) return;
    const activeUri = capturedImage.uri;
    const activePromise = recognitionPromiseRef.current;
    const delayedPromise = new Promise<RecognitionResponse | void>((resolve, reject) => {
      setTimeout(async () => {
        if (activePromise) {
          try {
            const res = await activePromise;
            if (!res && lastRecognitionErrorRef.current) {
              reject(new Error(lastRecognitionErrorRef.current));
              return;
            }
            resolve(res);
            return;
          } catch (err) {
            reject(err);
            return;
          }
        }
        resolve();
      }, 2200);
    });

    startBackgroundAnalysis(activeUri, delayedPromise);
    setIsScanning(false);
    setCapturedImage(null);
    if (onNavigateToDashboard) {
      onNavigateToDashboard();
    }
  };

  // Cancel scanning and return to live camera feed
  const handleCancelScan = () => {
    recognitionPromiseRef.current = null;
    lastRecognitionErrorRef.current = null;
    setIsScanning(false);
    setCapturedImage(null);
    setDetectedFood(undefined);
    setDetectedFoods(undefined);
    setDetectedPlateName(null);
    setIsFinalizingAnalysis(false);
    if (cameraRef.current) {
      try {
        cameraRef.current.resumePreview?.()?.catch?.(() => {});
      } catch {
        // Ignore
      }
    }
  };

  // Handle Scan Complete: Await any pending recognition before launching FoodAnalysisModal
  const handleScanComplete = async () => {
    let analysis: RecognitionResponse | void | undefined;
    if (recognitionPromiseRef.current) {
      setIsFinalizingAnalysis(true);
      try {
        analysis = await recognitionPromiseRef.current;
      } catch (err) {
        console.warn('Food recognition error:', err);
        lastRecognitionErrorRef.current =
          err instanceof Error && err.message
            ? err.message
            : 'Yapay zekâ tabağınızı analiz edemedi. Lütfen tekrar deneyin.';
        analysis = undefined;
      } finally {
        setIsFinalizingAnalysis(false);
      }
      recognitionPromiseRef.current = null;
    }

    const hasResults =
      Boolean(analysis) && Boolean((analysis as RecognitionResponse).detectedFoods?.length);
    const isMockMode = useDietStore.getState().useMockData;

    setIsScanning(false);

    if (!isMockMode && !hasResults) {
      Alert.alert(
        'Analiz Başarısız',
        lastRecognitionErrorRef.current ||
          'Yapay zekâ tabağınızı analiz edemedi. Lütfen tekrar deneyin.'
      );
      lastRecognitionErrorRef.current = null;
      setCapturedImage(null);
      setDetectedFood(undefined);
      setDetectedFoods(undefined);
      setDetectedPlateName(null);
      return;
    }

    if (analysis && 'plateName' in analysis) {
      setDetectedPlateName(analysis.plateName ?? null);
    }

    setIsAnalysisModalVisible(true);
  };

  // Close analysis modal and resume live camera feed
  const handleCloseModal = () => {
    setIsAnalysisModalVisible(false);
    setCapturedImage(null);
    setDetectedFood(undefined);
    setDetectedFoods(undefined);
    setDetectedPlateName(null);
    if (cameraRef.current) {
      try {
        cameraRef.current.resumePreview?.()?.catch?.(() => {});
      } catch {
        // Ignore
      }
    }
  };

  // Confirm meal logging and return to live camera feed
  const handleConfirmMeal = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setIsAnalysisModalVisible(false);
    setCapturedImage(null);
    setDetectedFood(undefined);
    setDetectedFoods(undefined);
    setDetectedPlateName(null);
    if (cameraRef.current) {
      try {
        cameraRef.current.resumePreview?.()?.catch?.(() => {});
      } catch {
        // Ignore
      }
    }
    Alert.alert(
      '🎉 Başarıyla Kaydedildi!',
      'Yemek günlük beslenme listenize eklendi. Günlük kalori, sağlık skoru ve makro ilerlemeniz anında güncellendi.',
      [
        {
          text: 'Özete Git 📊',
          onPress: () => onNavigateToDashboard?.(),
        },
        {
          text: 'Yeni Çekim 📸',
          style: 'cancel',
        },
      ]
    );
  };

  // Loading state while checking system permissions
  if (!permission) {
    return (
      <View style={[styles.centerContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={[styles.loadingText, { color: theme.textMuted }]}>
          Kamera izinleri kontrol ediliyor...
        </Text>
      </View>
    );
  }

  // Permission not granted: Display aesthetic permission onboarding view
  if (!permission.granted) {
    return (
      <View style={[styles.permissionContainer, { backgroundColor: theme.background }]}>
        <View
          style={[
            styles.permissionCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          {/* Illustrative Icon Badge */}
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: theme.primaryMuted, borderColor: theme.primaryLight },
            ]}
          >
            <Text style={styles.cameraIcon}>📸</Text>
          </View>

          <Text
            style={[
              styles.badgeText,
              { color: isDarkMode ? theme.primary : Colors.primaryDark },
            ]}
          >
            KAMERA ERİŞİMİ
          </Text>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            Akıllı Yemek Tarayıcısı
          </Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            DietAI yapay zekâsının tabağınızdaki yiyecekleri tanıması, porsiyonlarını hesaplaması ve besin değerlerini saniyeler içinde analiz etmesi için kamera erişimi gereklidir.
          </Text>

          {/* Feature Highlights */}
          <View style={styles.featuresList}>
            <View style={[styles.featureItem, { backgroundColor: theme.surfaceSubtle }]}>
              <Text style={styles.featureIcon}>⚡</Text>
              <View style={styles.featureTextGroup}>
                <Text style={[styles.featureTitle, { color: theme.textPrimary }]}>
                  Anında Yemek Tespiti
                </Text>
                <Text style={[styles.featureDesc, { color: theme.textMuted }]}>
                  Tabağı vizöre gösterin, yapay zekâ analiz etsin.
                </Text>
              </View>
            </View>

            <View style={[styles.featureItem, { backgroundColor: theme.surfaceSubtle }]}>
              <Text style={styles.featureIcon}>🥗</Text>
              <View style={styles.featureTextGroup}>
                <Text style={[styles.featureTitle, { color: theme.textPrimary }]}>
                  Otomatik Porsiyon & Makrolar
                </Text>
                <Text style={[styles.featureDesc, { color: theme.textMuted }]}>
                  Kalori, protein, karbonhidrat ve yağ dengesini çıkarır.
                </Text>
              </View>
            </View>

            <View style={[styles.featureItem, { backgroundColor: theme.surfaceSubtle }]}>
              <Text style={styles.featureIcon}>🔒</Text>
              <View style={styles.featureTextGroup}>
                <Text style={[styles.featureTitle, { color: theme.textPrimary }]}>
                  Gizlilik Odaklı
                </Text>
                <Text style={[styles.featureDesc, { color: theme.textMuted }]}>
                  Fotoğraflarınız yalnızca besin analizi amacıyla işlenir.
                </Text>
              </View>
            </View>
          </View>

          {/* Permission CTA */}
          <TouchableOpacity
            style={styles.permissionButton}
            onPress={requestPermission}
            activeOpacity={0.85}
          >
            <Text style={styles.permissionButtonText}>Kameraya İzin Ver 🚀</Text>
          </TouchableOpacity>

          {!permission.canAskAgain && (
            <View style={styles.deniedContainer}>
              <Text style={styles.deniedWarningText}>
                ⚠️ Kamera izni reddedildi. Lütfen telefonunuzun Ayarlar menüsünden DietAI uygulamasına kamera izni verin.
              </Text>
              <TouchableOpacity
                style={[
                  styles.settingsButton,
                  { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
                ]}
                onPress={() => Linking.openSettings()}
                activeOpacity={0.8}
              >
                <Text style={[styles.settingsButtonText, { color: theme.textPrimary }]}>
                  ⚙️ Cihaz Ayarlarını Aç
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    );
  }

  const flashInfo = getFlashDetails();

  // If a photo was captured or picked: Render the Futuristic Laser Scan and FoodAnalysisModal
  if (capturedImage) {
    return (
      <View style={styles.cameraContainer}>
        {isScanning && !isFinalizingAnalysis ? (
          <ScanningOverlay
            imageUri={capturedImage.uri}
            onScanComplete={handleScanComplete}
            onCancel={handleCancelScan}
            onRunInBackground={handleRunInBackground}
          />
        ) : (
          <Image
            source={{ uri: capturedImage.uri }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
        )}

        <ScanningProgressOverlay visible={isFinalizingAnalysis} activeStep={2} />

        {/* Day 11: Bottom Sheet Food Analysis Drawer */}
        <FoodAnalysisModal
          visible={isAnalysisModalVisible}
          imageUri={capturedImage.uri}
          plateName={detectedPlateName}
          detectedFood={detectedFood}
          detectedFoods={detectedFoods}
          onClose={handleCloseModal}
          onConfirm={handleConfirmMeal}
          onAskDietitian={onNavigateToChat}
        />
      </View>
    );
  }

  // Permission granted & Live: Render Full-Screen CameraView Viewfinder with HUD Controls
  return (
    <View style={styles.cameraContainer}>
      {/* 1. Native Camera Feed View with Ref & Barcode Scanner Settings */}
      {isActive ? (
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing={facing}
          flash={flash}
          barcodeScannerSettings={{
            barcodeTypes: ['qr', 'ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39'],
          }}
          onBarcodeScanned={cameraMode === 'barcode' ? handleBarcodeScanned : undefined}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }]} />
      )}

      {/* 2. Mathematically Centered Aiming Reticle Layer (Locked to 50%/50%) */}
      <View style={styles.reticleOverlayLayer} pointerEvents="none">
        {cameraMode === 'photo' ? (
          <View style={styles.reticleFrame}>
            <View style={[styles.corner, styles.topLeft]} />
            <View style={[styles.corner, styles.topRight]} />
            <View style={[styles.corner, styles.bottomLeft]} />
            <View style={[styles.corner, styles.bottomRight]} />
            <Text style={styles.reticleHintText}>AI Vizör Aktif</Text>
          </View>
        ) : (
          <View style={styles.barcodeReticleFrame}>
            <View style={[styles.corner, styles.topLeft, styles.barcodeCorner]} />
            <View style={[styles.corner, styles.topRight, styles.barcodeCorner]} />
            <View style={[styles.corner, styles.bottomLeft, styles.barcodeCorner]} />
            <View style={[styles.corner, styles.bottomRight, styles.barcodeCorner]} />

            {/* Barcode Laser Reticle Line */}
            <View style={styles.barcodeLaserLine} />

            <Text style={styles.barcodeHintText}>
              {isBarcodeLoading
                ? 'Veritabanı Aranıyor...'
                : 'Barkodu Çizgiye Hizalayın'}
            </Text>
            <Text style={styles.barcodeSubHintText}>EAN-13 • UPC • Open Food Facts</Text>
          </View>
        )}
      </View>

      {/* 3. Independent Top & Bottom HUD Controls Overlay (Rendered on top with zIndex) */}
      <View style={styles.overlayContainer} pointerEvents="box-none">
        {/* Top HUD Group: Flash Mode Toggle, Instruction Pill & Mode Switcher */}
        <View style={styles.topHudGroup} pointerEvents="box-none">
          <View style={styles.topBar}>
            <TouchableOpacity
              style={[styles.topActionButton, flash !== 'off' && styles.topActionActive]}
              onPress={handleCycleFlash}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.topActionIcon}>{flashInfo.icon}</Text>
              <Text style={styles.topActionText}>{flashInfo.text}</Text>
            </TouchableOpacity>

            <View style={styles.instructionPill}>
              <Text style={styles.instructionDot}>●</Text>
              <Text style={styles.instructionText}>
                {cameraMode === 'barcode'
                  ? 'Barkodu vizöre hizalayın'
                  : 'Tabağı vizöre hizalayın'}
              </Text>
            </View>

            <View style={styles.topActionPlaceholder} />
          </View>

          {/* Mode Switcher Pill: AI Food Vision vs Open Food Facts Barcode */}
          <View style={styles.modeSwitcherContainer}>
            <TouchableOpacity
              style={[styles.modeTab, cameraMode === 'photo' && styles.modeTabActive]}
              onPress={() => setCameraMode('photo')}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.modeTabText,
                  cameraMode === 'photo' && styles.modeTabTextActive,
                ]}
              >
                📸 Yemek Tanıma
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modeTab, cameraMode === 'barcode' && styles.modeTabActive]}
              onPress={() => setCameraMode('barcode')}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.modeTabText,
                  cameraMode === 'barcode' && styles.modeTabTextActive,
                ]}
              >
                🏷️ Paket / Barkod
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Floating Barcode Loading Indicator */}
        {isBarcodeLoading && (
          <View style={styles.barcodeLoadingBadge}>
            <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: 8 }} />
            <Text style={styles.barcodeLoadingText}>
              {scannedBarcodeText
                ? `Barkod Okundu (${scannedBarcodeText}) • Çözümleniyor...`
                : 'Ürün Aranıyor...'}
            </Text>
          </View>
        )}

        {/* Bottom HUD: Gallery Shortcut, Shutter CaptureButton, and Camera Flip Switch */}
        <View style={styles.bottomControlsBar}>
          {/* Gallery Shortcut Button */}
          <TouchableOpacity
            style={styles.sideControlCircle}
            onPress={handlePickImage}
            disabled={isOpeningGallery || isCapturing}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            {isOpeningGallery ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.sideControlIcon}>🖼️</Text>
            )}
            <Text style={styles.sideControlText}>
              {isOpeningGallery ? '...' : 'Galeri'}
            </Text>
          </TouchableOpacity>

          {/* Central Interactive Capture Shutter Button */}
          <View style={styles.captureButtonWrapper}>
            <CaptureButton
              onPress={handleCapturePress}
              isLoading={isCapturing || isBarcodeLoading}
              disabled={isCapturing || isBarcodeLoading}
            />
            {cameraMode === 'barcode' && useMockData && (
              <Text style={styles.shutterHintText}>Dokun: Test Barkodu</Text>
            )}
          </View>

          {/* Front / Back Camera Flip Button */}
          <TouchableOpacity
            style={styles.sideControlCircle}
            onPress={() => setFacing((prev) => (prev === 'back' ? 'front' : 'back'))}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.sideControlIcon}>🔄</Text>
            <Text style={styles.sideControlText}>
              {facing === 'back' ? 'Ön' : 'Arka'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
    padding: Spacing.xl,
  },
  loadingText: {
    ...Typography.body,
    color: Colors.textMuted,
    marginTop: Spacing.md,
  },
  permissionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
    padding: Spacing.lg,
  },
  permissionCard: {
    width: '100%',
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.xxl,
    padding: Spacing.xxl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.card,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.primaryMuted,
    borderWidth: 2,
    borderColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  cameraIcon: {
    fontSize: 40,
  },
  badgeText: {
    ...Typography.tiny,
    color: Colors.primaryDark,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  title: {
    ...Typography.h2,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: Spacing.xs,
    lineHeight: 20,
    marginBottom: Spacing.lg,
  },
  featuresList: {
    width: '100%',
    marginVertical: Spacing.sm,
    gap: Spacing.md,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceSubtle,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
  },
  featureIcon: {
    fontSize: 24,
    marginRight: Spacing.md,
  },
  featureTextGroup: {
    flex: 1,
  },
  featureTitle: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
  },
  featureDesc: {
    ...Typography.tiny,
    color: Colors.textMuted,
    marginTop: 2,
  },
  permissionButton: {
    width: '100%',
    backgroundColor: Colors.primary,
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.xl,
    alignItems: 'center',
    marginTop: Spacing.xl,
    ...Shadows.card,
  },
  permissionButtonText: {
    ...Typography.bodyBold,
    color: Colors.textInverse,
    fontSize: 16,
  },
  deniedWarningText: {
    ...Typography.tiny,
    color: Colors.danger,
    textAlign: 'center',
    marginTop: Spacing.md,
    lineHeight: 16,
  },
  deniedContainer: {
    width: '100%',
    alignItems: 'center',
  },
  settingsButton: {
    marginTop: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  settingsButtonText: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
  },
  cameraContainer: {
    flex: 1,
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  reticleOverlayLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  overlayContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    elevation: 10,
    justifyContent: 'space-between',
    paddingTop: Spacing.md,
    paddingBottom: Spacing.lg,
    paddingHorizontal: Spacing.lg,
  },
  topHudGroup: {
    gap: Spacing.sm,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 0,
  },
  topActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  topActionActive: {
    borderColor: Colors.calories,
    backgroundColor: 'rgba(245, 158, 11, 0.3)',
  },
  topActionIcon: {
    fontSize: 14,
    marginRight: 4,
    color: '#FFFFFF',
  },
  topActionText: {
    ...Typography.tiny,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  topActionPlaceholder: {
    width: 60,
  },
  instructionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  instructionDot: {
    color: Colors.primary,
    fontSize: 10,
    marginRight: Spacing.xs,
  },
  instructionText: {
    ...Typography.tiny,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  reticleFrame: {
    width: CAMERA_RETICLE_SIZE,
    height: CAMERA_RETICLE_SIZE,
    borderRadius: BorderRadius.xxl,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderColor: Colors.primary,
  },
  topLeft: {
    top: -2,
    left: -2,
    borderTopWidth: 3.5,
    borderLeftWidth: 3.5,
    borderTopLeftRadius: BorderRadius.md,
  },
  topRight: {
    top: -2,
    right: -2,
    borderTopWidth: 3.5,
    borderRightWidth: 3.5,
    borderTopRightRadius: BorderRadius.md,
  },
  bottomLeft: {
    bottom: -2,
    left: -2,
    borderBottomWidth: 3.5,
    borderLeftWidth: 3.5,
    borderBottomLeftRadius: BorderRadius.md,
  },
  bottomRight: {
    bottom: -2,
    right: -2,
    borderBottomWidth: 3.5,
    borderRightWidth: 3.5,
    borderBottomRightRadius: BorderRadius.md,
  },
  reticleHintText: {
    ...Typography.tiny,
    color: 'rgba(255, 255, 255, 0.65)',
    letterSpacing: 1.2,
    fontWeight: '600',
  },
  bottomControlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingBottom: Spacing.xs,
  },
  captureButtonWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideControlCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideControlIcon: {
    fontSize: 18,
  },
  sideControlText: {
    ...Typography.tiny,
    fontSize: 9,
    color: '#FFFFFF',
    fontWeight: '600',
    marginTop: 1,
  },
  modeSwitcherContainer: {
    flexDirection: 'row',
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderRadius: BorderRadius.full,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    marginVertical: 0,
  },
  modeTab: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
  },
  modeTabActive: {
    backgroundColor: Colors.primary,
  },
  modeTabText: {
    ...Typography.tiny,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '600',
  },
  modeTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  barcodeReticleFrame: {
    width: 290,
    height: 170,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
  },
  barcodeCorner: {
    borderColor: Colors.calories,
  },
  barcodeLaserLine: {
    position: 'absolute',
    left: 12,
    right: 12,
    height: 2,
    backgroundColor: Colors.calories,
    shadowColor: Colors.calories,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
    elevation: 4,
  },
  barcodeHintText: {
    ...Typography.captionBold,
    color: '#FFFFFF',
    marginTop: 65,
  },
  barcodeSubHintText: {
    ...Typography.tiny,
    color: 'rgba(255, 255, 255, 0.65)',
    marginTop: 4,
  },
  barcodeLoadingBadge: {
    position: 'absolute',
    top: 108,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: Colors.calories,
    zIndex: 20,
    ...Shadows.card,
  },
  barcodeLoadingText: {
    ...Typography.captionBold,
    color: '#FFFFFF',
  },
  shutterHintText: {
    ...Typography.tiny,
    fontSize: 9,
    color: 'rgba(255, 255, 255, 0.8)',
    marginTop: 4,
    fontWeight: '600',
  },
});
