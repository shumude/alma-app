/**
 * Clean Credit System - Server-Driven Flow
 *
 * NO cost calculations on client
 * Server returns credits_used in response
 * Client just deducts what server says
 */

import React, { useState } from 'react';
import { View, Text, Button, Alert } from 'react-native';
import { useCredits } from '../contexts/CreditContext';

export function AskQuestionExample() {
  const { usage, checkCredits, deductCredits } = useCredits();
  const [loading, setLoading] = useState(false);

  const handleAskQuestion = async () => {
    // Step 1: Check if user has ANY credits (just a basic check)
    const check = checkCredits(1); // Check for at least 1 credit

    if (!check.allowed) {
      Alert.alert(
        'Out of Credits',
        `You have ${check.remaining} credits. Watch an ad to get more!`
      );
      return;
    }

    setLoading(true);

    try {
      // Step 2: Make API call (no cost knowledge on client)
      const response = await fetch('https://YOUR_PROJECT.supabase.co/functions/v1/qa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer YOUR_ANON_KEY`,
        },
        body: JSON.stringify({
          question: 'What is this about?',
          source_id: 'source-uuid',
        }),
      });

      const data = await response.json();

      // Step 3: Server tells us how many credits were used
      const creditsUsed = data.credits_used; // e.g., 1

      if (!creditsUsed || creditsUsed === 0) {
        console.warn('Server did not return credits_used');
        return;
      }

      // Step 4: Deduct credits (server already calculated the amount)
      const success = await deductCredits(creditsUsed, 'text_ask');

      if (!success) {
        Alert.alert(
          'Error',
          'Failed to deduct credits. Please contact support.'
        );
        return;
      }

      // Step 5: Show result to user
      Alert.alert('Answer', data.answer);

      console.log(`Used ${creditsUsed} credits. Balance: ${usage!.creditsBalance - creditsUsed}`);
    } catch (error) {
      console.error('Error:', error);
      Alert.alert('Error', 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ padding: 16 }}>
      <Text>Credits: {usage?.creditsBalance || 0}</Text>
      <Button
        title={loading ? 'Processing...' : 'Ask Question'}
        onPress={handleAskQuestion}
        disabled={loading}
      />
    </View>
  );
}

/**
 * What the server response should look like:
 *
 * {
 *   "answer": "The document discusses...",
 *   "citations": [...],
 *   "credits_used": 1,  // ← Server calculated this from actual API cost
 *   // NO cost_dollars or usage.cost exposed to client!
 * }
 */
