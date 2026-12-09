import { v4 as uuidv4 } from 'uuid';
import { Source } from '../types';
import { authService } from './auth';
import { localStorageService } from './localStorage';
import { supabase } from '../config/supabase';
import { storageSettings } from './storageSettings';
import { syncQueue } from './syncQueue';

const DEMO_TEXT = `How to Learn Effectively with Alma

Welcome to Alma! This is a demo source to help you understand how our learning platform works.

## The Learning Process

Alma transforms your study materials into interactive learning experiences. Here's how:

### 1. Capture Content
Upload lectures, PDFs, articles, or paste text. Alma accepts various formats to fit your needs.

### 2. Transcribe Audio
If you upload audio or video, Alma automatically transcribes it into text so you can search and reference it easily.

### 3. Generate Notes
Alma can create structured notes from your content, highlighting key concepts and organizing information.

### 4. Create Podcasts
Turn your materials into audio podcasts. Perfect for learning on the go during commutes or workouts.

### 5. Practice & Quiz
Test your knowledge with auto-generated flashcards and quizzes based on your content.

## Tips for Success

- **Be Consistent**: Regular practice beats cramming
- **Use Multiple Formats**: Read notes, listen to podcasts, and take quizzes
- **Ask Questions**: Use the Ask feature to clarify concepts
- **Organize with Groups**: Tag sources to keep materials organized

Ready to start? Tap the + button or visit the Capture tab to add your first real source!`;

export const demoSourceService = {
  /**
   * Get the demo text content
   */
  getDemoText(): string {
    return DEMO_TEXT;
  },

  /**
   * Creates a demo text source for first-time users
   * Returns the created source ID
   */
  async createDemoSource(): Promise<string | null> {
    try {
      const userId = authService.getCurrentUserId();
      if (!userId) {
        console.error('No user ID found when creating demo source');
        return null;
      }

      const sourceId = uuidv4();

      // Store the demo text content locally
      const contentResult = await localStorageService.storeTextContent(DEMO_TEXT);

      // Upload to cloud if not in local-only mode
      await storageSettings.loadSettings();
      if (!storageSettings.isLocalOnly()) {
        try {
          const sourcePath = `${userId}/sources/${sourceId}.txt`;

          const { error: uploadError } = await supabase.storage
            .from('alma-uploads')
            .upload(sourcePath, DEMO_TEXT, {
              contentType: 'text/plain',
              upsert: true,
            });

          if (uploadError) {
            console.warn('Failed to upload demo source to cloud:', uploadError);
            // Continue anyway - local copy exists
          }
        } catch (uploadErr) {
          console.warn('Error uploading demo source:', uploadErr);
          // Continue anyway - local copy exists
        }
      }

      // Create the source object
      const newSource: Partial<Source> = {
        id: sourceId,
        user_id: userId,
        title: 'Welcome to Alma - Quick Guide',
        type: 'text',
        content_id: contentResult.contentId,
        is_ephemeral: false,
        created_at: new Date().toISOString(),
        last_opened_at: new Date().toISOString(),
        content_size: contentResult.size,
        sync_status: 'pending',
        retry_count: 0,
      };

      // Save source metadata to local database
      await localStorageService.saveSourceMetadata(newSource as Source);

      // Queue for sync
      await syncQueue.addToQueue(newSource as Source, 5);

      console.log('✅ Created demo source:', sourceId);
      return sourceId;
    } catch (error) {
      console.error('Error creating demo source:', error);
      return null;
    }
  },
};
