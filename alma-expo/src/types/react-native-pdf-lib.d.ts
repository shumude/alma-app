declare module 'react-native-pdf-lib' {
  export interface PDFInfo {
    numberOfPages: number;
    title?: string;
    author?: string;
    subject?: string;
    keywords?: string;
    creator?: string;
    producer?: string;
    creationDate?: string;
    modificationDate?: string;
  }

  export default class PDFLib {
    static getInfo(filePath: string): Promise<PDFInfo>;
    static getTextFromPages(filePath: string): Promise<string>;
  }
}
