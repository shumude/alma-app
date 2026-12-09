import Foundation
import WhisperKit
import React
import AVFoundation

@objc(WhisperModule)
class WhisperModule: RCTEventEmitter {
  private var whisperKit: WhisperKit?
  private var isInitializing = false
  private var lastProgressEmission: Date = Date()
  private var totalWindows: Double = 1.0

  @objc
  func loadModel(
    _ modelPath: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    print("🎙️ [WhisperModule] Loading model from path: \(modelPath)")

    if isInitializing {
      reject("ALREADY_INITIALIZING", "WhisperKit is already initializing", nil)
      return
    }

    isInitializing = true

    Task { @MainActor in
      do {
        print("🎙️ [WhisperModule] Initializing WhisperKit")

        // Create WhisperKit instance with the model
        let whisperKit = try await WhisperKit(modelFolder: modelPath)
        self.whisperKit = whisperKit

        print("🎙️ [WhisperModule] ✅ Model loaded successfully")
        self.isInitializing = false

        resolve([
          "success": true,
          "message": "Model loaded successfully"
        ])
      } catch {
        print("🎙️ [WhisperModule] ❌ Failed to load model: \(error.localizedDescription)")
        self.isInitializing = false
        reject("MODEL_LOAD_ERROR", "Failed to load WhisperKit model: \(error.localizedDescription)", error)
      }
    }
  }

  @objc
  func transcribe(
    _ audioPath: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    print("🎙️ [WhisperModule] Starting transcription for: \(audioPath)")

    guard let whisperKit = whisperKit else {
      print("🎙️ [WhisperModule] ❌ WhisperKit not initialized - call loadModel first")
      reject("NOT_INITIALIZED", "WhisperKit not initialized. Call loadModel() first.", nil)
      return
    }

    // Convert file:// URI to file path if needed
    var filePath = audioPath
    if audioPath.hasPrefix("file://") {
      filePath = audioPath.replacingOccurrences(of: "file://", with: "")
    } else if audioPath.hasPrefix("local://") {
      filePath = audioPath.replacingOccurrences(of: "local://", with: "")
    }

    print("🎙️ [WhisperModule] Resolved file path: \(filePath)")

    // Check if file exists
    let fileManager = FileManager.default
    if !fileManager.fileExists(atPath: filePath) {
      print("🎙️ [WhisperModule] ❌ File not found: \(filePath)")
      reject("FILE_NOT_FOUND", "Audio file not found: \(filePath)", nil)
      return
    }

    Task { @MainActor in
      do {
        print("🎙️ [WhisperModule] Transcribing audio...")

        self.lastProgressEmission = Date()

        let audioURL = URL(fileURLWithPath: filePath)

        // Calculate audio duration and total windows (Whisper uses ~30 second windows)
        let audioDuration = try await self.getAudioDuration(url: audioURL)
        self.totalWindows = ceil(audioDuration / 30.0)
        print("🎙️ [WhisperModule] Audio duration: \(audioDuration)s, Total windows: \(self.totalWindows)")

        // Transcribe with progress callback
        let transcriptionResult = try await whisperKit.transcribe(
          audioPath: audioURL.path,
          callback: { [weak self] progress in
            guard let self = self else { return true }

            // Throttle progress emissions to max once every 0.5 seconds
            let now = Date()
            if now.timeIntervalSince(self.lastProgressEmission) >= 0.5 {
              self.lastProgressEmission = now

              // Calculate progress percentage from windowId
              let currentWindow = Double(progress.windowId + 1)
              let progressPercentage = min(currentWindow / self.totalWindows, 1.0)

              print("🎙️ [WhisperModule] Window \(progress.windowId + 1)/\(Int(self.totalWindows)) - Progress: \(Int(progressPercentage * 100))%")

              self.sendEvent(
                withName: "onTranscriptionProgress",
                body: [
                  "progress": progressPercentage,
                  "message": "Processing audio...",
                  "currentWindow": progress.windowId + 1,
                  "totalWindows": Int(self.totalWindows)
                ]
              )
            }
            return true
          }
        )

        guard let result = transcriptionResult.first else {
          print("🎙️ [WhisperModule] ❌ No transcription result")
          reject("TRANSCRIPTION_ERROR", "No transcription result", nil)
          return
        }

        let transcript = result.text
        print("🎙️ [WhisperModule] ✅ Transcription complete: \(transcript.prefix(100))...")

        // Emit final progress (100%)
        self.sendEvent(
          withName: "onTranscriptionProgress",
          body: [
            "progress": 1.0,
            "message": "Transcription complete"
          ]
        )

        resolve([
          "success": true,
          "text": transcript,
          "language": result.language
        ])
      } catch {
        print("🎙️ [WhisperModule] ❌ Transcription failed: \(error.localizedDescription)")
        reject("TRANSCRIPTION_ERROR", "Transcription failed: \(error.localizedDescription)", error)
      }
    }
  }

  @objc
  func isModelLoaded(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    let isLoaded = whisperKit != nil && !isInitializing
    resolve(["isLoaded": isLoaded])
  }

  @objc
  func releaseModel(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    print("🎙️ [WhisperModule] Releasing model")
    whisperKit = nil
    resolve(["success": true])
  }

  @objc
  override static func requiresMainQueueSetup() -> Bool {
    return false
  }

  @objc
  override func supportedEvents() -> [String]! {
    return ["onTranscriptionProgress"]
  }

  // Helper: Get audio file duration in seconds
  private func getAudioDuration(url: URL) async throws -> Double {
    let asset = AVURLAsset(url: url)
    let duration = try await asset.load(.duration)
    let durationSeconds = CMTimeGetSeconds(duration)
    return durationSeconds
  }
}
