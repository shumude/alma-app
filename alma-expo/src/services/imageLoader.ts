import { contentStorage } from './contentStorage';
import { imageToBase64 } from './imageCompressor';
import { ContentId } from '../types';

export interface ImageData {
  contentId: ContentId;
  base64: string;
  mimeType: string;
}

/**
 * Cache for loaded images to avoid redundant file I/O
 */
const imageCache = new Map<string, ImageData>();

/**
 * Load a single photo and convert to base64
 */
export async function loadPhotoAsBase64(contentId: ContentId): Promise<ImageData> {
  // Check cache first
  const cached = imageCache.get(contentId);
  if (cached) {
    return cached;
  }

  try {
    // Try to get file from local content storage first
    let fileData = await contentStorage.getContentInfo(contentId);

    // If not found locally, try to download from cloud
    if (!fileData) {
      console.log(`📥 Photo not found locally, downloading from cloud: ${contentId}`);
      const { storageService } = await import('./storage');

      try {
        // Download photo from cloud (similar to downloadAudioById)
        const localPath = await storageService.downloadPhotoById(contentId);

        // Get the file info after download
        fileData = await contentStorage.getContentInfo(contentId);

        if (!fileData) {
          throw new Error(`Photo not found after download: ${contentId}`);
        }
      } catch (downloadError) {
        // Provide more context about why photo download might fail
        const errorMessage = downloadError instanceof Error ? downloadError.message : String(downloadError);
        console.error(`Failed to download photo from cloud: ${contentId}`, downloadError);
        console.log(`💡 Tip: Try syncing this source to cloud to upload missing photos`);
        throw new Error(`Photo not found: ${contentId}`);
      }
    }

    // Convert to base64
    const base64 = await imageToBase64(fileData.path);

    const imageData: ImageData = {
      contentId,
      base64,
      mimeType: fileData.mimeType || 'image/jpeg',
    };

    // Cache the result
    imageCache.set(contentId, imageData);

    return imageData;
  } catch (error) {
    console.error(`Error loading photo ${contentId}:`, error);
    throw error;
  }
}

/**
 * Load multiple photos and convert to base64
 */
export async function loadPhotosAsBase64(contentIds: ContentId[]): Promise<ImageData[]> {
  try {
    const imageDataArray = await Promise.all(
      contentIds.map((id) => loadPhotoAsBase64(id))
    );
    return imageDataArray;
  } catch (error) {
    console.error('Error loading photos:', error);
    throw error;
  }
}

/**
 * Clear the image cache (useful when storage changes)
 */
export function clearImageCache(): void {
  imageCache.clear();
}

/**
 * Clear a specific image from cache
 */
export function clearImageFromCache(contentId: ContentId): void {
  imageCache.delete(contentId);
}
