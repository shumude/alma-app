import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3'
import { getVerifiedUserId } from '../_shared/auth.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  // Identify the user from a verified session JWT (never from an unverified token payload)
  const userId = await getVerifiedUserId(req)
  if (!userId) {
    return new Response(
      JSON.stringify({ error: 'Unauthorized' }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 401,
      }
    )
  }

  try {
    // Create admin client for deletion (with service role)
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    console.log('Starting account deletion')

    // Step 1: Delete user's storage files
    try {
      const { data: buckets, error: bucketsError } = await supabaseAdmin.storage.listBuckets()
      
      if (!bucketsError && buckets) {
        for (const bucket of buckets) {
          // List all files for this user
          const { data: files, error: filesError } = await supabaseAdmin.storage
            .from(bucket.name)
            .list(userId)

          if (!filesError && files && files.length > 0) {
            // Delete all files
            const filePaths = files.map((file: any) => `${userId}/${file.name}`)
            await supabaseAdmin.storage.from(bucket.name).remove(filePaths)
            console.log(`Deleted ${files.length} files from bucket ${bucket.name}`)
          }
        }
      }
    } catch (storageError) {
      console.error('Error deleting storage files:', storageError)
      // Continue with deletion even if storage cleanup fails
    }

    // Step 2: Delete user data from all tables
    // The database has foreign key constraints with ON DELETE CASCADE
    // So deleting from auth.users will cascade to all related tables
    
    // But we'll explicitly delete from some tables to ensure cleanup
    try {
      // Delete from user_usage_tracking
      await supabaseAdmin
        .from('user_usage_tracking')
        .delete()
        .eq('user_id', userId)

      // Delete from groups
      await supabaseAdmin
        .from('groups')
        .delete()
        .eq('user_id', userId)

      // Delete from podcasts
      await supabaseAdmin
        .from('podcasts')
        .delete()
        .eq('user_id', userId)

      // Delete from qa
      await supabaseAdmin
        .from('qa')
        .delete()
        .eq('user_id', userId)

      // Delete from user_progress
      await supabaseAdmin
        .from('user_progress')
        .delete()
        .eq('user_id', userId)

      // Delete from events
      await supabaseAdmin
        .from('events')
        .delete()
        .eq('user_id', userId)

      // Delete from usage_events
      await supabaseAdmin
        .from('usage_events')
        .delete()
        .eq('user_id', userId)

      // Delete from sources (this should cascade to QA and other related tables)
      await supabaseAdmin
        .from('sources')
        .delete()
        .eq('user_id', userId)

      console.log('Deleted user data from all tables')
    } catch (dbError: any) {
      console.error('Error deleting database records:', dbError)
      throw new Error(`Failed to delete user data: ${dbError.message}`)
    }

    // Step 3: Delete the user account from auth
    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId)

    if (deleteError) {
      throw new Error(`Failed to delete user account: ${deleteError.message}`)
    }

    console.log('Successfully deleted account')

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Account successfully deleted',
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    )
  } catch (error: any) {
    console.error('Error deleting account:', error)
    return new Response(
      JSON.stringify({
        error: error.message || 'An error occurred while deleting the account',
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      }
    )
  }
})
