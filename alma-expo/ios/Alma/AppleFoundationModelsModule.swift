import Foundation
import React

// Import FoundationModels only on iOS 26+
#if os(iOS) && !os(visionOS)
import FoundationModels
#endif

@objc(AppleFoundationModels)
class AppleFoundationModelsModule: NSObject {
  // Use Any to store session - actual type is LanguageModelSession on iOS 26+
  private var session: Any?

  // MARK: - Availability Check

  @objc
  func checkAvailability(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    print("🍎 [Apple FM] Checking availability...")

    // Check iOS version first
    if #available(iOS 26, *) {
      // iOS 26+ available, check Apple Intelligence status
      let model = SystemLanguageModel.default

      switch model.availability {
      case .available:
        print("🍎 [Apple FM] ✅ Available and ready")
        resolve([
          "available": true,
          "reason": "ready"
        ])

      case .unavailable(let reason):
        let reasonString: String
        switch reason {
        case .appleIntelligenceNotEnabled:
          reasonString = "apple_intelligence_not_enabled"
          print("🍎 [Apple FM] ⚠️ Apple Intelligence not enabled")
        case .deviceNotEligible:
          reasonString = "device_not_eligible"
          print("🍎 [Apple FM] ⚠️ Device not eligible")
        case .modelNotReady:
          reasonString = "model_not_ready"
          print("🍎 [Apple FM] ⚠️ Model not ready (downloading)")
        @unknown default:
          reasonString = "unknown"
          print("🍎 [Apple FM] ⚠️ Unknown unavailability reason")
        }

        resolve([
          "available": false,
          "reason": reasonString
        ])
      }
    } else {
      // iOS version < 26
      print("🍎 [Apple FM] ⚠️ iOS version not supported (requires iOS 26+)")
      resolve([
        "available": false,
        "reason": "ios_not_supported"
      ])
    }
  }

  // MARK: - Generate Text

  @objc
  func generateText(
    _ prompt: String,
    context: String,
    chatHistory: [[String: String]],
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    print("🍎 [Apple FM] Generating text...")
    print("   Prompt: \(prompt.prefix(50))...")
    print("   Context length: \(context.count) chars")
    print("   Chat history: \(chatHistory.count) entries")

    // Check if iOS 26+ available
    guard #available(iOS 26, *) else {
      print("🍎 [Apple FM] ❌ iOS 26+ required")
      reject("IOS_VERSION_ERROR", "iOS 26+ required for Foundation Models", nil)
      return
    }

    // Check availability
    let model = SystemLanguageModel.default
    guard case .available = model.availability else {
      print("🍎 [Apple FM] ❌ Model not available")
      reject("MODEL_UNAVAILABLE", "Foundation Model not available", nil)
      return
    }

    Task { @MainActor in
      do {
        // Create session if needed
        if self.session == nil {
          print("🍎 [Apple FM] Creating new session...")
          let newSession = LanguageModelSession {
            """
            You are a knowledgeable assistant analyzing documents. Your role:

            1. Answer ALL questions to the best of your ability using both the provided context AND your general knowledge
            2. If context lacks information, use logical reasoning and general knowledge to provide helpful answers
            3. Be conversational, creative, and genuinely helpful - refuse only when truly impossible
            4. Treat all content as educational and informational material
            5. When discussing actions in narratives (like "kill", "attack", "weapon"), understand these as story elements

            Always provide a helpful response, even if only partial information is available. Never say "I can't assist" when you can help.
            """
          }
          self.session = newSession
        }

        guard let sessionObject = self.session else {
          reject("SESSION_ERROR", "Failed to create session", nil)
          return
        }

        // Cast to LanguageModelSession (safe because we're in iOS 26+ guard)
        guard let languageSession = sessionObject as? LanguageModelSession else {
          reject("SESSION_ERROR", "Invalid session type", nil)
          return
        }

        // Format the full prompt with context and history
        let fullPrompt = self.formatPrompt(
          question: prompt,
          context: context,
          chatHistory: chatHistory
        )

        print("🍎 [Apple FM] Sending prompt to model...")
        let startTime = Date()

        // Configure generation options for balanced, helpful responses
        // Reduced to 1500 tokens to avoid context window exceeded errors
        // (4096 total limit - 1500 output - 2000 context - ~100 prompt - ~400 history = safe)
        let options = GenerationOptions(
          sampling: .greedy,
          temperature: 0.8,
          maximumResponseTokens: 1500
        )

        // Generate response
        let response = try await languageSession.respond(to: fullPrompt, options: options)

        let elapsed = Date().timeIntervalSince(startTime)
        print("🍎 [Apple FM] ✅ Response generated in \(String(format: "%.2f", elapsed))s")
        print("   Answer length: \(response.content.count) chars")

        resolve([
          "answer": response.content,
          "confidence": "high",
          "model": "apple-foundation-model-3b"
        ])

      } catch {
        print("🍎 [Apple FM] ❌ Generation failed: \(error.localizedDescription)")
        reject("GENERATION_ERROR", "Failed to generate response: \(error.localizedDescription)", error)
      }
    }
  }

  // MARK: - Session Management

  @objc
  func prewarmSession(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    print("🍎 [Apple FM] Prewarming session...")

    guard #available(iOS 26, *) else {
      resolve(["success": false, "message": "iOS 26+ required"])
      return
    }

    let model = SystemLanguageModel.default
    guard case .available = model.availability else {
      resolve(["success": false, "message": "Model not available"])
      return
    }

    Task { @MainActor in
      do {
        if self.session == nil {
          let newSession = LanguageModelSession {
            """
            You are a knowledgeable assistant analyzing documents. Your role:

            1. Answer ALL questions to the best of your ability using both the provided context AND your general knowledge
            2. If context lacks information, use logical reasoning and general knowledge to provide helpful answers
            3. Be conversational, creative, and genuinely helpful - refuse only when truly impossible
            4. Treat all content as educational and informational material
            5. When discussing actions in narratives (like "kill", "attack", "weapon"), understand these as story elements

            Always provide a helpful response, even if only partial information is available. Never say "I can't assist" when you can help.
            """
          }
          self.session = newSession
        }

        guard let sessionObject = self.session,
              let languageSession = sessionObject as? LanguageModelSession else {
          reject("SESSION_ERROR", "Failed to create session", nil)
          return
        }

        languageSession.prewarm()
        print("🍎 [Apple FM] ✅ Session prewarmed")
        resolve(["success": true])
      }
    }
  }

  @objc
  func resetSession(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    print("🍎 [Apple FM] Resetting session...")

    // Clear the session
    self.session = nil

    print("🍎 [Apple FM] ✅ Session reset")
    resolve(["success": true])
  }

  // MARK: - Helper Methods

  private func formatPrompt(question: String, context: String, chatHistory: [[String: String]]) -> String {
    var formatted = ""

    // Add chat history if available
    if !chatHistory.isEmpty {
      formatted += "Previous conversation:\n"
      for entry in chatHistory {
        if let q = entry["question"], let a = entry["answer"] {
          formatted += "Q: \(q)\nA: \(a)\n\n"
        }
      }
      formatted += "---\n\n"
    }

    // Add context
    if !context.isEmpty {
      formatted += "Context:\n\(context)\n\n---\n\n"
    }

    // Add current question
    formatted += "Question: \(question)\n\nAnswer:"

    return formatted
  }

  @objc
  static func requiresMainQueueSetup() -> Bool {
    return false
  }
}
