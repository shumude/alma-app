import * as ImageManipulator from 'expo-image-manipulator';

export interface CompressedImageResult {
  uri: string;
  width: number;
  height: number;
  base64?: string;
}

/**
 * Compresses an image to reduce file size while maintaining quality
 * Max dimension: 1024px, JPEG quality: 85%
 */
export async function compressImage(
  imageUri: string,
  includeBase64 = false
): Promise<CompressedImageResult> {
  try {
    // Get image dimensions first
    const result = await ImageManipulator.manipulateAsync(imageUri, [], {
      compress: 0.85,
      format: ImageManipulator.SaveFormat.JPEG,
    });

    // Calculate new dimensions (max 1024px)
    const maxDimension = 1024;
    let width = result.width;
    let height = result.height;

    if (width > maxDimension || height > maxDimension) {
      const ratio = width > height ? width / maxDimension : height / maxDimension;
      width = Math.round(width / ratio);
      height = Math.round(height / ratio);
    }

    // Compress with new dimensions
    const compressedResult = await ImageManipulator.manipulateAsync(
      imageUri,
      [{ resize: { width, height } }],
      {
        compress: 0.85,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: includeBase64,
      }
    );

    return {
      uri: compressedResult.uri,
      width: compressedResult.width,
      height: compressedResult.height,
      base64: compressedResult.base64,
    };
  } catch (error) {
    console.error('Error compressing image:', error);
    throw new Error(`Failed to compress image: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Converts an image URI to base64 string
 */
export async function imageToBase64(imageUri: string): Promise<string> {
  try {
    const compressed = await compressImage(imageUri, true);
    if (!compressed.base64) {
      throw new Error('Failed to generate base64 from image');
    }
    return compressed.base64;
  } catch (error) {
    console.error('Error converting image to base64:', error);
    throw error;
  }
}

/**
 * Converts multiple image URIs to base64 strings
 */
export async function imagesToBase64(imageUris: string[]): Promise<string[]> {
  try {
    const base64Array = await Promise.all(imageUris.map((uri) => imageToBase64(uri)));
    return base64Array;
  } catch (error) {
    console.error('Error converting images to base64:', error);
    throw error;
  }
}
