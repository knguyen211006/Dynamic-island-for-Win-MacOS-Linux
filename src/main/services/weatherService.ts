import { tr } from '../../shared/i18n';
import type { ResolvedLanguage, WeatherInfo } from '../../shared/types';

function decodeWmoCode(code: number, lang: ResolvedLanguage): { label: string; rain: boolean } {
  if (code === 0) return { label: tr(lang, 'Trời quang', 'Clear'), rain: false };
  if (code <= 3) return { label: tr(lang, 'Ít mây', 'Partly Cloudy'), rain: false };
  if (code === 45 || code === 48) return { label: tr(lang, 'Sương mù', 'Fog'), rain: false };
  if (code >= 51 && code <= 67) return { label: tr(lang, 'Có mưa', 'Rain'), rain: true };
  if (code >= 71 && code <= 77) return { label: tr(lang, 'Có tuyết', 'Snow'), rain: false };
  if (code >= 80 && code <= 82) return { label: tr(lang, 'Mưa rào', 'Showers'), rain: true };
  if (code >= 95) return { label: tr(lang, 'Dông bão', 'Thunderstorm'), rain: true };
  return { label: tr(lang, 'Nhiều mây', 'Cloudy'), rain: false };
}

export class WeatherService {
  private latest: WeatherInfo | null = null;
  private lastCity = '';
  private lastLang: ResolvedLanguage = 'vi';
  private cachedCoords: { lat: number; lon: number; resolvedCity: string } | null = null;
  private readonly listeners = new Set<(w: WeatherInfo | null) => void>();

  public subscribe(listener: (w: WeatherInfo | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public get(): WeatherInfo | null {
    return this.latest;
  }

  public async refresh(
    cityInput: string,
    lang: ResolvedLanguage = 'vi',
  ): Promise<WeatherInfo | null> {
    const city = cityInput.trim() || 'Ho Chi Minh City';
    try {
      if (
        !this.cachedCoords ||
        this.lastCity.toLowerCase() !== city.toLowerCase() ||
        this.lastLang !== lang
      ) {
        const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=${lang}&format=json`;
        const geoRes = await fetch(geoUrl, { signal: AbortSignal.timeout(5000) });
        if (!geoRes.ok) return this.latest;
        const geoData = (await geoRes.json()) as {
          results?: Array<{ latitude: number; longitude: number; name: string }>;
        };
        const first = geoData.results?.[0];
        if (!first) return this.latest;
        this.cachedCoords = {
          lat: first.latitude,
          lon: first.longitude,
          resolvedCity: first.name,
        };
        this.lastCity = city;
        this.lastLang = lang;
      }

      const { lat, lon, resolvedCity } = this.cachedCoords;
      const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code&hourly=precipitation_probability&forecast_hours=2&timezone=auto`;
      const wxRes = await fetch(wxUrl, { signal: AbortSignal.timeout(5000) });
      if (!wxRes.ok) return this.latest;
      const wxData = (await wxRes.json()) as {
        current?: { temperature_2m?: number; relative_humidity_2m?: number; weather_code?: number };
        hourly?: { precipitation_probability?: number[] };
      };

      const code = Number(wxData.current?.weather_code ?? 0);
      const decoded = decodeWmoCode(code, lang);
      const probs = wxData.hourly?.precipitation_probability ?? [];
      const rainSoon = decoded.rain || probs.some((p) => p >= 65);

      this.latest = {
        city: resolvedCity,
        tempC: Math.round(Number(wxData.current?.temperature_2m ?? 0)),
        condition: decoded.label,
        code,
        humidity: Math.round(Number(wxData.current?.relative_humidity_2m ?? 0)),
        rainAlert: rainSoon,
        updatedAt: Date.now(),
      };
      this.emit();
      return this.latest;
    } catch {
      return this.latest;
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.latest);
    }
  }
}
