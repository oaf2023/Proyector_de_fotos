import { type ChangeEvent, useState, useEffect, useCallback, useRef } from 'react';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { motion, AnimatePresence } from 'motion/react';
import { DevicePhotos } from './plugins/devicePhotos';
import { 
  Settings2, 
  ZoomIn, 
  Share2, 
  Download, 
  ArrowLeft, 
  ArrowRight, 
  Film, 
  Sun, 
  History, 
  Power,
  X,
  CheckCircle2,
  AlertCircle,
  Copy
} from 'lucide-react';

type FilterType = 'SEMANA' | 'MES' | 'AÑO';

type MediaType = 'image' | 'video';

interface ProjectorImage {
  id: string;
  url: string;
  title: string;
  film: string;
  frame: string;
  mediaType: MediaType;
}

const FILTER_CONFIG: Record<FilterType, { tray: string; limit: number }> = {
  SEMANA: {
    tray: 'Carrete reciente',
    limit: Number.POSITIVE_INFINITY,
  },
  MES: {
    tray: 'Archivo extendido',
    limit: Number.POSITIVE_INFINITY,
  },
  AÑO: {
    tray: 'Biblioteca completa',
    limit: Number.POSITIVE_INFINITY,
  },
};

interface ToastState {
  message: string;
  type: 'success' | 'error' | 'info';
}

function formatImageTitle(source: string | undefined, index: number, mediaType: MediaType) {
  const fallbackPrefix = mediaType === 'video' ? 'Video' : 'Foto';
  const fallback = `${fallbackPrefix}_${String(index + 1).padStart(3, '0')}`;

  if (!source) {
    return fallback;
  }

  const normalizedSource = source.split('?')[0].split('#')[0];
  const rawName = normalizedSource.split('/').pop() ?? normalizedSource;
  const nameWithoutExtension = rawName.replace(/\.[^/.]+$/, '');
  const decodedName = decodeURIComponent(nameWithoutExtension).trim();

  if (!decodedName) {
    return fallback;
  }

  const sanitizedName = decodedName
    .replace(/[\s-]+/g, '_')
    .replace(/[^\wÀ-ÿ]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');

  return sanitizedName || fallback;
}

function buildProjectorImage(
  url: string,
  source: string | undefined,
  index: number,
  filmLabel: string,
  mediaType: MediaType,
): ProjectorImage {
  return {
    id: `${filmLabel}-${index}-${url}`,
    url,
    title: formatImageTitle(source, index, mediaType),
    film: filmLabel,
    frame: String(index + 1).padStart(3, '0'),
    mediaType,
  };
}

function renderMedia(media: ProjectorImage, className: string, muted = true) {
  if (media.mediaType === 'video') {
    return (
      <video
        autoPlay
        className={className}
        loop
        muted={muted}
        playsInline
        preload="metadata"
        src={media.url}
      />
    );
  }

  return <img alt={media.title} className={className} src={media.url} />;
}

function sliceImagesForFilter(images: ProjectorImage[], filter: FilterType) {
  const limit = FILTER_CONFIG[filter].limit;

  if (!images.length) {
    return [];
  }

  if (!Number.isFinite(limit)) {
    return images;
  }

  return images.slice(0, limit);
}

export default function App() {
  const [activeFilter, setActiveFilter] = useState<FilterType>('SEMANA');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isLoadingPhotos, setIsLoadingPhotos] = useState(false);
  const [allImages, setAllImages] = useState<ProjectorImage[]>([]);
  const [hasRequestedInitialPhotos, setHasRequestedInitialPhotos] = useState(false);
  const isNativeShell = Capacitor.isNativePlatform();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  const showToast = useCallback((message: string, type: ToastState['type'] = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  const cleanupObjectUrls = useCallback(() => {
    objectUrlsRef.current.forEach((url) => window.URL.revokeObjectURL(url));
    objectUrlsRef.current = [];
  }, []);

  const replaceImages = useCallback((images: ProjectorImage[]) => {
    setAllImages(images);
    setCurrentIndex(0);
    setDirection(0);
    setIsZoomed(false);
  }, []);

  const openDevicePhotos = useCallback(async (automatic = false) => {
    if (!isNativeShell) {
      fileInputRef.current?.click();
      return;
    }

    setIsLoadingPhotos(true);

    try {
      const permissions = await DevicePhotos.requestPermissions();

      if (permissions.photos === 'denied') {
        showToast('Hace falta permiso a fotos para cargar la galería', 'error');
        return;
      }

      const result = await DevicePhotos.loadPhotos({
        limit: 0,
      });

      const nextImages = result.photos
        .map((photo, index) => {
          const photoUrl = photo.url;

          if (!photoUrl) {
            return null;
          }

          return buildProjectorImage(
            photoUrl,
            photo.source ?? photo.url,
            index,
            photo.mediaType === 'video' ? 'GALERIA_VIDEO' : 'GALERIA_ANDROID',
            photo.mediaType === 'video' ? 'video' : 'image',
          );
        })
        .filter((photo): photo is ProjectorImage => photo !== null);

      if (!nextImages.length) {
        showToast(automatic ? 'No se encontraron fotos en el dispositivo' : 'No se encontraron fotos para cargar', 'info');
        return;
      }

      replaceImages(nextImages);
      showToast(`${nextImages.length} elementos cargados desde el dispositivo`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      console.error('Error loading native photos:', error);
      showToast('No se pudieron cargar las fotos del dispositivo', 'error');
    } finally {
      setIsLoadingPhotos(false);
    }
  }, [isNativeShell, replaceImages, showToast]);

  const handleWebFilesSelected = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
      .filter((file): file is File => file instanceof File)
      .filter((file) => file.type.startsWith('image/') || file.type.startsWith('video/'));

    if (!files.length) {
      event.target.value = '';
      return;
    }

    setIsLoadingPhotos(true);
    cleanupObjectUrls();

    const nextImages = files.map((file, index) => {
      const objectUrl = window.URL.createObjectURL(file);
      objectUrlsRef.current.push(objectUrl);

      return buildProjectorImage(
        objectUrl,
        file.name,
        index,
        file.type.startsWith('video/') ? 'VIDEO_LOCAL' : 'ARCHIVO_LOCAL',
        file.type.startsWith('video/') ? 'video' : 'image',
      );
    });

    replaceImages(nextImages);
    showToast(`${nextImages.length} elementos cargados desde el dispositivo`);
    setIsLoadingPhotos(false);
    event.target.value = '';
  }, [cleanupObjectUrls, replaceImages, showToast]);

  useEffect(() => {
    return () => {
      cleanupObjectUrls();
    };
  }, [cleanupObjectUrls]);

  const currentImages = sliceImagesForFilter(allImages, activeFilter);
  const hasImages = currentImages.length > 0;
  const currentImage = hasImages ? currentImages[currentIndex] : null;
  const prevIndex = hasImages ? (currentIndex - 1 + currentImages.length) % currentImages.length : 0;
  const nextIndex = hasImages ? (currentIndex + 1) % currentImages.length : 0;
  const currentTray = FILTER_CONFIG[activeFilter].tray;

  // Reset index when filter changes
  useEffect(() => {
    setCurrentIndex((prev) => {
      if (!currentImages.length) {
        return 0;
      }

      return Math.min(prev, currentImages.length - 1);
    });
    setDirection(0);
  }, [activeFilter, currentImages.length]);

  useEffect(() => {
    if (!isNativeShell || hasRequestedInitialPhotos || allImages.length > 0) {
      return;
    }

    setHasRequestedInitialPhotos(true);
    void openDevicePhotos(true);
  }, [allImages.length, hasRequestedInitialPhotos, isNativeShell, openDevicePhotos]);

  const nextSlide = () => {
    if (!currentImages.length) {
      return;
    }

    setDirection(1);
    setCurrentIndex((prev) => (prev + 1) % currentImages.length);
  };

  const prevSlide = () => {
    if (!currentImages.length) {
      return;
    }

    setDirection(-1);
    setCurrentIndex((prev) => (prev - 1 + currentImages.length) % currentImages.length);
  };

  const handleDownload = async () => {
    if (!currentImage) {
      showToast('Primero carga fotos del dispositivo', 'info');
      return;
    }

    const image = currentImage;
    setIsDownloading(true);
    showToast(isNativeShell ? "Abriendo imagen..." : "Iniciando descarga...", "info");
    
    try {
      if (isNativeShell) {
        await Browser.open({
          url: image.url,
          presentationStyle: 'popover',
        });
        showToast(currentImage.mediaType === 'video' ? 'Video abierto en el navegador del sistema' : 'Imagen abierta en el navegador del sistema');
        return;
      }

      if (image.url.startsWith('blob:')) {
        const link = document.createElement('a');
        link.href = image.url;
        link.download = `${image.title.toLowerCase()}_${image.frame}.jpg`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast(currentImage.mediaType === 'video' ? 'Video descargado correctamente' : 'Imagen descargada correctamente');
        return;
      }

      const response = await fetch(image.url);
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${image.title.toLowerCase()}_${image.frame}.jpg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      showToast(currentImage.mediaType === 'video' ? 'Video descargado correctamente' : 'Imagen descargada correctamente');
    } catch (error) {
      console.error("Error downloading image:", error);
      showToast(currentImage.mediaType === 'video' ? 'Error al descargar el video' : 'Error al descargar la imagen', "error");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleShare = async () => {
    if (!currentImage) {
      showToast('Primero carga fotos del dispositivo', 'info');
      return;
    }

    const image = currentImage;
    const shareText = `Mira esta diapositiva: ${image.title} (${image.film})`;

    if (isNativeShell) {
      try {
        await Share.share({
          title: image.title,
          text: shareText,
          url: image.url,
          dialogTitle: 'Compartir diapositiva',
        });
        showToast("Compartido con éxito");
      } catch (error) {
        console.error("Error sharing natively:", error);
        showToast("Error al compartir", "error");
      }
      return;
    }

    if (navigator.share) {
      try {
        await navigator.share({
          title: image.title,
          text: shareText,
          ...(image.url.startsWith('blob:') ? {} : { url: image.url }),
        });
        showToast("Compartido con éxito");
      } catch (error) {
        if ((error as Error).name !== 'AbortError') {
          console.error("Error sharing:", error);
          showToast("Error al compartir", "error");
        }
      }
    } else {
      try {
        if (image.url.startsWith('blob:')) {
          showToast('Usa Abrir o Descargar para exportar la imagen', 'info');
          return;
        }

        await navigator.clipboard.writeText(image.url);
        showToast("Enlace copiado al portapapeles");
      } catch (error) {
        console.error("Error copying to clipboard:", error);
        showToast("Error al copiar el enlace", "error");
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col overflow-hidden bg-background">
      <input
        ref={fileInputRef}
        accept="image/*,video/*"
        aria-label="Elegir fotos o videos del dispositivo"
        className="hidden"
        multiple
        title="Elegir fotos o videos del dispositivo"
        type="file"
        onChange={handleWebFilesSelected}
      />

      {/* TopAppBar */}
      <header className="fixed top-0 w-full flex items-center justify-between px-6 h-16 z-50 bg-[#121316] shadow-[0_0_20px_rgba(255,186,56,0.05)]">
        <div className="flex items-center gap-4">
          <Settings2 className="text-[#ffd79b] w-5 h-5" />
          <h1 className="font-headline tracking-widest uppercase text-lg font-bold text-[#ffd79b]">
            Proyector de Fotos y Videos
          </h1>
        </div>
        <div className="flex items-center gap-4">
          <span className="font-headline text-[10px] text-outline tracking-widest uppercase">
            Nº Serie 883-XC
          </span>
          <div className="w-2 h-2 rounded-full bg-primary animate-pulse shadow-[0_0_8px_#ffd79b]"></div>
        </div>
      </header>

      {/* Main Content Canvas */}
      <main className="flex-1 flex flex-col items-center justify-center relative pt-16 pb-20 px-6">
        {/* Projector Beam Effect */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[300%] h-full projector-beam pointer-events-none opacity-60"></div>

        {/* Date Filter Tabs */}
        <div className="z-20 mb-6 flex gap-1 p-1 bg-surface-container rounded-sm border border-outline/10">
          {(['SEMANA', 'MES', 'AÑO'] as FilterType[]).map((filter) => (
            <button 
              key={filter}
              onClick={() => setActiveFilter(filter)}
              className={`px-4 py-1 text-[10px] uppercase font-headline tracking-widest transition-all duration-300 ${
                activeFilter === filter 
                ? 'text-primary bg-surface-variant/50' 
                : 'text-outline hover:text-primary'
              }`}
            >
              {filter}
            </button>
          ))}
        </div>

        {!hasImages ? (
          <section className="z-10 mt-10 w-full max-w-md rounded-sm border border-outline/10 bg-surface-container p-6 shadow-[0_0_30px_rgba(0,0,0,0.2)]">
            <div className="flex flex-col items-center gap-5 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-primary/20 bg-primary/10">
                <Film className="h-8 w-8 text-primary" />
              </div>
              <div className="space-y-2">
                <p className="font-headline text-xs uppercase tracking-[0.35em] text-primary">Galería del dispositivo</p>
                <h2 className="font-headline text-3xl font-light italic text-on-surface">Esta versión usa tus fotos</h2>
                <p className="text-sm leading-6 text-outline">
                  La aplicación ya no trae medios internos. Carga fotos y videos reales del dispositivo automáticamente y el proyector los organiza para SEMANA, MES y AÑO.
                </p>
              </div>
              <button
                type="button"
                disabled={isLoadingPhotos}
                onClick={() => {
                  void openDevicePhotos();
                }}
                className="rounded-sm border border-primary/30 bg-primary px-5 py-3 font-headline text-xs uppercase tracking-[0.3em] text-on-primary transition-colors hover:bg-primary-fixed-dim disabled:cursor-wait disabled:opacity-60"
              >
                {isLoadingPhotos ? 'Cargando...' : isNativeShell ? 'Recargar fotos' : 'Elegir fotos'}
              </button>
              <p className="font-headline text-[10px] uppercase tracking-[0.3em] text-outline/70">
                {isNativeShell ? 'Android leerá automáticamente la galería del dispositivo' : 'En web se abrirá el selector local de imágenes'}
              </p>
            </div>
          </section>
        ) : (
          <>
            {/* Carousel Title / Metadata */}
            <div className="mb-8 self-start md:self-center z-10 text-center w-full">
              <div className="flex items-center justify-center gap-2 mb-1">
                <span className="w-8 h-[1px] bg-primary"></span>
                <p className="font-headline text-xs uppercase tracking-[0.4em] text-primary">
                  {currentTray}
                </p>
                <span className="w-8 h-[1px] bg-primary"></span>
              </div>
              <h2 className="font-headline text-4xl font-light italic text-on-surface leading-none opacity-90">
                {currentImage?.title}
              </h2>
            </div>

            {/* 3D Carousel Section */}
            <div className="w-full max-w-md perspective-lg relative h-[360px] flex items-center justify-center">
              {/* Left Slide */}
              <div className="absolute left-0 transform -translate-x-12 rotate-y-[-45deg] scale-75 opacity-40 blur-[2px] transition-all duration-500">
                <div className="bg-white p-2 shadow-2xl">
                  <div className="bg-black w-40 h-52 flex items-center justify-center overflow-hidden">
                    {renderMedia(currentImages[prevIndex], 'w-full h-full object-cover grayscale opacity-80')}
                  </div>
                </div>
              </div>

              {/* Right Slide */}
              <div className="absolute right-0 transform translate-x-12 rotate-y-[45deg] scale-75 opacity-40 blur-[2px] transition-all duration-500">
                <div className="bg-white p-2 shadow-2xl">
                  <div className="bg-black w-40 h-52 flex items-center justify-center overflow-hidden">
                    {renderMedia(currentImages[nextIndex], 'w-full h-full object-cover grayscale opacity-80')}
                  </div>
                </div>
              </div>

              {/* Active Slide */}
              <AnimatePresence mode="wait" custom={direction}>
                <motion.div
                  key={`${activeFilter}-${currentImage?.id}`}
                  custom={direction}
                  initial={{ opacity: 0, scale: 0.8, rotateY: direction * 45 }}
                  animate={{ opacity: 1, scale: 1, rotateY: 0 }}
                  exit={{ opacity: 0, scale: 1.2, rotateY: direction * -45 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                  className="relative z-20 group cursor-pointer"
                  onClick={() => setIsZoomed(true)}
                >
                  <div className="bg-white p-3 slide-glow relative">
                    <div className="absolute left-1 top-4 bottom-4 flex flex-col justify-between items-center w-1">
                      {[...Array(5)].map((_, i) => (
                        <div key={i} className="w-1 h-2 bg-black/10 rounded-sm"></div>
                      ))}
                    </div>
                    <div className="bg-black w-64 h-80 flex items-center justify-center overflow-hidden relative">
                      {currentImage && renderMedia(currentImage, 'w-full h-full object-cover')}
                      <div className="absolute inset-0 bg-black/10 pointer-events-none mix-blend-overlay"></div>
                    </div>
                    <div className="mt-2 flex justify-between items-center px-1">
                      <span className="font-headline text-[10px] text-black/40 font-bold">
                        {currentImage?.film}
                      </span>
                      <span className="font-headline text-[10px] text-black/40 font-bold uppercase">
                        Fotograma_{currentImage?.frame}
                      </span>
                    </div>
                  </div>

                  <div className="absolute -bottom-10 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100">
                    <ZoomIn className="text-primary w-4 h-4" />
                    <span className="font-headline text-[8px] uppercase tracking-widest text-primary">
                      Tocar para ampliar
                    </span>
                  </div>

                  <div className="absolute top-4 right-4 flex flex-col gap-3 opacity-100 transition-opacity duration-300 md:top-6 md:right-6 md:opacity-0 md:group-hover:opacity-100">
                    <button 
                      onClick={(e) => { e.stopPropagation(); void handleShare(); }}
                      className="flex flex-col items-center justify-center w-12 h-12 bg-black/60 backdrop-blur-sm border border-primary/20 hover:border-primary/50 text-primary transition-all rounded-sm"
                    >
                      <Share2 className="w-5 h-5" />
                      <span className="font-headline text-[7px] uppercase tracking-tighter mt-0.5">Compartir</span>
                    </button>
                    <button 
                      disabled={isDownloading}
                      onClick={(e) => { e.stopPropagation(); void handleDownload(); }}
                      className="flex flex-col items-center justify-center w-12 h-12 bg-black/60 backdrop-blur-sm border border-primary/20 hover:border-primary/50 text-primary transition-all rounded-sm disabled:opacity-50"
                    >
                      <Download className={`w-5 h-5 ${isDownloading ? 'animate-bounce' : ''}`} />
                      <span className="font-headline text-[7px] uppercase tracking-tighter mt-0.5">
                        {isDownloading ? '...' : isNativeShell ? 'Abrir' : 'Descargar'}
                      </span>
                    </button>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="w-full max-w-xs mt-8 mb-4 z-10">
              <input 
                aria-label="Seleccionar diapositiva"
                className="w-full accent-primary" 
                max={Math.max(currentImages.length - 1, 0)} 
                min="0" 
                title="Seleccionar diapositiva"
                type="range" 
                value={currentIndex}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setDirection(val > currentIndex ? 1 : -1);
                  setCurrentIndex(val);
                }}
              />
              <div className="flex justify-between mt-1">
                <span className="font-headline text-[8px] text-outline/50">01</span>
                <span className="font-headline text-[8px] text-outline/50">{currentImages.length.toString().padStart(2, '0')}</span>
              </div>
            </div>

            <div className="mt-auto mb-8 flex items-center justify-center gap-12 z-10">
              <div className="flex flex-col items-center gap-3">
                <motion.button 
                  whileTap={{ y: 4 }}
                  onClick={prevSlide}
                  className="w-16 h-16 bg-[#1a1b1e] border-b-4 border-black/50 rounded-sm flex items-center justify-center shadow-[inset_0_1px_2px_rgba(255,255,255,0.1)] group"
                >
                  <ArrowLeft className="text-outline group-hover:text-primary transition-colors w-6 h-6" />
                </motion.button>
                <span className="font-headline text-[10px] uppercase tracking-[0.2em] text-outline/60">Ant.</span>
              </div>

              <div className="flex flex-col items-center">
                <div className="h-10 px-4 bg-surface-container-lowest border-y border-outline/10 flex items-center gap-1">
                  {[...Array(6)].map((_, i) => (
                    <div 
                      key={i} 
                      className={`w-2 h-4 transition-colors duration-300 ${i < (currentIndex + 1) * (6 / currentImages.length) ? 'bg-primary' : 'bg-surface-variant'}`}
                    ></div>
                  ))}
                  <div className="ml-4 font-headline text-primary text-xs font-bold tracking-tighter">
                    {(currentIndex + 1).toString().padStart(2, '0')} / {currentImages.length.toString().padStart(2, '0')}
                  </div>
                </div>
                <span className="font-headline text-[8px] uppercase tracking-[0.3em] text-primary/40 mt-2">Progreso</span>
              </div>

              <div className="flex flex-col items-center gap-3">
                <motion.button 
                  whileTap={{ y: 4 }}
                  onClick={nextSlide}
                  className="w-16 h-16 bg-[#1a1b1e] border-b-4 border-black/50 rounded-sm flex items-center justify-center shadow-[inset_0_1px_2px_rgba(255,255,255,0.1)] group"
                >
                  <ArrowRight className="text-outline group-hover:text-primary transition-colors w-6 h-6" />
                </motion.button>
                <span className="font-headline text-[10px] uppercase tracking-[0.2em] text-outline/60">Sig.</span>
              </div>
            </div>
          </>
        )}
      </main>

      {/* BottomNavBar */}
      <nav className="fixed bottom-0 left-0 w-full z-50 flex justify-around items-center px-2 py-2 bg-[#121316] md:px-4">
        <button
          type="button"
          onClick={() => {
            void openDevicePhotos();
          }}
          className="flex flex-col items-center justify-center bg-[#343538] text-[#ffd79b] rounded-sm p-3 scale-98 active:scale-95 transition-all duration-150"
        >
          <Film className="w-6 h-6" />
          <span className="font-body text-[8px] uppercase tracking-[0.2em] mt-1">{isLoadingPhotos ? 'Cargando' : 'Carrete'}</span>
        </button>
        <a className="flex flex-col items-center justify-center text-[#343538] p-3 hover:text-[#ffd79b] transition-all duration-150" href="#">
          <Sun className="w-6 h-6" />
          <span className="font-body text-[8px] uppercase tracking-[0.2em] mt-1">Brillo</span>
        </a>
        <a className="flex flex-col items-center justify-center text-[#343538] p-3 hover:text-[#ffd79b] transition-all duration-150" href="#">
          <History className="w-6 h-6" />
          <span className="font-body text-[8px] uppercase tracking-[0.2em] mt-1">Historial</span>
        </a>
        <a className="flex flex-col items-center justify-center text-[#343538] p-3 hover:text-[#ffd79b] transition-all duration-150" href="#">
          <Power className="w-6 h-6" />
          <span className="font-body text-[8px] uppercase tracking-[0.2em] mt-1">Apagar</span>
        </a>
      </nav>

      {/* Lightbox / Zoom View */}
      <AnimatePresence>
        {isZoomed && currentImage && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-md flex flex-col items-center justify-center p-4"
            onClick={() => setIsZoomed(false)}
          >
            <motion.button 
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="absolute top-6 right-6 text-primary hover:bg-white/10 p-2 rounded-full transition-colors"
              onClick={(e) => { e.stopPropagation(); setIsZoomed(false); }}
            >
              <X className="w-8 h-8" />
            </motion.button>

            <motion.div 
              initial={{ scale: 0.8, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.8, y: 20 }}
              className="relative max-w-4xl w-full aspect-[3/4] md:aspect-auto md:h-[80vh] flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              {currentImage.mediaType === 'video' ? (
                <video
                  autoPlay
                  className="max-w-full max-h-full object-contain shadow-[0_0_50px_rgba(255,215,155,0.2)]"
                  controls
                  loop
                  muted
                  playsInline
                  src={currentImage.url}
                />
              ) : (
                <img 
                  src={currentImage.url}
                  alt={currentImage.title}
                  className="max-w-full max-h-full object-contain shadow-[0_0_50px_rgba(255,215,155,0.2)]"
                />
              )}
              
              <div className="absolute bottom-0 left-0 w-full bg-gradient-to-t from-black/85 via-black/65 to-transparent px-4 py-4 md:bottom-[-60px] md:bg-transparent md:px-2 md:py-0">
                <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                  <div className="flex flex-col">
                    <h3 className="font-headline text-2xl text-primary">{currentImage.title}</h3>
                    <p className="font-headline text-xs text-outline tracking-widest uppercase">
                      {currentImage.film} • Fotograma_{currentImage.frame}
                    </p>
                  </div>
                  <div className="flex gap-3 md:gap-4">
                    <button 
                      onClick={() => {
                        void handleShare();
                      }}
                      className="flex items-center gap-2 bg-primary/10 border border-primary/30 text-primary px-4 py-2 rounded-sm hover:bg-primary/20 transition-colors"
                    >
                      <Share2 className="w-4 h-4" />
                      <span className="font-headline text-[10px] uppercase tracking-widest">Enviar</span>
                    </button>
                    <button 
                      onClick={() => {
                        void handleDownload();
                      }}
                      className="flex items-center gap-2 bg-primary text-on-primary px-4 py-2 rounded-sm hover:bg-primary-fixed-dim transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      <span className="font-headline text-[10px] uppercase tracking-widest font-bold">{isNativeShell ? 'Abrir' : 'Descargar'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Notifications */}
      <AnimatePresence>
        {toast && (
          <motion.div 
            initial={{ y: 50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 50, opacity: 0 }}
            className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[110] flex items-center gap-3 px-6 py-3 bg-surface-container-highest border border-primary/20 rounded-sm shadow-2xl min-w-[280px]"
          >
            {toast.type === 'success' && <CheckCircle2 className="w-5 h-5 text-green-400" />}
            {toast.type === 'error' && <AlertCircle className="w-5 h-5 text-red-400" />}
            {toast.type === 'info' && <Copy className="w-5 h-5 text-primary" />}
            <span className="font-headline text-xs text-on-surface tracking-wide">{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Overlay "Focus" Watermark */}
      <div className="fixed top-1/2 left-0 w-full h-[1px] bg-primary/5 pointer-events-none z-0"></div>
      <div className="fixed top-0 left-1/2 w-[1px] h-full bg-primary/5 pointer-events-none z-0"></div>
      <div className="fixed inset-0 border-[40px] border-black/20 pointer-events-none z-40"></div>
    </div>
  );
}
