-- Cleanup script after manual table rename
-- Run this in Supabase Dashboard SQL Editor to fix any remaining references

-- 1. Check and fix trigger name
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_conversations_updated_at') THEN
    DROP TRIGGER update_conversations_updated_at ON campaigns;
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_campaigns_updated_at') THEN
    CREATE TRIGGER update_campaigns_updated_at 
      BEFORE UPDATE ON campaigns 
      FOR EACH ROW 
      EXECUTE FUNCTION update_updated_at_column();
  END IF;
END $$;

-- 2. Fix RLS policy names (if they still have old names)
DO $$
BEGIN
  -- Drop old policy names if they exist
  DROP POLICY IF EXISTS "Users can view their own conversations" ON campaigns;
  DROP POLICY IF EXISTS "Users can create their own conversations" ON campaigns;
  DROP POLICY IF EXISTS "Users can update their own conversations" ON campaigns;
  DROP POLICY IF EXISTS "Users can delete their own conversations" ON campaigns;
  
  -- Create new policies (with IF NOT EXISTS equivalent)
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'campaigns' 
    AND policyname = 'Users can view their own campaigns'
  ) THEN
    CREATE POLICY "Users can view their own campaigns" ON campaigns
      FOR SELECT USING (auth.uid() = user_id);
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'campaigns' 
    AND policyname = 'Users can create their own campaigns'
  ) THEN
    CREATE POLICY "Users can create their own campaigns" ON campaigns
      FOR INSERT WITH CHECK (auth.uid() = user_id);
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'campaigns' 
    AND policyname = 'Users can update their own campaigns'
  ) THEN
    CREATE POLICY "Users can update their own campaigns" ON campaigns
      FOR UPDATE USING (auth.uid() = user_id);
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'campaigns' 
    AND policyname = 'Users can delete their own campaigns'
  ) THEN
    CREATE POLICY "Users can delete their own campaigns" ON campaigns
      FOR DELETE USING (auth.uid() = user_id);
  END IF;
END $$;

-- 3. Fix message table RLS policies
DO $$
BEGIN
  -- Drop old policy names
  DROP POLICY IF EXISTS "Users can view messages in their conversations" ON messages;
  DROP POLICY IF EXISTS "Users can create messages in their conversations" ON messages;
  DROP POLICY IF EXISTS "Users can update messages in their conversations" ON messages;
  DROP POLICY IF EXISTS "Users can delete messages in their conversations" ON messages;
  
  -- Create new policies
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'messages' 
    AND policyname = 'Users can view messages in their campaigns'
  ) THEN
    CREATE POLICY "Users can view messages in their campaigns" ON messages
      FOR SELECT USING (
        campaign_id IN (
          SELECT id FROM campaigns WHERE user_id = auth.uid()
        )
      );
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'messages' 
    AND policyname = 'Users can create messages in their campaigns'
  ) THEN
    CREATE POLICY "Users can create messages in their campaigns" ON messages
      FOR INSERT WITH CHECK (
        campaign_id IN (
          SELECT id FROM campaigns WHERE user_id = auth.uid()
        )
      );
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'messages' 
    AND policyname = 'Users can update messages in their campaigns'
  ) THEN
    CREATE POLICY "Users can update messages in their campaigns" ON messages
      FOR UPDATE USING (
        campaign_id IN (
          SELECT id FROM campaigns WHERE user_id = auth.uid()
        )
      );
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'messages' 
    AND policyname = 'Users can delete messages in their campaigns'
  ) THEN
    CREATE POLICY "Users can delete messages in their campaigns" ON messages
      FOR DELETE USING (
        campaign_id IN (
          SELECT id FROM campaigns WHERE user_id = auth.uid()
        )
      );
  END IF;
END $$;

-- 4. Rename indexes if they still have old names
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_conversations_user_id') THEN
    ALTER INDEX idx_conversations_user_id RENAME TO idx_campaigns_user_id;
  END IF;
  
  IF EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_conversations_updated_at') THEN
    ALTER INDEX idx_conversations_updated_at RENAME TO idx_campaigns_updated_at;
  END IF;
  
  IF EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_messages_conversation_id') THEN
    ALTER INDEX idx_messages_conversation_id RENAME TO idx_messages_campaign_id;
  END IF;
  
  IF EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_messages_conversation_created') THEN
    ALTER INDEX idx_messages_conversation_created RENAME TO idx_messages_campaign_created;
  END IF;
END $$;

-- 5. Update real-time publication
DO $$
BEGIN
  -- Remove old table from realtime (if it exists)
  BEGIN
    ALTER PUBLICATION supabase_realtime DROP TABLE conversations;
  EXCEPTION
    WHEN undefined_table THEN NULL;
    WHEN undefined_object THEN NULL;
  END;
  
  -- Add new table to realtime
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE campaigns;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;
END $$;

-- 6. Verification queries - run these to check everything is correct
SELECT 'Campaigns table exists:' as check_name, 
       EXISTS(SELECT 1 FROM pg_tables WHERE tablename = 'campaigns') as result;

SELECT 'Messages.campaign_id column exists:' as check_name,
       EXISTS(SELECT 1 FROM information_schema.columns 
              WHERE table_name = 'messages' AND column_name = 'campaign_id') as result;

SELECT 'Campaign policies count:' as check_name,
       COUNT(*)::text as result
FROM pg_policies 
WHERE tablename = 'campaigns';

SELECT 'Message policies count:' as check_name,
       COUNT(*)::text as result
FROM pg_policies 
WHERE tablename = 'messages';

SELECT 'Campaign indexes:' as check_name,
       string_agg(indexname, ', ') as result
FROM pg_indexes 
WHERE tablename = 'campaigns';

SELECT 'Message campaign_id indexes:' as check_name,
       string_agg(indexname, ', ') as result
FROM pg_indexes 
WHERE tablename = 'messages' 
AND indexname LIKE '%campaign%';

