import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';

const HISTORY_KEY = 'location-history';
const YANDEX_MAPS_API_KEY = process.env.EXPO_PUBLIC_YANDEX_MAPS_API_KEY;
const LOCATION_COLLECTION_MS = 8000;
const GOOD_ACCURACY_METERS = 25;
const BEST_ACCURACY =
  Location.Accuracy.BestForNavigation ?? Location.Accuracy.Highest;
const DEFAULT_COORDS = {
  latitude: 55.751244,
  longitude: 37.618423,
};

export default function App() {
  const [permissionStatus, setPermissionStatus] = useState(null);
  const [location, setLocation] = useState(null);
  const [address, setAddress] = useState('');
  const [history, setHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const mapHtml = useMemo(() => {
    const coords = location || DEFAULT_COORDS;
    return buildYandexMapHtml({
      apiKey: YANDEX_MAPS_API_KEY,
      latitude: coords.latitude,
      longitude: coords.longitude,
      markerText: location ? address || 'Текущее место' : '',
      hasMarker: Boolean(location),
    });
  }, [address, location]);

  const loadHistory = useCallback(async () => {
    try {
      const storedHistory = await AsyncStorage.getItem(HISTORY_KEY);
      setHistory(storedHistory ? JSON.parse(storedHistory) : []);
    } catch {
      setHistory([]);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const saveHistoryItem = useCallback(async (item) => {
    const nextHistory = [item, ...history].slice(0, 10);
    setHistory(nextHistory);
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory));
  }, [history]);

  const formatAddress = (place) => {
    if (!place) {
      return 'Адрес не найден';
    }

    return [
      place.country,
      place.region,
      place.city || place.district,
      place.street,
      place.streetNumber,
    ]
      .filter(Boolean)
      .join(', ') || 'Адрес не найден';
  };

  const requestLocation = useCallback(async () => {
    try {
      setIsLoading(true);
      setError('');

      const permission = await Location.requestForegroundPermissionsAsync();
      setPermissionStatus(permission.status);

      if (permission.status !== Location.PermissionStatus.GRANTED) {
        setError('Разрешите доступ к геолокации в настройках устройства.');
        return;
      }

      const currentPosition = await getMostAccuratePosition();
      const coords = {
        latitude: currentPosition.coords.latitude,
        longitude: currentPosition.coords.longitude,
        accuracy: currentPosition.coords.accuracy,
        measuredAt: currentPosition.timestamp,
      };

      setLocation(coords);

      const places = await Location.reverseGeocodeAsync({
        latitude: coords.latitude,
        longitude: coords.longitude,
      });
      const readableAddress = formatAddress(places[0]);
      setAddress(readableAddress);

      await saveHistoryItem({
        id: `${Date.now()}`,
        ...coords,
        address: readableAddress,
        createdAt: new Date().toLocaleString('ru-RU'),
      });
    } catch {
      setError('Не удалось определить местоположение. Проверьте GPS и интернет.');
    } finally {
      setIsLoading(false);
    }
  }, [saveHistoryItem]);

  const clearHistory = useCallback(async () => {
    await AsyncStorage.removeItem(HISTORY_KEY);
    setHistory([]);
  }, []);

  const selectHistoryItem = (item) => {
    setLocation({
      latitude: item.latitude,
      longitude: item.longitude,
      accuracy: item.accuracy,
      measuredAt: item.measuredAt,
    });
    setAddress(item.address);
  };

  const confirmClearHistory = () => {
    if (!history.length) {
      return;
    }

    Alert.alert('Очистить историю?', 'Все сохраненные места будут удалены.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Очистить', style: 'destructive', onPress: clearHistory },
    ]);
  };

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.kicker}>Yandex Maps + Expo Location</Text>
          <Text style={styles.title}>Геолокация устройства</Text>
        </View>

        <View style={styles.mapFrame}>
          {YANDEX_MAPS_API_KEY ? (
            <WebView
              key={`${location?.latitude || DEFAULT_COORDS.latitude}-${location?.longitude || DEFAULT_COORDS.longitude}-${address}`}
              source={{ html: mapHtml }}
              originWhitelist={['*']}
              javaScriptEnabled
              domStorageEnabled
              style={styles.map}
            />
          ) : (
            <View style={styles.mapPlaceholder}>
              <Text style={styles.mapPlaceholderTitle}>Добавьте ключ Яндекс.Карт</Text>
              <Text style={styles.mapPlaceholderText}>
                Создайте файл .env и укажите EXPO_PUBLIC_YANDEX_MAPS_API_KEY.
              </Text>
            </View>
          )}
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            pressed || isLoading ? styles.primaryButtonPressed : null,
          ]}
          onPress={requestLocation}
          disabled={isLoading}
        >
          {isLoading ? (
            <View style={styles.loadingButtonContent}>
              <ActivityIndicator color="#17202a" />
              <Text style={styles.loadingButtonText}>Уточняем координаты...</Text>
            </View>
          ) : (
            <Text style={styles.primaryButtonText}>Определить местоположение</Text>
          )}
        </Pressable>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <View style={styles.infoPanel}>
          <InfoRow
            label="Широта"
            value={location ? location.latitude.toFixed(6) : 'Не определена'}
          />
          <InfoRow
            label="Долгота"
            value={location ? location.longitude.toFixed(6) : 'Не определена'}
          />
          <InfoRow
            label="Точность"
            value={formatAccuracy(location?.accuracy)}
            hint={getAccuracyHint(location?.accuracy)}
          />
          <InfoRow
            label="Время замера"
            value={formatMeasuredAt(location?.measuredAt)}
          />
          <InfoRow label="Адрес" value={address || 'Не определен'} />
          <InfoRow
            label="Доступ"
            value={permissionStatus === 'granted' ? 'Разрешен' : 'Не запрошен'}
          />
        </View>

        <View style={styles.historyHeader}>
          <Text style={styles.sectionTitle}>История мест</Text>
          <Pressable onPress={confirmClearHistory} hitSlop={10}>
            <Text style={styles.clearText}>Очистить</Text>
          </Pressable>
        </View>

        {history.length ? (
          <FlatList
            data={history}
            keyExtractor={(item) => item.id}
            scrollEnabled={false}
            renderItem={({ item }) => (
              <Pressable
                style={({ pressed }) => [
                  styles.historyItem,
                  pressed ? styles.historyItemPressed : null,
                ]}
                onPress={() => selectHistoryItem(item)}
              >
                <Text style={styles.historyAddress} numberOfLines={2}>
                  {item.address}
                </Text>
                <Text style={styles.historyMeta}>
                  {item.latitude.toFixed(5)}, {item.longitude.toFixed(5)} - {formatAccuracy(item.accuracy)} - {item.createdAt}
                </Text>
              </Pressable>
            )}
          />
        ) : (
          <View style={styles.emptyHistory}>
            <Text style={styles.emptyText}>Пока нет сохраненных мест</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({ label, value, hint }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
      {hint ? <Text style={styles.infoHint}>{hint}</Text> : null}
    </View>
  );
}

async function getMostAccuratePosition() {
  let bestPosition = await Location.getCurrentPositionAsync({
    accuracy: BEST_ACCURACY,
  });

  let subscription = null;

  try {
    await new Promise((resolve) => {
      const timeoutId = setTimeout(resolve, LOCATION_COLLECTION_MS);

      Location.watchPositionAsync(
        {
          accuracy: BEST_ACCURACY,
          distanceInterval: 0,
          timeInterval: 1000,
        },
        (position) => {
          if (isBetterPosition(position, bestPosition)) {
            bestPosition = position;
          }

          if (getAccuracyValue(bestPosition) <= GOOD_ACCURACY_METERS) {
            clearTimeout(timeoutId);
            resolve();
          }
        }
      )
        .then((nextSubscription) => {
          subscription = nextSubscription;
        })
        .catch(() => {
          clearTimeout(timeoutId);
          resolve();
        });
    });
  } finally {
    subscription?.remove();
  }

  return bestPosition;
}

function isBetterPosition(nextPosition, currentBestPosition) {
  return getAccuracyValue(nextPosition) < getAccuracyValue(currentBestPosition);
}

function getAccuracyValue(position) {
  const accuracy = position?.coords?.accuracy;
  return Number.isFinite(accuracy) ? accuracy : Number.POSITIVE_INFINITY;
}

function formatAccuracy(accuracy) {
  if (!Number.isFinite(accuracy)) {
    return 'Не определена';
  }

  return `примерно ${Math.round(accuracy)} м`;
}

function getAccuracyHint(accuracy) {
  if (!Number.isFinite(accuracy)) {
    return '';
  }

  if (accuracy <= 25) {
    return 'Очень хороший сигнал';
  }

  if (accuracy <= 60) {
    return 'Нормально, но адрес может немного отличаться';
  }

  return 'Слабый сигнал: попробуйте подойти к окну или выйти на улицу';
}

function formatMeasuredAt(timestamp) {
  if (!timestamp) {
    return 'Не определено';
  }

  return new Date(timestamp).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function buildYandexMapHtml({ apiKey, latitude, longitude, markerText, hasMarker }) {
  const encodedKey = encodeURIComponent(apiKey || '');
  const markerTextJson = JSON.stringify(markerText);

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
        <style>
          html, body, #map {
            height: 100%;
            margin: 0;
            padding: 0;
            width: 100%;
          }
        </style>
        <script src="https://api-maps.yandex.ru/2.1/?apikey=${encodedKey}&lang=ru_RU"></script>
      </head>
      <body>
        <div id="map"></div>
        <script>
          ymaps.ready(function () {
            var center = [${latitude}, ${longitude}];
            var map = new ymaps.Map('map', {
              center: center,
              controls: ['zoomControl', 'geolocationControl'],
              zoom: ${hasMarker ? 17 : 10}
            });

            if (${hasMarker}) {
              var placemark = new ymaps.Placemark(center, {
                balloonContent: ${markerTextJson},
                hintContent: 'Вы здесь'
              }, {
                preset: 'islands#redDotIcon'
              });

              map.geoObjects.add(placemark);
            }
          });
        </script>
      </body>
    </html>
  `;
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: '#17202a',
    flex: 1,
  },
  content: {
    padding: 18,
    paddingBottom: 32,
  },
  header: {
    paddingBottom: 16,
    paddingTop: 12,
  },
  kicker: {
    color: '#7dd3fc',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0,
    marginBottom: 6,
  },
  title: {
    color: '#ffffff',
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 0,
    lineHeight: 36,
  },
  mapFrame: {
    backgroundColor: '#263241',
    borderRadius: 8,
    height: 330,
    overflow: 'hidden',
  },
  map: {
    backgroundColor: '#263241',
    height: '100%',
    width: '100%',
  },
  mapPlaceholder: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  mapPlaceholderTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '900',
    marginBottom: 8,
    textAlign: 'center',
  },
  mapPlaceholderText: {
    color: '#cbd5e1',
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
    textAlign: 'center',
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#a7f3d0',
    borderRadius: 8,
    justifyContent: 'center',
    marginTop: 16,
    minHeight: 54,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  primaryButtonPressed: {
    opacity: 0.78,
  },
  primaryButtonText: {
    color: '#17202a',
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'center',
  },
  loadingButtonContent: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  loadingButtonText: {
    color: '#17202a',
    fontSize: 15,
    fontWeight: '900',
  },
  errorText: {
    color: '#fecaca',
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
    marginTop: 12,
    textAlign: 'center',
  },
  infoPanel: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    marginTop: 16,
    paddingHorizontal: 14,
  },
  infoRow: {
    borderBottomColor: '#e5e7eb',
    borderBottomWidth: 1,
    paddingVertical: 13,
  },
  infoLabel: {
    color: '#64748b',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 5,
  },
  infoValue: {
    color: '#111827',
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 22,
  },
  infoHint: {
    color: '#64748b',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
    marginTop: 4,
  },
  historyHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
    marginTop: 22,
  },
  sectionTitle: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '900',
  },
  clearText: {
    color: '#7dd3fc',
    fontSize: 14,
    fontWeight: '900',
  },
  historyItem: {
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    marginBottom: 10,
    padding: 13,
  },
  historyItemPressed: {
    opacity: 0.75,
  },
  historyAddress: {
    color: '#111827',
    fontSize: 15,
    fontWeight: '900',
    lineHeight: 20,
  },
  historyMeta: {
    color: '#64748b',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 7,
  },
  emptyHistory: {
    alignItems: 'center',
    backgroundColor: '#263241',
    borderRadius: 8,
    padding: 18,
  },
  emptyText: {
    color: '#cbd5e1',
    fontSize: 14,
    fontWeight: '700',
  },
});
