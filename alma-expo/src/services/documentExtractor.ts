import { File } from 'expo-file-system';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { NativeModules } from 'react-native';

const PDFTextModule = NativeModules.PDFTextModule;

/**
 * Document text extraction service
 * Extracts text from PDF, TXT, DOCX, and PPTX files
 * - PDF: Uses native PDFKit module
 * - DOCX: Uses mammoth for Word document parsing
 * - PPTX: Uses office-text-extractor for PowerPoint parsing
 * - TXT: Direct text reading
 */

export interface DocumentExtractionResult {
  success: boolean;
  text: string;
  error?: string;
  fileType?: 'pdf' | 'txt' | 'docx' | 'pptx';
}

/**
 * Extract text from a TXT file
 */
async function extractFromTxt(fileUri: string): Promise<DocumentExtractionResult> {
  try {
    const file = new File(fileUri);
    const content = await file.text();
    
    if (!content || content.trim().length === 0) {
      return {
        success: false,
        text: '',
        error: 'Text file is empty',
        fileType: 'txt',
      };
    }

    return {
      success: true,
      text: content,
      fileType: 'txt',
    };
  } catch (error) {
    console.error('Failed to extract text from TXT:', error);
    return {
      success: false,
      text: '',
      error: 'Failed to read text file',
      fileType: 'txt',
    };
  }
}

/**
 * Extract text from a PDF file using native PDFKit module
 */
async function extractFromPdf(fileUri: string): Promise<DocumentExtractionResult> {
  console.log('📄 [PDF Extractor] Starting PDF extraction');
  console.log('📄 [PDF Extractor] File URI:', fileUri);
  console.log('📄 [PDF Extractor] PDFTextModule available:', !!PDFTextModule);
  console.log('📄 [PDF Extractor] PDFTextModule:', PDFTextModule);

  try {
    if (!PDFTextModule) {
      console.error('📄 [PDF Extractor] PDFTextModule is not available');
      return {
        success: false,
        text: '',
        error: 'PDF module not available. Please rebuild the app.',
        fileType: 'pdf',
      };
    }

    console.log('📄 [PDF Extractor] Calling PDFTextModule.extractText...');
    
    let text: string;
    try {
      text = await PDFTextModule.extractText(fileUri);
    } catch (nativeError: any) {
      console.error('📄 [PDF Extractor] Native module error:', nativeError);
      return {
        success: false,
        text: '',
        error: `PDF extraction failed: ${nativeError.message || 'Native module error'}`,
        fileType: 'pdf',
      };
    }
    
    console.log('📄 [PDF Extractor] Raw extraction result type:', typeof text);
    console.log('📄 [PDF Extractor] Raw extraction result length:', text?.length || 0);
    console.log('📄 [PDF Extractor] Raw extraction result preview:', text?.substring(0, 200));

    const extractedText = (text || '').trim();
    console.log('📄 [PDF Extractor] Trimmed text length:', extractedText.length);

    if (!extractedText || extractedText.length === 0) {
      console.warn('📄 [PDF Extractor] No text extracted from PDF');
      return {
        success: false,
        text: '',
        error: 'No text found in PDF. This PDF may contain only images or be scanned.',
        fileType: 'pdf',
      };
    }

    console.log('📄 [PDF Extractor] Successfully extracted', extractedText.length, 'characters');
    return {
      success: true,
      text: extractedText,
      fileType: 'pdf',
    };
  } catch (error) {
    console.error('📄 [PDF Extractor] Failed to extract text from PDF:', error);
    console.error('📄 [PDF Extractor] Error details:', {
      name: error instanceof Error ? error.name : 'Unknown',
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
    return {
      success: false,
      text: '',
      error: `Failed to read PDF file: ${error instanceof Error ? error.message : 'Unknown error'}`,
      fileType: 'pdf',
    };
  }
}

/**
 * Extract text from a DOCX file using mammoth
 * Properly parses Word documents and preserves formatting
 */
async function extractFromDocx(fileUri: string): Promise<DocumentExtractionResult> {
  try {
    const file = new File(fileUri);
    const arrayBuffer = await file.arrayBuffer();

    // Use mammoth to extract text from DOCX
    const result = await mammoth.extractRawText({ arrayBuffer });

    const extractedText = result.value.trim();

    if (!extractedText || extractedText.length === 0) {
      return {
        success: false,
        text: '',
        error: 'No text found in DOCX file. The document may be empty.',
        fileType: 'docx',
      };
    }

    // Log any warnings from mammoth
    if (result.messages.length > 0) {
      console.log('DOCX extraction warnings:', result.messages);
    }

    return {
      success: true,
      text: extractedText,
      fileType: 'docx',
    };
  } catch (error) {
    console.error('Failed to extract text from DOCX:', error);
    return {
      success: false,
      text: '',
      error: `Failed to read DOCX file: ${error instanceof Error ? error.message : 'Unknown error'}`,
      fileType: 'docx',
    };
  }
}

/**
 * Extract text from a PPTX file using JSZip
 * PPTX files are ZIP archives containing XML files with slide content
 */
async function extractFromPptx(fileUri: string): Promise<DocumentExtractionResult> {
  try {
    const file = new File(fileUri);
    const arrayBuffer = await file.arrayBuffer();

    // Load the PPTX file as a ZIP archive
    const zip = await JSZip.loadAsync(arrayBuffer);

    let allText = '';

    // PPTX files store slides in ppt/slides/slideN.xml
    // We need to extract text from all slide files
    const slideFiles = Object.keys(zip.files)
      .filter((fileName) => fileName.startsWith('ppt/slides/slide') && fileName.endsWith('.xml'))
      .sort(); // Sort to maintain slide order

    for (const slideFile of slideFiles) {
      const slideContent = await zip.files[slideFile].async('text');

      // Extract text between <a:t> tags (where slide text is stored)
      // Use a simple regex to extract text nodes
      const textMatches = slideContent.matchAll(/<a:t[^>]*>(.*?)<\/a:t>/g);

      let slideText = '';
      for (const match of textMatches) {
        if (match[1]) {
          // Check if the match contains XML tags (like table markup)
          // Skip text that looks like XML tags or table structure
          const rawText = match[1];

          // Skip if it contains XML-like content
          if (rawText.includes('<a:') || rawText.includes('</a:') || rawText.includes('{')) {
            continue;
          }

          // Decode XML entities
          const decodedText = rawText
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .trim();

          // Only add non-empty text
          if (decodedText.length > 0) {
            slideText += decodedText + ' ';
          }
        }
      }

      // Add slide text with double newline between slides
      if (slideText.trim().length > 0) {
        allText += slideText.trim() + '\n\n';
      }
    }

    const extractedText = allText.trim();

    if (!extractedText || extractedText.length === 0) {
      return {
        success: false,
        text: '',
        error: 'No text found in PPTX file. The presentation may be empty or contain only images.',
        fileType: 'pptx',
      };
    }

    return {
      success: true,
      text: extractedText,
      fileType: 'pptx',
    };
  } catch (error) {
    console.error('Failed to extract text from PPTX:', error);
    return {
      success: false,
      text: '',
      error: `Failed to read PPTX file: ${error instanceof Error ? error.message : 'Unknown error'}`,
      fileType: 'pptx',
    };
  }
}

/**
 * Main extraction function - detects file type and extracts text
 */
export async function extractTextFromDocument(
  fileUri: string,
  mimeType?: string,
  fileName?: string
): Promise<DocumentExtractionResult> {
  console.log('📄 [Document Extractor] Starting extraction');
  console.log('📄 [Document Extractor] File URI:', fileUri);
  console.log('📄 [Document Extractor] MIME type:', mimeType);
  console.log('📄 [Document Extractor] File name:', fileName);

  // Determine file type from mime type or file extension
  let fileType: 'pdf' | 'txt' | 'docx' | 'pptx' | undefined;

  if (mimeType) {
    if (mimeType === 'application/pdf') {
      fileType = 'pdf';
    } else if (mimeType === 'text/plain') {
      fileType = 'txt';
    } else if (
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      mimeType === 'application/msword'
    ) {
      fileType = 'docx';
    } else if (
      mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ) {
      fileType = 'pptx';
    }
  }

  // Fallback to file extension
  if (!fileType && fileName) {
    const extension = fileName.toLowerCase().split('.').pop();
    console.log('📄 [Document Extractor] File extension:', extension);
    if (extension === 'pdf') {
      fileType = 'pdf';
    } else if (extension === 'txt') {
      fileType = 'txt';
    } else if (extension === 'docx' || extension === 'doc') {
      fileType = 'docx';
    } else if (extension === 'pptx') {
      fileType = 'pptx';
    }
  }

  console.log('📄 [Document Extractor] Detected file type:', fileType);

  if (!fileType) {
    console.error('📄 [Document Extractor] Unsupported file type');
    return {
      success: false,
      text: '',
      error: 'Unsupported file type. Please use PDF, TXT, DOCX, or PPTX files.',
    };
  }

  // Extract based on file type
  console.log('📄 [Document Extractor] Routing to', fileType, 'extractor');
  switch (fileType) {
    case 'txt':
      return extractFromTxt(fileUri);
    case 'pdf':
      return extractFromPdf(fileUri);
    case 'docx':
      return extractFromDocx(fileUri);
    case 'pptx':
      return extractFromPptx(fileUri);
    default:
      return {
        success: false,
        text: '',
        error: 'Unsupported file type',
      };
  }
}

export const documentExtractor = {
  extractTextFromDocument,
};
