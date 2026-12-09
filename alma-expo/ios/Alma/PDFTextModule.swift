import Foundation
import PDFKit
import React

@objc(PDFTextModule)
class PDFTextModule: NSObject {

  @objc
  func extractText(_ uri: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    print("📄 [PDFTextModule Swift] Received URI: \(uri)")

    // Try multiple URL parsing strategies
    var url: URL?

    // Strategy 1: Direct URL parsing
    if let directURL = URL(string: uri) {
      print("📄 [PDFTextModule Swift] Direct URL parsing succeeded")
      url = directURL
    }
    // Strategy 2: File path (for file:// URIs)
    else if uri.hasPrefix("file://") {
      let path = uri.replacingOccurrences(of: "file://", with: "")
      print("📄 [PDFTextModule Swift] Trying file path: \(path)")
      url = URL(fileURLWithPath: path)
    }
    // Strategy 3: Treat as local file path
    else {
      print("📄 [PDFTextModule Swift] Treating as file path")
      url = URL(fileURLWithPath: uri)
    }

    guard let finalURL = url else {
      print("📄 [PDFTextModule Swift] ❌ Failed to create URL from: \(uri)")
      reject("INVALID_URL", "Failed to create URL from: \(uri)", nil)
      return
    }

    print("📄 [PDFTextModule Swift] Final URL: \(finalURL)")
    print("📄 [PDFTextModule Swift] Is file URL: \(finalURL.isFileURL)")
    print("📄 [PDFTextModule Swift] Path: \(finalURL.path)")

    // Check if file exists
    let fileManager = FileManager.default
    if fileManager.fileExists(atPath: finalURL.path) {
      print("📄 [PDFTextModule Swift] ✅ File exists at path")
    } else {
      print("📄 [PDFTextModule Swift] ❌ File does not exist at path: \(finalURL.path)")
      reject("FILE_NOT_FOUND", "File does not exist at path: \(finalURL.path)", nil)
      return
    }

    guard let doc = PDFDocument(url: finalURL) else {
      print("📄 [PDFTextModule Swift] ❌ Failed to create PDFDocument from URL")
      reject("PDF_PARSE_ERROR", "Failed to parse PDF document", nil)
      return
    }

    print("📄 [PDFTextModule Swift] ✅ PDFDocument created successfully")
    print("📄 [PDFTextModule Swift] Page count: \(doc.pageCount)")

    let extractedText = doc.string ?? ""
    print("📄 [PDFTextModule Swift] Extracted text length: \(extractedText.count)")
    print("📄 [PDFTextModule Swift] First 100 chars: \(String(extractedText.prefix(100)))")

    resolve(extractedText)
  }

  @objc
  func extractPages(_ uri: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    print("📄 [PDFTextModule Swift] extractPages called with URI: \(uri)")

    var url: URL?
    if let directURL = URL(string: uri) {
      url = directURL
    } else if uri.hasPrefix("file://") {
      url = URL(fileURLWithPath: uri.replacingOccurrences(of: "file://", with: ""))
    } else {
      url = URL(fileURLWithPath: uri)
    }

    guard let finalURL = url else {
      reject("INVALID_URL", "Failed to create URL", nil)
      return
    }

    guard let doc = PDFDocument(url: finalURL) else {
      reject("PDF_PARSE_ERROR", "Failed to parse PDF document", nil)
      return
    }

    let pages = (0..<doc.pageCount).compactMap { doc.page(at: $0)?.string ?? "" }
    print("📄 [PDFTextModule Swift] Extracted \(pages.count) pages")
    resolve(pages)
  }

  @objc
  static func requiresMainQueueSetup() -> Bool {
    return false
  }
}
